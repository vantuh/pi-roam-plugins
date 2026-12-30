// Handing work in. A reviewer's verdict is stored as a review (`recordReview`, for the tool `verdict`), and `submit`
// gives the coordinator's commit to the lander. Between them stands `reviewGate`: code lands only when a reviewer has
// read it as it is now and found nothing serious.

import { FINAL_STATES, type Finding } from "../contract.ts";
import { changesOf, checkedOutBranch, commitOf, fingerprintOf, uncommittedFiles } from "../landing/git.ts";
import { answerTo, withdrawQuestion } from "../sessions/sessions.ts";
import type { Review } from "../store/tables.ts";
import { type AgentCall, refusedCall, requireOwnTask } from "./caller.ts";

/** After this many reviews in a row that found something blocking, the coordinator has to ask a person. */
const MOST_BLOCKED_IN_A_ROW = 3;
/** The findings that stop a landing. P0 is the gravest and P3 the least; P2 and P3 are only advice. */
const blocking = (findings: readonly Finding[]) =>
	findings.filter(({ severity }) => severity === "P0" || severity === "P1");

/**
 * Why this code may not land yet, in words for the coordinator; an empty text when it may. `fingerprint` stands for the
 * code the branch changes (`fingerprintOf`), and `reviews` are the task's, the oldest first.
 */
export function reviewGate(fingerprint: string, commit: string, target: string, reviews: readonly Review[]): string {
	// The branch changes texts and pictures only, which need no review.
	if (fingerprint === "") return "";
	const last = reviews.at(-1);
	const askForReview = (range: string, extra = "") =>
		`Have a reviewer read ${range}${extra}: \`role({ role: "reviewer", task })\`, then spawn it. It records its verdict itself. Then submit again.`;
	// For `git diff`, `a...b` is all that b changed since it left a, and `a..b` further down what lies between the two
	// commits.
	if (last === undefined)
		return `code changed and nobody reviewed it. ${askForReview(`${target}...${commit.slice(0, 10)}`)}`;
	const blockers = blocking(last.findings);
	// Where no review was without a blocker, this is -1, and all of them count.
	const lastWithoutBlockers = reviews.findLastIndex(({ findings }) => blocking(findings).length === 0);
	const blockedInARow = reviews.length - 1 - lastWithoutBlockers;
	if (blockers.length > 0 && blockedInARow >= MOST_BLOCKED_IN_A_ROW)
		return `${blockedInARow} reviews in a row found something that blocks. Stop patching: ask a person here how to go on, with what the reviews found and a smaller design you would pick.`;
	// `code` is the fingerprint of the code that was reviewed.
	const isReviewedAsItIs = last.code === fingerprint;
	if (isReviewedAsItIs && blockers.length === 0) return "";
	if (isReviewedAsItIs)
		return `the last review found ${blockers.length} that block (${blockers.map(({ severity, file }) => `${severity} ${file}`).join(", ")}). Fix them, commit, and have the fix reviewed; where you are sure one is wrong, give the reviewer your evidence and have it look again.`;
	const extra =
		blockers.length > 0 ? ", and whether that settles the last review's findings, which you name in the task" : "";
	return `the code changed since it was reviewed at ${last.commit.slice(0, 10)}. ${askForReview(`only what changed since, ${last.commit.slice(0, 10)}..${commit.slice(0, 10)}`, extra)}`;
}

/**
 * What a coordinator's tool `submit` calls: checks that the work can land, and puts the task into the lander's queue.
 */
export async function submit(
	call: AgentCall,
	{ message, summary, note = "" }: { message: string; summary: string; note?: string },
): Promise<string> {
	const row = await requireOwnTask(call);
	const { task, state, worktree, target, gitBranch, session, request } = row;
	// While a person is asked, a new submission takes the place of the one they are asked about.
	const isAsked = state === "asking" && request !== "";
	if (state !== "working" && !isAsked) throw refusedCall(`this task is ${state}: there is nothing to submit now`);
	const currentBranch = await checkedOutBranch(worktree);
	if (currentBranch !== gitBranch) throw refusedCall(`your worktree is on ${currentBranch}, not on ${gitBranch}`);
	const uncommitted = await uncommittedFiles(worktree);
	if (uncommitted !== "") throw refusedCall(`not everything is committed:\n${uncommitted}`);
	const commit = await commitOf(worktree, "HEAD");
	const { files } = await changesOf(worktree, commit, target);
	if (files.length === 0)
		throw refusedCall("your branch changes nothing. End a task without a change with `conclude`");
	const refusal = reviewGate(
		await fingerprintOf(worktree, commit, target),
		commit,
		target,
		await call.store.reviews({ task }, call.root),
	);
	if (refusal !== "") throw refusedCall(refusal);
	if (isAsked) {
		// Taken back first: from then on nobody can answer it, and an answer that came before counts. If this is cut off
		// here, the task's job asks again.
		await withdrawQuestion(session, request, call.host, call.root);
		if ((await answerTo(request, call.root)) !== "nobody")
			throw refusedCall("the person has just answered the question: end your turn, you hear what they said");
	}
	const set = {
		state: "queued" as const,
		commit,
		merged: "",
		mergedOn: "",
		request: "",
		message: message.trim(),
		summary,
		note,
		detail: "",
		stopped: "",
		waitsFor: "",
	};
	const { done } = await call.store.patch({ task, from: [state], set }, call.root);
	if (done === 0) throw refusedCall("this task went on meanwhile: look at how it stands before you submit");
	return `Handed to the lander: it merges ${commit.slice(0, 10)} into ${target}, runs the checks, and then asks the person here. End your turn; you hear if it doesn't land.`;
}

/**
 * Stores what a reviewer found, together with the fingerprint of the code it read: that tells later whether the code is
 * still the same.
 */
export async function recordReview(
	call: AgentCall,
	{ commit: givenCommit, findings }: { commit: string; findings: readonly Finding[] },
): Promise<string> {
	const { task, state, worktree, target } = await requireOwnTask(call);
	if (FINAL_STATES.includes(state)) throw refusedCall("this task is over");
	const commit = await commitOf(worktree, givenCommit);
	if (commit === "") throw refusedCall(`there is no commit ${givenCommit} in this worktree`);
	const fingerprint = await fingerprintOf(worktree, commit, target);
	await call.store.addReview({ task, commit, code: fingerprint, findings: [...findings] }, call.root);
	const blockingCount = blocking(findings).length;
	return `Recorded for ${commit.slice(0, 10)}: ${findings.length} findings, ${blockingCount} of them blocking. Now answer with them.`;
}
