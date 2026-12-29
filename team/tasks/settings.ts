// Changing how a project's tasks land, for Main and for a person on the page. Settings the repository can't follow, such as
// a branch that isn't there, are refused; a start checks them once more, as the repository changes too.

import { invalid } from "@earendil-works/pi-roam/v1";
import type { Settings, SettingsChange } from "../contract.ts";
import { commitOf, commonOf, isBranchName, refOf } from "../landing/git.ts";
import { featureBranch } from "../landing/places.ts";
import { messages } from "../messages.ts";
import { type Call, teamOf } from "./caller.ts";

/** Refuses settings the repository can't follow. */
export async function checkSettings(settings: Settings): Promise<void> {
	const { folder, mode, target, base, pattern } = settings;
	if (folder === "") throw invalid("args", "team: no folder is set", { message: messages.message("noFolder") });
	if ((await commonOf(folder)) === "")
		throw invalid("args", `team: ${folder} is no git repository`, {
			message: messages.message("noRepository", folder),
		});
	if (mode === "main" && (await commitOf(folder, refOf(target))) === "")
		throw invalid("args", `team: there is no branch ${target}`, { message: messages.message("noBranch", target) });
	if (mode === "feature") {
		if (!pattern.includes("{name}") || !(await isBranchName(folder, featureBranch(pattern, "a"))))
			throw invalid("args", `team: ${pattern} makes no branch names`, { message: messages.message("badPattern") });
		const known = [refOf(base), `refs/remotes/${settings.remote}/${base}`];
		if ((await Promise.all(known.map((ref) => commitOf(folder, ref)))).every((commit) => commit === ""))
			throw invalid("args", `team: there is no branch ${base}`, { message: messages.message("noBranch", base) });
	}
}

export async function change({ store, team, root }: Pick<Call, "store" | "team" | "root">, change: SettingsChange) {
	const { settings } = await teamOf({ store, team, root });
	const next = { ...settings, ...change, models: settings.models };
	const { models: _, ...landing } = change;
	if (Object.keys(landing).length > 0) await checkSettings(next);
	return store.change({ team, change }, root);
}
