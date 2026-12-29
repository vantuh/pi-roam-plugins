// Pushing a feature branch and opening its merge request, by the forge's own command line: `gh` for GitHub, `glab` for
// GitLab. Only after a person's yes. Never forced: a remote that has other commits refuses the push.

import type { MrRow } from "../store/tables.ts";
import { refOf } from "./git.ts";
import { runProgram, tryGit } from "./run.ts";

type Made = { readonly ok: boolean; readonly url: string; readonly said: string };

/** An address without what signs in to it. */
const plain = (text: string) => text.replace(/:\/\/[^/\s@]+@/g, "://");

/** The first address in what a program printed. */
const addressIn = (text: string) => /https?:\/\/[^\s"]+/.exec(text)?.[0] ?? "";

/** `find` leaves out what a fork has open from a branch of the same name. */
const FORGES = {
	gh: {
		find: ({ branch, base }: MrRow) => [
			...["pr", "list", "--head", branch, "--base", base, "--json", "url,isCrossRepository"],
			...["--jq", ".[] | select(.isCrossRepository | not) | .url"],
		],
		make: ({ branch, base, title, description }: MrRow) => [
			...["pr", "create", "--head", branch, "--base", base],
			...["--title", title, "--body", description],
		],
	},
	glab: {
		find: ({ branch, base }: MrRow) => [
			...["mr", "list", "--source-branch", branch, "--target-branch", base, "--output", "json"],
			...["--jq", ".[] | select(.source_project_id == .target_project_id) | .web_url"],
		],
		make: ({ branch, base, title, description }: MrRow) => [
			...["mr", "create", "--source-branch", branch, "--target-branch", base],
			...["--title", title, "--description", description, "--yes"],
		],
	},
};

/** Pushes the commit a person agreed to and opens its merge request; one that is open already has the commit then. */
export async function makeMr(row: MrRow, signal: AbortSignal | undefined): Promise<Made> {
	const { folder, remote, branch, base, commit } = row;
	const failed = (said: string): Made => ({ ok: false, url: "", said });
	const address = await tryGit(folder, ["remote", "get-url", remote], signal);
	if (address.code !== 0) return failed(`Nothing was pushed: the repository has no remote ${remote}.`);
	const pushed = await tryGit(folder, ["push", remote, `${commit}:${refOf(branch)}`], signal);
	if (pushed.code !== 0) return failed(`${branch} could not be pushed to ${remote}: ${plain(pushed.err)}`);
	const program = /github\.com/i.test(address.out) ? "gh" : "glab";
	const forge = FORGES[program];
	try {
		const open = addressIn((await runProgram(program, forge.find(row), folder, signal)).out);
		if (open !== "") return { ok: true, url: open, said: `${branch} was pushed; its merge request is open: ${open}` };
		const { code, out, err, why } = await runProgram(program, forge.make(row), folder, signal);
		if (code !== 0) throw new Error(why || err || out);
		const url = addressIn(out);
		return { ok: true, url, said: `${branch} was pushed and its merge request into ${base} is open: ${url || out}` };
	} catch (error) {
		signal?.throwIfAborted();
		const why = plain(error instanceof Error ? error.message : String(error));
		return failed(
			`${branch} was pushed to ${remote}, but ${program} opened no merge request: ${why}. A person can open it on the site.`,
		);
	}
}
