// Handing work in. `verdict` records what a reviewer found, `submit` gives the coordinator's commit to the lander, and
// `reviewGate` between them lets no code land that a reviewer hasn't read as it is now, or found something serious in.

import { type Finding, OVER } from "../contract.ts";
import { branchAt, changesOf, codeOf, commitOf, uncommitted } from "../landing/git.ts";
import type { Review } from "../store/tables.ts";
import { type Call, ownTask, refused } from "./caller.ts";

/** How many reviews with a P0 or P1 in a row send the coordinator to a person. */
const ROUNDS = 3;
const blocking = (findings: readonly Finding[]) =>
	findings.filter(({ severity }) => severity === "P0" || severity === "P1");

/** Why code named `code` may not land yet by its `reviews`; empty when it may. */
export function reviewGate(code: string, commit: string, target: string, reviews: readonly Review[]): string {
	if (code === "") return "";
	const last = reviews.at(-1);
	const how = (range: string, extra = "") =>
		`Have a reviewer read ${range}${extra}: \`role({ role: "reviewer", task })\`, then spawn it. It records its verdict itself. Then submit again.`;
	if (last === undefined) return `code changed and nobody reviewed it. ${how(`${target}...${commit.slice(0, 10)}`)}`;
	const open = blocking(last.findings);
	const rounds = reviews.length - 1 - reviews.findLastIndex(({ findings }) => blocking(findings).length === 0);
	if (open.length > 0 && rounds >= ROUNDS)
		return `${rounds} reviews in a row found something that blocks. Stop patching: ask a person here how to go on, with what the reviews found and a smaller design you would pick.`;
	if (last.code === code && open.length === 0) return "";
	if (last.code === code)
		return `the last review found ${open.length} that block (${open.map(({ severity, file }) => `${severity} ${file}`).join(", ")}). Fix them, commit, and have the fix reviewed; where you are sure one is wrong, give the reviewer your evidence and have it look again.`;
	const extra =
		open.length > 0 ? ", and whether that settles the last review's findings, which you name in the task" : "";
	return `the code changed since it was reviewed at ${last.commit.slice(0, 10)}. ${how(`only what changed since, ${last.commit.slice(0, 10)}..${commit.slice(0, 10)}`, extra)}`;
}

export async function submit(
	call: Call,
	{ message, summary, note = "" }: { message: string; summary: string; note?: string },
): Promise<string> {
	const row = await ownTask(call);
	const { task, state, worktree, target, gitBranch } = row;
	if (state !== "working") throw refused(`this task is ${state}: there is nothing to submit now`);
	const on = await branchAt(worktree);
	if (on !== gitBranch) throw refused(`your worktree is on ${on}, not on ${gitBranch}`);
	const left = await uncommitted(worktree);
	if (left !== "") throw refused(`not everything is committed:\n${left}`);
	const commit = await commitOf(worktree, "HEAD");
	const { files } = await changesOf(worktree, commit, target);
	if (files.length === 0) throw refused("your branch changes nothing. End a task without a change with `conclude`");
	const why = reviewGate(
		await codeOf(worktree, commit, target),
		commit,
		target,
		await call.store.reviews({ task }, call.root),
	);
	if (why !== "") throw refused(why);
	const set = {
		state: "queued" as const,
		commit,
		message: message.trim(),
		summary,
		note,
		detail: "",
		stopped: "",
		waitsFor: "",
	};
	await call.store.patch({ task, from: ["working"], set }, call.root);
	return `Handed to the lander: it merges ${commit.slice(0, 10)} into ${target}, runs the checks, and then asks the person here. End your turn; you hear if it doesn't land.`;
}

/** Records what a reviewer found. */
export async function verdict(
	call: Call,
	{ commit: given, findings }: { commit: string; findings: readonly Finding[] },
): Promise<string> {
	const { task, state, worktree, target } = await ownTask(call);
	if (OVER.includes(state)) throw refused("this task is over");
	const commit = await commitOf(worktree, given);
	if (commit === "") throw refused(`there is no commit ${given} in this worktree`);
	const code = await codeOf(worktree, commit, target);
	await call.store.addReview({ task, commit, code, findings: [...findings] }, call.root);
	const open = blocking(findings).length;
	return `Recorded for ${commit.slice(0, 10)}: ${findings.length} findings, ${open} of them blocking. Now answer with them.`;
}
