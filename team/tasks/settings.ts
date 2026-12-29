// Changing how a project's tasks land, by Main or by a person on the Team page. Settings the repository can't follow,
// such as a branch that doesn't exist, are refused. They are checked again whenever a task starts, as the repository
// can change too.

import { invalid } from "@earendil-works/pi-roam/v1";
import type { Settings, SettingsChange } from "../contract.ts";
import { branchRef, commitOf, isBranchName, sharedGitFolderOf } from "../landing/git.ts";
import { featureBranchName } from "../landing/places.ts";
import { messages } from "../messages.ts";
import { type AgentCall, teamOf } from "./caller.ts";

/** Refuses settings the repository can't follow. */
export async function checkSettings(settings: Settings): Promise<void> {
	const { folder, mode, target, base, pattern } = settings;
	if (folder === "") throw invalid("args", "team: no folder is set", { message: messages.message("noFolder") });
	if ((await sharedGitFolderOf(folder)) === "")
		throw invalid("args", `team: ${folder} is no git repository`, {
			message: messages.message("noRepository", folder),
		});
	if (mode === "main" && (await commitOf(folder, branchRef(target))) === "")
		throw invalid("args", `team: there is no branch ${target}`, { message: messages.message("noBranch", target) });
	if (mode === "feature") {
		if (!pattern.includes("{name}") || !(await isBranchName(folder, featureBranchName(pattern, "a"))))
			throw invalid("args", `team: ${pattern} makes no branch names`, { message: messages.message("badPattern") });
		// The base branch may be known here only as the remote had it last.
		const baseRefs = [branchRef(base), `refs/remotes/${settings.remote}/${base}`];
		if ((await Promise.all(baseRefs.map((ref) => commitOf(folder, ref)))).every((commit) => commit === ""))
			throw invalid("args", `team: there is no branch ${base}`, { message: messages.message("noBranch", base) });
	}
}

/**
 * Changes the settings given and leaves the others. Only what concerns landing is checked: which model an agent runs on
 * has nothing to do with the repository.
 */
export async function changeSettings(
	{ store, team, root }: Pick<AgentCall, "store" | "team" | "root">,
	change: SettingsChange,
) {
	const { settings } = await teamOf({ store, team, root });
	const newSettings = { ...settings, ...change, models: settings.models };
	const { models: _, ...landingChange } = change;
	if (Object.keys(landingChange).length > 0) await checkSettings(newSettings);
	return store.change({ team, change }, root);
}
