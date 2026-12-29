// Pushing a feature branch and opening its merge request, with the command line of the site: `gh` for GitHub, `glab`
// for GitLab. It runs only after a person's yes. The push is never forced: a remote with other commits refuses it.

import type { MergeRequestRow } from "../store/tables.ts";
import { branchRef } from "./git.ts";
import { runProgram, tryGit } from "./run.ts";

/** What came of it: whether there is a merge request now, its address, and the words Main is told. */
type MergeRequestResult = { readonly ok: boolean; readonly url: string; readonly message: string };

/** The text without the user name and password that an address may carry. */
const withoutLogin = (text: string) => text.replace(/:\/\/[^/\s@]+@/g, "://");

/** The first address in what a program printed; an empty text when there is none. */
const firstUrlIn = (text: string) => /https?:\/\/[^\s"]+/.exec(text)?.[0] ?? "";

/**
 * The arguments for each program: `find` looks for a merge request that is open already, `make` opens one. A fork may
 * have a branch of the same name, and `find` leaves out what it has open.
 */
const FORGES = {
	gh: {
		find: ({ branch, base }: MergeRequestRow) => [
			...["pr", "list", "--head", branch, "--base", base, "--json", "url,isCrossRepository"],
			...["--jq", ".[] | select(.isCrossRepository | not) | .url"],
		],
		make: ({ branch, base, title, description }: MergeRequestRow) => [
			...["pr", "create", "--head", branch, "--base", base],
			...["--title", title, "--body", description],
		],
	},
	glab: {
		find: ({ branch, base }: MergeRequestRow) => [
			...["mr", "list", "--source-branch", branch, "--target-branch", base, "--output", "json"],
			...["--jq", ".[] | select(.source_project_id == .target_project_id) | .web_url"],
		],
		make: ({ branch, base, title, description }: MergeRequestRow) => [
			...["mr", "create", "--source-branch", branch, "--target-branch", base],
			...["--title", title, "--description", description, "--yes"],
		],
	},
};

/**
 * Pushes the commit a person said yes to and opens its merge request. If one is open already, the push alone has
 * updated it.
 */
export async function openMergeRequest(
	row: MergeRequestRow,
	signal: AbortSignal | undefined,
): Promise<MergeRequestResult> {
	const { folder, remote, branch, base, commit } = row;
	const failure = (message: string): MergeRequestResult => ({ ok: false, url: "", message });
	const remoteUrl = await tryGit(folder, ["remote", "get-url", remote], signal);
	if (remoteUrl.code !== 0) return failure(`Nothing was pushed: the repository has no remote ${remote}.`);
	const pushed = await tryGit(folder, ["push", remote, `${commit}:${branchRef(branch)}`], signal);
	if (pushed.code !== 0) return failure(`${branch} could not be pushed to ${remote}: ${withoutLogin(pushed.err)}`);
	const program = /github\.com/i.test(remoteUrl.out) ? "gh" : "glab";
	const forge = FORGES[program];
	try {
		const openUrl = firstUrlIn((await runProgram(program, forge.find(row), folder, signal)).out);
		if (openUrl !== "")
			return { ok: true, url: openUrl, message: `${branch} was pushed; its merge request is open: ${openUrl}` };
		const { code, out, err, why } = await runProgram(program, forge.make(row), folder, signal);
		if (code !== 0) throw new Error(why || err || out);
		const url = firstUrlIn(out);
		return {
			ok: true,
			url,
			message: `${branch} was pushed and its merge request into ${base} is open: ${url || out}`,
		};
	} catch (error) {
		signal?.throwIfAborted();
		const why = withoutLogin(error instanceof Error ? error.message : String(error));
		return failure(
			`${branch} was pushed to ${remote}, but ${program} opened no merge request: ${why}. A person can open it on the site.`,
		);
	}
}
