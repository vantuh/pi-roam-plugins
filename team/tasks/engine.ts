// The engine: what moves tasks on, on the server. Once a second `lookForWork` reads what is stored and starts a job for
// each thing that is to be done. Start reading there.
// A job can be cut off anywhere, by a crash or by a reload of the plugin. Nothing needs repairing then: the state in
// the store says how far the task got, and the next look starts the job for that state again.

import { contribute, type FacetHost, type PiRoamPrincipal, reportError, sleep } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Keepers } from "../../memory/keepers.ts";
import { FINAL_STATES } from "../contract.ts";
import { teamPlugin } from "../plugin.ts";
import { availabilityOf, sendToSession } from "../sessions/sessions.ts";
import { TeamStore } from "../store/store.ts";
import { NO_SESSION, type Report, type TeamRow } from "../store/tables.ts";
import { askToLand } from "./ask-to-land.ts";
import { archiveSession, cleanUp } from "./clean-up.ts";
import { followCard, isCardBehind } from "./follow-card.ts";
import { giveMemory } from "./give-memory.ts";
import { type JobContext, MAX_ROWS } from "./job.ts";
import { LANDING_STATES, landTasks } from "./land.ts";
import { followMergeRequest } from "./propose-merge-request.ts";
import { startTask } from "./start.ts";
import { endWaits } from "./wait.ts";
import { watchStops } from "./watch-stops.ts";

/** How long the engine sleeps between two looks. All times here are in milliseconds. */
const LOOK_INTERVAL = 1_000;
/** How long a job that threw an error waits until it is tried again. */
const RETRY_DELAY = 15_000;
/** How long the session of a finished task stays before it is archived, so that people can still read it. */
const ARCHIVE_DELAY = 2 * 24 * 60 * 60_000;

/**
 * Starts the engine when the server loads the plugin, and has it run until the plugin is turned off or loaded anew;
 * `ctx.abortSignal` says so.
 * Pi Roam's words here: `contribute` gives the plugin an object on the server that lasts, `onLive` runs once that is in
 * service, and `ServerRuntime` is the running server.
 */
export function serveEngine(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, teamPlugin.id("engine"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			/** The jobs under way, by their name: no job runs twice at the same time. */
			const runningJobs = new Map<string, Promise<void>>();
			/**
			 * For each task, since when its coordinator does nothing. Kept in memory only, as an exception: when it is
			 * lost, `watchStops` just waits its minute again.
			 */
			const restingSince = new Map<string, number>();
			/** The teams whose project has its memory. In memory only, too: `giveMemory` is safe to run again. */
			const withMemory = new Set<string>();
			const startJob: StartJob = (name, run, notWhile) => {
				if (runningJobs.has(name) || (notWhile !== undefined && runningJobs.has(notWhile))) return;
				const { host: server } = runtime.value;
				// `server.root` gives the job a context of its own (`root`) in which it acts as the server. That context ends
				// with the job, so a job can't use the one of the look that started it.
				const promise = server
					.root(async (root) => run({ store: await root.get(TeamStore, {}), host: server, root }), ctx)
					.catch(async (error) => {
						if (ctx.abortSignal?.aborted) return;
						reportError(`team: ${name}; tried again`, error, ctx);
						// The job keeps its name for as long as it waits here, so no look starts it again before that.
						await sleep(RETRY_DELAY, ctx).catch(() => {});
					})
					.finally(() => runningJobs.delete(name));
				runningJobs.set(name, promise);
			};
			while (!ctx.abortSignal?.aborted) {
				try {
					await runtime.value.host.root(
						async (root) =>
							lookForWork(
								{ store: await root.get(TeamStore, {}), host: runtime.value.host, root },
								startJob,
								restingSince,
								withMemory,
							),
						ctx,
					);
				} catch (error) {
					if (ctx.abortSignal?.aborted) return;
					reportError("team: looking at what is to do; tried again", error, ctx);
				}
				await sleep(LOOK_INTERVAL, ctx).catch(() => {});
			}
		});
	});
}

/**
 * Starts `run` as the job called `name`. Does nothing when that job is under way already, or the job called `notWhile`;
 * the next look tries again.
 */
type StartJob = (name: string, run: (job: JobContext) => Promise<void>, notWhile?: string) => void;

