// What Pi Roam's Changes pane shows in a task's worktree while a person is asked about it: the one commit that would
// land, no more and no less. Pi Roam's git backend can't know that. It compares with `origin/main`, so unpushed commits
// of other tasks would show too, and for a branch into which its target was merged also what that brought.
// So the plugin has a backend of its own beside it, asked first. It knows only the worktrees of tasks that are asked
// about, says which commit to look at, and leaves every reading of it to git's.

import { type Context, contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { type ExecutionEnv, placedFolder, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { VcsBackends, vcsBackend } from "@earendil-works/pi-roam/v1/server/vcs";
import type { TaskState } from "../contract.ts";
import { git } from "../landing/run.ts";
import { teamPlugin } from "../plugin.ts";
import { ASKED_CHANGE } from "../questions.ts";
import { TeamStore } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";
import { MAX_ROWS } from "./job.ts";

/** The states in which the lander has a checked commit that isn't on the target yet. */
const ASKED_STATES: readonly TaskState[] = ["asking", "approved"];

/** Has the Changes pane show the asked commit. Without Pi Roam's version control plugin this waits and does nothing. */
export function serveAskedChange(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, teamPlugin.id("asked-change"), (self) => {
		const store = self.get(TeamStore, {});
		const runtime = self.registry(ServerRuntime);
		const backends = self.registry(VcsBackends);
		const gitBackend = () => backends.value.get("git")?.value;
		/** The task whose worktree is `folder`, while it is asked about. */
		const askedIn = (env: ExecutionEnv, folder: string, ctx: Context) =>
			runtime.value.host.root(async (server): Promise<TaskRow | undefined> => {
				for (const { team } of (await store.teams.all.page({}, MAX_ROWS, server)).items)
					for (const row of (await store.tasks.ofTeam.page({ team }, MAX_ROWS, server)).items) {
						if (!ASKED_STATES.includes(row.state) || row.merged === "") continue;
						const worktree = await placedFolder(env, row.worktree, server);
						if (worktree.ok && worktree.value === folder) return row;
					}
				return undefined;
			}, ctx);
		vcsBackend(self, {
			name: ASKED_CHANGE,
			// Above git's, which is 0.
			priority: 1,
			root: async (env, folder, ctx) => {
				// None while Pi Roam's git plugin is off.
				const root = await gitBackend()?.root(env, folder, ctx);
				return root !== undefined && (await askedIn(env, root, ctx)) !== undefined ? root : undefined;
			},
			stack: async (env, root, ctx) => {
				const row = await askedIn(env, root, ctx);
				// Answered in the moment since `root` was asked.
				if (row === undefined) return gitBackend()!.stack(env, root, ctx);
				const { merged, mergedOn, message, gitBranch, target } = row;
				const title = message.split("\n")[0]!.slice(0, 500);
				const author = (await git(row.folder, ["show", "--no-patch", "--format=%an", merged])).slice(0, 200);
				return {
					root,
					backend: ASKED_CHANGE,
					branch: gitBranch,
					base: { name: target, revision: mergedOn },
					revisions: [
						{ revision: merged, kind: "commit", short: merged.slice(0, 10), title, author, at: row.changedAt },
					],
					cut: false,
				};
			},
			files: (...asked) => gitBackend()!.files(...asked),
			patch: (...asked) => gitBackend()!.patch(...asked),
		});
	});
}
