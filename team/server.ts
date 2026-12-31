// The server's way in: Pi Roam loads this file. It serves the team as `contract.ts` describes it: what can be read, and
// what each call does. The work itself is in `tasks/`: `tasks/engine.ts` moves tasks on, and `tasks/caller.ts` says
// which agent may do what.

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
import { NOTE_LIMIT } from "../memory/contract.ts";
import { Keepers } from "../memory/keepers.ts";
import { AllTeams, DEFAULT_SETTINGS, MAIN_NAME, type SessionRole, TeamKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { teamPlugin } from "./plugin.ts";
import { LandQuestion, MergeRequestQuestion } from "./questions.ts";
import { giveToMain } from "./sessions/cards.ts";
import { ensureMain } from "./sessions/main-session.ts";
import { stopRun, thingsIn } from "./sessions/sessions.ts";
import { serveStore, TeamStore } from "./store/store.ts";
import type { TaskRow, TeamRow } from "./store/tables.ts";
import { serveAskedChange } from "./tasks/asked-change.ts";
import { type AgentCall, requireMain, teamOf } from "./tasks/caller.ts";
import { closeTask, conclude } from "./tasks/close.ts";
import { serveEngine } from "./tasks/engine.ts";
import { MAX_ROWS } from "./tasks/job.ts";
import { projectOverview } from "./tasks/overview.ts";
import { proposeMergeRequest } from "./tasks/propose-merge-request.ts";
import { recordReview, submit } from "./tasks/review-and-submit.ts";
import { changeSettings } from "./tasks/settings.ts";
import { createTask } from "./tasks/start.ts";
import { waitFor } from "./tasks/wait.ts";

const NO_ROLE: SessionRole = { kind: "none" };

/** What a session is in the team, by the rows of the team and of the session's task. */
function sessionRoleOf(team: TeamRow | undefined, task: TaskRow | undefined, session: SessionId): SessionRole {
	if (team === undefined) return NO_ROLE;
	if (team.main === session) return { kind: "main" };
	if (task === undefined || task.team !== team.team) return NO_ROLE;
	const { title, state, gitBranch, target, base } = task;
	return { kind: "coordinator", title, state, gitBranch, target, landsOn: base === "" ? "main" : "feature" };
}

/** The session of the agent that calls; refuses people and everybody else. */
function callingSession(caller: Caller): SessionId {
	if (caller.kind !== "agent") throw forbidden("team: only the team's agents do this");
	return caller.session;
}

/** For a page or a worker from before the memory was a plugin of its own. They end within moments of an update. */
const memoryMoved = async (): Promise<never> => {
	throw invalid("args", "team: the project's memory is a plugin of its own now; try again in a moment");
};

export default defineFacet((host, self) => {
	serveStore(host);
	serveEngine(host);
	serveAskedChange(host);
	serveRequestTypes(self, [LandQuestion, MergeRequestQuestion]);
	serveSelections(host, [AllTeams]);
	self.contribute(CardTakers, giveToMain);
	// Pi Roam calls this when a session is deleted.
	contribute(host, teamPlugin.id("forget"), (self) => {
		const store = self.get(TeamStore, {});
		self.contribute(SessionRemoved, async (session, ctx) => void (await store.sessionGone({ session }, ctx)));
	});
	// Only Main writes the memory of its project.
	contribute(host, teamPlugin.id("keeper"), (self) => {
		const teams = self.liveQuery(self.get(TeamStore, {}).teams.all, {}, { first: MAX_ROWS });
		self.contribute(
			Keepers,
			self.derive([teams], ([{ rows }]) =>
				Object.fromEntries(rows.map(({ project, main }) => [project, { session: main, name: MAIN_NAME }])),
			),
		);
	});
	thingServer(host, TeamKind, {
		// A page or a worker of a version before is told no more than it knows: 1 is from before a task could be for a
		// card, 2 from before a role's model could be taken away. What they send still fits.
		accepts: {
			1: {
				state: {
					tasks: ({ rows, moreAfter }) => ({ rows: rows.map(({ card: _, ...task }) => task), moreAfter }),
				},
				methods: {
					start: { args: (args) => args },
					change: { args: (args) => args },
					configure: { args: (args) => args },
				},
			},
			2: { methods: { change: { args: (args) => args }, configure: { args: (args) => args } } },
		},
		implement: ({ thing: team, caller, self }) => {
			const store = self.get(TeamStore, {});
			const runtime = self.registry(ServerRuntime);
			const row = self.liveQuery(store.teams.one, { team }, { first: 1 });
			/**
			 * Runs `fn` for the agent that calls, but as the server: the agent itself has no right to touch git, the store
			 * or other sessions. So `fn` has to check first what this caller may do.
			 */
			const asAgent = <T>(ctx: Ctx<PiRoamPrincipal>, fn: (call: AgentCall) => Promise<T>): Promise<T> => {
				const session = callingSession(caller);
				const { host } = runtime.value;
				return host.root(
					async (root) => fn({ team, session, host, root, store: await root.get(TeamStore, {}) }),
					ctx,
				);
			};
			return {
				main: () => self.derive([row], ([{ rows }]) => rows[0]?.main || null),
				settings: () => self.derive([row], ([{ rows }]) => rows[0]?.settings ?? DEFAULT_SETTINGS),
				tasks: () => self.list("tasks", [[store.shown.ofTeam, { team }]]).value,
				memory: () =>
					self.derive([self.liveQuery(store.oldNotes.ofTeam, { team }, { first: NOTE_LIMIT })], ([{ rows }]) => [
						...rows,
					]),
				mine: () =>
					caller.kind !== "agent"
						? self.derive([row], () => NO_ROLE)
						: self.derive(
								[row, self.liveQuery(store.tasks.ofSession, { session: caller.session }, { first: 1 })],
								([teams, tasks]) => sessionRoleOf(teams.rows[0], tasks.rows[0], caller.session),
							),
				open: async (_args, ctx) => {
					if (caller.kind !== "person") throw forbidden("team: a person opens Main");
					const { person } = caller;
					return { session: await runtime.value.host.root((root) => ensureMain(team, person, root), ctx) };
				},
				change: (args, ctx) => changeSettings({ store, team, root: ctx }, args.change),
				readMemories: memoryMoved,
				forget: memoryMoved,
				remember: memoryMoved,
				close: ({ task }, ctx) =>
					runtime.value.host.root(async (root) => {
						const { main } = await teamOf({ store, team, root });
						const found = (await store.tasks.one.page({ task }, 1, root)).items[0];
						if (found === undefined || found.team !== team) throw invalid("args", `team: no task ${task} here`);
						const report = `A person closed the task "${found.title}" on the page. What it committed stays on ${found.gitBranch}.`;
						await closeTask({ store, host: runtime.value.host, root }, found, report, main);
						await stopRun(found.session, root);
						return null;
					}, ctx),
				configure: (args, ctx) =>
					asAgent(ctx, async (call) => {
						await requireMain(call);
						return changeSettings(call, args.change);
					}),
				now: (_args, ctx) => asAgent(ctx, async (call) => ({ said: await projectOverview(call) })),
				start: (args, ctx) => asAgent(ctx, (call) => createTask(call, args)),
				waitFor: (args, ctx) => asAgent(ctx, async (call) => ({ said: await waitFor(call, args) })),
				conclude: (args, ctx) => asAgent(ctx, async (call) => ({ said: await conclude(call, args) })),
				submit: (args, ctx) => asAgent(ctx, async (call) => ({ said: await submit(call, args) })),
				verdict: (args, ctx) => asAgent(ctx, async (call) => ({ said: await recordReview(call, args) })),
				proposeMr: (args, ctx) => asAgent(ctx, async (call) => ({ said: await proposeMergeRequest(call, args) })),
			};
		},
		// Before a team is made: stores its row, with the folder the project's sessions start in. An error here makes no
		// team.
		making: async ({ thing: team, workspace: project }, ctx) => {
			const { kind } = await ctx.get(WorkspaceKindOf, { workspace: project });
			if ((await until(kind, () => true, ctx)) !== Project.name)
				throw invalid("args", "team: a team belongs to a project", { message: messages.message("projectOnly") });
			await (await ctx.get(TeamStore, {})).addTeam({ team, project, folder: await folderOf(project, ctx) }, ctx);
		},
		// After it was made: makes Main's session. Pi Roam calls this again until it succeeds.
		made: async ({ thing: team, by }, ctx) => {
			if (by.kind === "person") await ensureMain(team, by.person, ctx);
		},
		deleted: async (team, ctx) => void (await (await ctx.get(TeamStore, {})).clear({ team }, ctx)),
		workspaceGone: async (workspace, ctx) =>
			void (await (await ctx.get(TeamStore, {})).sessionGone({ session: sessionOf(workspace) }, ctx)),
	});
});

/** The folder in which the project's sessions start, by its session defaults; an empty text when none is set. */
async function folderOf(project: WorkspaceId, root: Ctx<PiRoamPrincipal>): Promise<string> {
	const [defaultsRow] = await thingsIn(project, SessionDefaultsKind.name, root);
	const thing = defaultsRow && idOf(SessionDefaultsKind, defaultsRow);
	if (thing === undefined) return "";
	const held = withTicks(await root.get(SessionDefaultsKind.contract, { workspace: project, thing }), "read");
	const place = held?.defaults.value.location;
	return place?.kind === "folder" ? place.location.folder : "";
}
