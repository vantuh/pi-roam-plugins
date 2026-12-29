// What moves tasks on, on the server: a look each second at what is stored, and a job for each thing to do. A job reads its
// row anew and writes each step with the state it expects, so one that a crash or a reload cut off begins again where the
// row says.

import { contribute, type FacetHost, type PiRoamPrincipal, reportError, sleep } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { OVER } from "../contract.ts";
import { teamPlugin } from "../plugin.ts";
import { placeOf, tell } from "../sessions/sessions.ts";
import { TeamStore } from "../store/store.ts";
import { NO_SESSION, type Report, type TeamRow } from "../store/tables.ts";
import { askToLand } from "./ask-to-land.ts";
import { archive, cleanUp } from "./clean-up.ts";
import { type At, MANY } from "./job.ts";
import { LANDERS, land } from "./land.ts";
import { followMr } from "./propose-merge-request.ts";
import { startTask } from "./start.ts";
import { endWaits } from "./wait.ts";
import { watchStops } from "./watch-stops.ts";

const LOOK = 1_000;
/** How long a job that failed waits before it is tried again. */
const AGAIN = 15_000;
/** How long a finished task's chat stays readable. */
const READABLE = 2 * 24 * 60 * 60_000;

export function serveEngine(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, teamPlugin.id("engine"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			const jobs = new Map<string, Promise<void>>();
			/** Since when each coordinator rests. */
			const resting = new Map<string, number>();
			const start: Start = (key, fn, after) => {
				if (jobs.has(key) || (after !== undefined && jobs.has(after))) return;
				const { host } = runtime.value;
				const work = host
					.root(async (root) => fn({ store: await root.get(TeamStore, {}), host, root }), ctx)
					.catch(async (error) => {
						if (ctx.abortSignal?.aborted) return;
						reportError(`team: ${key}; tried again`, error, ctx);
						await sleep(AGAIN, ctx).catch(() => {});
					})
					.finally(() => jobs.delete(key));
				jobs.set(key, work);
			};
			while (!ctx.abortSignal?.aborted) {
				try {
					await runtime.value.host.root(
						async (root) =>
							look({ store: await root.get(TeamStore, {}), host: runtime.value.host, root }, start, resting),
						ctx,
					);
				} catch (error) {
					if (ctx.abortSignal?.aborted) return;
					reportError("team: looking at what is to do; tried again", error, ctx);
				}
				await sleep(LOOK, ctx).catch(() => {});
			}
		});
	});
}

/** Runs `fn` as job `key` unless it runs already, or `after` does. */
type Start = (key: string, fn: (at: At) => Promise<void>, after?: string) => void;

async function look(at: At, start: Start, resting: Map<string, number>): Promise<void> {
	const { store, root } = at;
	const teams = (await store.teams.all.page({}, MANY, root)).items;
	for (const report of await store.reports({}, root))
		start(`telling session ${report.session}`, (at) => deliver(at, report, teams));
	for (const team of teams) {
		// Put away with its project: all of it rests until a person brings that back.
		if ((await placeOf(team.project, root)) !== "live") continue;
		const tasks = (await store.tasks.ofTeam.page({ team: team.team }, MANY, root)).items;
		for (const task of tasks) {
			const { task: id, state } = task;
			const starting = `starting task ${id}`;
			if (state === "starting") start(starting, (at) => startTask(at, team, id));
			if (state === "asking") start(`asking about task ${id}`, (at) => askToLand(at, team, id));
			if (OVER.includes(state) && task.cleaned === 0)
				start(`cleaning up task ${id}`, (at) => cleanUp(at, id), starting);
			if (task.cleaned === 1 && task.archived === 0 && Date.now() - task.changedAt > READABLE)
				start(`archiving task ${id}`, (at) => archive(at, task));
		}
		if (tasks.some(({ state }) => LANDERS.includes(state)))
			start(`landing for team ${team.team}`, (at) => land(at, team.team));
		await endWaits(at, tasks);
		await watchStops(at, team, tasks, resting);
		for (const mr of await store.mrs({ team: team.team }, root))
			if (mr.state === "asking" || mr.state === "making")
				start(`the merge request of ${mr.branch}`, (at) => followMr(at, team, mr));
	}
}

/** Tells a session what is stored for it. */
async function deliver({ store, root }: At, report: Report, teams: readonly TeamRow[]): Promise<void> {
	const place = report.session === NO_SESSION ? "gone" : await placeOf(report.session, root);
	// Main hears it once a person brings it back; a coordinator's task is over by then.
	if (place === "archived" && teams.some(({ main }) => main === report.session)) return;
	if (place === "live") await tell(report.session, report.id, report.text, root);
	await store.told({ id: report.id }, root);
}