/** One look at everything stored: starts what is to be done for each message, task and merge request. */
async function lookForWork(
	context: JobContext,
	startJob: StartJob,
	restingSince: Map<string, number>,
	withMemory: Set<string>,
): Promise<void> {
	const { store, root } = context;
	const teams = (await store.teams.all.page({}, MAX_ROWS, root)).items;
	// The job is named after the session, so a session gets its reports one after the other.
	for (const report of await store.reports({}, root))
		startJob(`telling session ${report.session}`, (job) => deliver(job, report, teams));
	for (const team of teams) {
		// The project is archived: its tasks rest until a person brings it back.
		if ((await availabilityOf(team.project, root)) !== "live") continue;
		// With the memory's plugin off, nobody serves its registry.
		if (!withMemory.has(team.team) && context.host.usableRegistry(Keepers) !== undefined)
			startJob(`giving team ${team.team} its memory`, async (job) => {
				await giveMemory(job, team);
				withMemory.add(team.team);
			});
		const tasks = (await store.tasks.ofTeam.page({ team: team.team }, MAX_ROWS, root)).items;
		for (const task of tasks) {
			const { task: id, state } = task;
			const startingJob = `starting task ${id}`;
			if (state === "starting") startJob(startingJob, (job) => startTask(job, team, id));
			if (state === "asking") startJob(`asking about task ${id}`, (job) => askToLand(job, team, id));
			// Named after the card: of two tasks for the same one, each moves it in its turn.
			if (isCardBehind(task)) startJob(`moving card ${task.card}`, (job) => followCard(job, team, id));
			// A task can be closed while its worktree is still being made. Cleaning up waits for that, or the worktree
			// would appear after it was removed.
			if (FINAL_STATES.includes(state) && task.cleaned === 0)
				startJob(`cleaning up task ${id}`, (job) => cleanUp(job, id), startingJob);
			if (task.cleaned === 1 && task.archived === 0 && Date.now() - task.changedAt > ARCHIVE_DELAY)
				startJob(`archiving task ${id}`, (job) => archiveSession(job, task));
		}
		if (tasks.some(({ state }) => LANDING_STATES.includes(state)))
			startJob(`landing for team ${team.team}`, (job) => landTasks(job, team.team));
		if (tasks.some(({ state }) => !FINAL_STATES.includes(state)))
			startJob(`watching the coordinators of team ${team.team}`, (job) =>
				watchCoordinators(job, team, restingSince),
			);
		for (const mergeRequest of await store.mrs({ team: team.team }, root))
			if (mergeRequest.state === "asking" || mergeRequest.state === "making")
				startJob(`the merge request of ${mergeRequest.branch}`, (job) =>
					followMergeRequest(job, team, mergeRequest),
				);
	}
}

/**
 * Wakes the coordinators whose wait is over, and notices those that stopped. The tasks are read anew: the look that
 * started this may have read them before the last such job wrote, and Main would hear of the same stop twice.
 */
async function watchCoordinators(job: JobContext, team: TeamRow, restingSince: Map<string, number>): Promise<void> {
	const tasks = (await job.store.tasks.ofTeam.page({ team: team.team }, MAX_ROWS, job.root)).items;
	await endWaits(job, tasks);
	await watchStops(job, team, tasks, restingSince);
}

/**
 * Sends a session one of its reports, and deletes that from the store (`told`). When this is cut off between the two,
 * the report is sent again under the same id, and Pi Roam places it only once. A report without a session was meant for
 * a Main that is gone: it is only deleted.
 */
async function deliver({ store, root }: JobContext, report: Report, teams: readonly TeamRow[]): Promise<void> {
	const availability = report.session === NO_SESSION ? "gone" : await availabilityOf(report.session, root);
	// While Main is archived its reports wait in the store: it hears them once a person brings it back. Those to any
	// other archived session are deleted unsent, as nobody works there any more.
	// A session also counts as archived while its project is. So a report to a coordinator is lost when its project was
	// archived just before.
	if (availability === "archived" && teams.some(({ main }) => main === report.session)) return;
	if (availability === "live") await sendToSession(report.session, report.id, report.text, root);
	await store.told({ id: report.id }, root);
}
