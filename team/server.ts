// The team kind on the server: its state for whoever holds it, its methods, Main's session made with it. What moves tasks
// on is `tasks/engine.ts`; what its agents ask is in `tasks/` too, and `tasks/caller.ts` says who may.

import {
	type Caller,
	type Ctx,
	contribute,
	defineFacet,
	forbidden,
	idOf,
	invalid,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	ServerRuntime,
	serveRequestTypes,
	serveSelections,
	thingServer,
	WorkspaceKindOf,
} from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { CardTakers } from "../kanban/takers.ts";
import { AllTeams, DEFAULTS, MEMORY_LIMIT, type Mine, TeamKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { teamPlugin } from "./plugin.ts";
import { LandRequest, MrRequest } from "./requests.ts";
import { giveToMain } from "./sessions/cards.ts";
import { ensureMain } from "./sessions/main-session.ts";
import { stopRun, thingsIn } from "./sessions/sessions.ts";
import { serveStore, TeamStore } from "./store/store.ts";
import type { TaskRow, TeamRow } from "./store/tables.ts";
import { asMain, type Call, teamOf } from "./tasks/caller.ts";
import { close, conclude } from "./tasks/close.ts";
import { serveEngine } from "./tasks/engine.ts";
import { now } from "./tasks/overview.ts";
import { proposeMr } from "./tasks/propose-merge-request.ts";
import { submit, verdict } from "./tasks/review-and-submit.ts";
import { change } from "./tasks/settings.ts";
import { start } from "./tasks/start.ts";
import { waitFor } from "./tasks/wait.ts";

const NONE: Mine = { kind: "none" };

function mineOf(team: TeamRow | undefined, task: TaskRow | undefined, session: SessionId): Mine {
	if (team === undefined) return NONE;
	if (team.main === session) return { kind: "main" };
	if (task === undefined || task.team !== team.team) return NONE;
	const { title, state, gitBranch, target, base } = task;
	return { kind: "coordinator", title, state, gitBranch, target, landsOn: base === "" ? "main" : "feature" };
}

function agentOf(caller: Caller): SessionId {
	if (caller.kind !== "agent") throw forbidden("team: only the team's agents do this");
	return caller.session;
}

export default defineFacet((host, self) => {
	serveStore(host);
	serveEngine(host);
	serveRequestTypes(self, [LandRequest, MrRequest]);
	serveSelections(host, [AllTeams]);
	self.contribute(CardTakers, giveToMain);
	contribute(host, teamPlugin.id("forget"), (self) => {
		const store = self.get(TeamStore, {});
		self.contribute(SessionRemoved, async (session, ctx) => void (await store.sessionGone({ session }, ctx)));
	});
	thingServer(host, TeamKind, {
		implement: ({ thing: team, caller, self }) => {
			const store = self.get(TeamStore, {});
			const runtime = self.registry(ServerRuntime);
			const row = self.liveQuery(store.teams.one, { team }, { first: 1 });
			/** Runs `fn` as the server, for the agent that calls. */
			const asAgent = <T>(ctx: Ctx<PiRoamPrincipal>, fn: (call: Call) => Promise<T>): Promise<T> => {
				const session = agentOf(caller);
				const { host } = runtime.value;
				return host.root(
					async (root) => fn({ team, session, host, root, store: await root.get(TeamStore, {}) }),
					ctx,
				);
			};
			return {
				main: () => self.derive([row], ([{ rows }]) => rows[0]?.main || null),
				settings: () => self.derive([row], ([{ rows }]) => rows[0]?.settings ?? DEFAULTS),
				tasks: () => self.list("tasks", [[store.shown.ofTeam, { team }]]).value,
				memory: () =>
					self.derive([self.liveQuery(store.memory.ofTeam, { team }, { first: MEMORY_LIMIT })], ([{ rows }]) => [
						...rows,
					]),
				mine: () =>
					caller.kind !== "agent"
						? self.derive([row], () => NONE)
						: self.derive(
								[row, self.liveQuery(store.tasks.ofSession, { session: caller.session }, { first: 1 })],
								([teams, tasks]) => mineOf(teams.rows[0], tasks.rows[0], caller.session),
							),
				open: async (_args, ctx) => {
					if (caller.kind !== "person") throw forbidden("team: a person opens Main");
					const { person } = caller;
					return { session: await runtime.value.host.root((root) => ensureMain(team, person, root), ctx) };
				},
				change: (args, ctx) => change({ store, team, root: ctx }, args.change),
				readMemories: ({ slugs }, ctx) => store.readMemories({ team, slugs }, ctx),
				forget: async ({ slug }, ctx) => {
					await store.remember({ team, ops: [{ op: "delete", slug }] }, ctx);
					return null;
				},
				close: ({ task }, ctx) =>
					runtime.value.host.root(async (root) => {
						const { main } = await teamOf({ store, team, root });
						const found = (await store.tasks.one.page({ task }, 1, root)).items[0];
						if (found === undefined || found.team !== team) throw invalid("args", `team: no task ${task} here`);
						const report = `A person closed the task "${found.title}" on the page. What it committed stays on ${found.gitBranch}.`;
						await close({ store, host: runtime.value.host, root }, found, report, main);
						await stopRun(found.session, root);
						return null;
					}, ctx),
				remember: ({ ops }, ctx) =>
					asAgent(ctx, async (call) => {
						await asMain(call);
						return { said: await store.remember({ team, ops }, ctx) };
					}),
				configure: (args, ctx) =>
					asAgent(ctx, async (call) => {
						await asMain(call);
						return change(call, args.change);
					}),
				now: (_args, ctx) => asAgent(ctx, async (call) => ({ said: await now(call) })),
				start: (args, ctx) => asAgent(ctx, (call) => start(call, args)),
				waitFor: (args, ctx) => asAgent(ctx, async (call) => ({ said: await waitFor(call, args) })),
				conclude: (args, ctx) => asAgent(ctx, async (call) => ({ said: await conclude(call, args) })),
				submit: (args, ctx) => asAgent(ctx, async (call) => ({ said: await submit(call, args) })),
				verdict: (args, ctx) => asAgent(ctx, async (call) => ({ said: await verdict(call, args) })),
				proposeMr: (args, ctx) => asAgent(ctx, async (call) => ({ said: await proposeMr(call, args) })),
			};
		},
		making: async ({ thing: team, workspace: project }, ctx) => {
			const { kind } = await ctx.get(WorkspaceKindOf, { workspace: project });
			if ((await until(kind, () => true, ctx)) !== Project.name)
				throw invalid("args", "team: a team belongs to a project", { message: messages.message("projectOnly") });
			await (await ctx.get(TeamStore, {})).addTeam({ team, project, folder: await folderOf(project, ctx) }, ctx);
		},
		// Retried until it succeeds.
		made: async ({ thing: team, by }, ctx) => {
			if (by.kind === "person") await ensureMain(team, by.person, ctx);
		},
		deleted: async (team, ctx) => void (await (await ctx.get(TeamStore, {})).clear({ team }, ctx)),
		workspaceGone: async (workspace, ctx) =>
			void (await (await ctx.get(TeamStore, {})).sessionGone({ session: sessionOf(workspace) }, ctx)),
	});
});

/** The folder the sessions of `project` start in; empty where it has none. */
async function folderOf(project: WorkspaceId, root: Ctx<PiRoamPrincipal>): Promise<string> {
	const [row] = await thingsIn(project, SessionDefaultsKind.name, root);
	const thing = row && idOf(SessionDefaultsKind, row);
	if (thing === undefined) return "";
	const held = withTicks(await root.get(SessionDefaultsKind.contract, { workspace: project, thing }), "read");
	const place = held?.defaults.value.location;
	return place?.kind === "folder" ? place.location.folder : "";
}
