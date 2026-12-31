// How the server reaches a session: how it stands, telling it something, asking its people and reading their answer,
// stopping and archiving it.
// A question is asked in the name of the session's worker, the process its agents run in: only such a question has a
// card in the chat and can be withdrawn. That follows `asking.ts` of Ultimate (MIT, https://github.com/HazAT/ultimate).

import {
	CompactionEntry,
	type Ctx,
	idOf,
	isChordError,
	type JsonValue,
	type KindName,
	type NativeWatchable,
	type PiRoamPrincipal,
	type RequestId,
	ResetEntry,
	type SessionId,
	SessionRequests,
	SessionRequestWrites,
	ThingsList,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { RequestOutcomeOf, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionControl, type SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { teamPlugin } from "../plugin.ts";
import type { Answer } from "../questions.ts";

/**
 * The context in which the server itself acts, not a person or an agent. It opens every door, so who may do what has to
 * be settled before.
 */
export type Root = Ctx<PiRoamPrincipal>;
/**
 * Pi Roam's server. `host.root(fn)` runs `fn` with a context of its own, as the server or as whoever is named with
 * `principal`.
 */
export type Host = ServerRuntime["host"];

/**
 * The things of one kind in a workspace. In Pi Roam nearly everything is a thing in a workspace: a team in a project,
 * an agent in a session.
 */
export async function thingsIn(workspace: WorkspaceId, kind: KindName, root: Root) {
	const listed = await (await root.get(ThingsList, { workspace, kind, from: "here" })).list.watch(root);
	await listed.stop();
	return listed.value.rows;
}

/**
 * Whether a session or a project is there, archived, or gone for good. It also counts as archived when what holds it
 * is.
 */
export async function availabilityOf(workspace: WorkspaceId, root: Root): Promise<"live" | "archived" | "gone"> {
	const [found] = await (await root.get(Things, {})).archivedOf({ workspaces: [workspace] }, root);
	return found === undefined ? "gone" : found.archived ? "archived" : "live";
}
const isLive = async (session: SessionId, root: Root) => (await availabilityOf(session, root)) === "live";

/**
 * What each session is doing, by its id: whether its agent runs, rests or failed, and how many of its conversations are
 * at work. A session that is archived or gone is left out, and so is a new one that hasn't reported yet.
 */
export async function activityOf(
	sessions: readonly SessionId[],
	root: Root,
): Promise<ReadonlyMap<string, SessionSummary>> {
	if (sessions.length === 0) return new Map();
	const facts = await (await root.get(Things, {})).factsOf({ rows: [...sessions] }, root);
	return new Map(
		facts.flatMap(({ row, summary }) =>
			summary === null ? [] : [[row as string, summary as unknown as SessionSummary]],
		),
	);
}

/**
 * Sends a message into a session, which wakes its agent, or is read after what that is doing now. When the same `id` is
 * sent twice, the message is there only once.
 */
export async function sendToSession(session: SessionId, id: string, text: string, root: Root): Promise<void> {
	const control = await root.get(SessionControl, { session });
	const author = { kind: "plugin", plugin: teamPlugin.name, name: "Team" } as const;
	await control.send({ text, author, requestId: `${teamPlugin.name}:${id}`, whenBusy: "followUp" }, root);
}

/** Stops what a session's agent is doing. One that is archived or gone is left alone. */
export async function stopRun(session: SessionId, root: Root): Promise<void> {
	if (await isLive(session, root)) await (await root.get(SessionControl, { session })).stop({}, root);
}

/** Whether an agent of the session has asked its people something that is still open. */
export function hasOpenQuestion(session: SessionId, host: Host, root: Root): Promise<boolean> {
	return host.root(
		async (workerCtx) =>
			(await (await workerCtx.get(SessionRequests, { session })).page({ closed: false, limit: 1 }, workerCtx)).rows
				.length > 0,
		root,
		{ principal: { kind: "worker", session } },
	);
}

/** How long reading a session's chat may take, in milliseconds: its worker may have to start for that. */
const READ_LIMIT = 60_000;

/**
 * Whether the last thing said to a session's agent in `conversation` is a person's message, typed in its chat. A report
 * of its own helper is passed over: that only goes on with what was asked before.
 */
export async function wasAskedByPerson(
	session: SessionId,
	conversation: ConversationKey,
	root: Root,
): Promise<boolean> {
	const limited = withAbortSignal(AbortSignal.timeout(READ_LIMIT), root);
	// Never missing: the server has every right.
	const chat = withTicks(await root.get(AgentConversation, { session, conversation }), "read")!;
	for (let before = {}; ; ) {
		const page = await chat.entries({ ...before, limit: 100 }, limited);
		const entries = page.items as readonly EntryRecord[];
		for (const entry of entries.toReversed()) {
			const author = inputAuthor(entry);
			if (author?.kind === "subagent" || author?.kind === "conversation") continue;
			if (author !== undefined) return author.kind === "person";
			// Without an author: the answer to a question card. A summary and a handoff look the same and are none, and a
			// card that was withdrawn or ran out got no answer.
			if (entry.model?.[0]?.role !== "user" || CompactionEntry.is(entry) || ResetEntry.is(entry)) continue;
			const { status } = (entry.data ?? {}) as { readonly status?: string };
			if (status !== "closed" && status !== "expired") return false;
		}
		if (!page.more) return false;
		before = { maxEntry: entries[0]!.id - 1 };
	}
}

/**
 * Asks the people of a session something, in the name of its agents, and answers the id of the question. The same `key`
 * never asks twice: it gives the question that is there already.
 */
export async function askPeople(
	session: SessionId,
	key: string,
	{ type, input }: { readonly type: string; readonly input: JsonValue },
	host: Host,
	root: Root,
): Promise<RequestId> {
	const [row] = await thingsIn(session, AgentKind.name, root);
	const thing = row && idOf(AgentKind, row);
	const conversation = thing && (await root.get(AgentKind.contract, { workspace: session, thing })).main.value;
	if (!conversation) throw new Error(`team: session ${session} has no main conversation yet`);
	return host.root(
		async (workerCtx) => {
			const writes = await workerCtx.get(SessionRequestWrites, { session });
			const origin = { conversation, toolCall: `team:${key}` };
			const { request } = await writes.raise(
				{ type, input, why: "", origin, invocation: invocationIdFor(key) },
				workerCtx,
			);
			return request;
		},
		root,
		{ principal: { kind: "worker", session } },
	);
}

/**
 * Pi Roam wants to know which running task of the session's worker asks, to wake it with the answer. No task of the
 * worker is behind these questions, so the id is made up from `key`: the same each time, and above every number a
 * session really gets to.
 */
function invocationIdFor(key: string): string {
	let hash = 0n;
	for (const char of key) hash = (hash * 131n + BigInt(char.codePointAt(0)!)) % 2n ** 47n;
	return String(1_000_000_000_000_000n + hash);
}

/**
 * The answer to a question: who gave it, yes or no, and what they wrote. `undefined` while the question is open, and
 * `nobody` when it ended without an answer.
 */
export async function answerTo(request: string, root: Root) {
	const { outcome } = await root.get(RequestOutcomeOf, { request: request as RequestId });
	const { value } = outcome as NativeWatchable<{ kind: string; result?: unknown; answers?: readonly PersonAnswer[] }>;
	if (value.kind === "open") return undefined;
	const personAnswer = value.answers?.[0];
	const by = personAnswer?.name || "Somebody";
	if (value.kind === "resolved") return { by, ...(value.result as Answer) };
	if (value.kind === "declined") return { by, yes: false, note: personAnswer?.why ?? "" };
	// It ran out, was closed or is gone.
	return "nobody" as const;
}
type PersonAnswer = { readonly name?: string; readonly why?: string };

/** Withdraws a question. No error when it has been answered or is gone already. */
export async function withdrawQuestion(session: SessionId, request: string, host: Host, root: Root): Promise<void> {
	await host
		.root(
			async (workerCtx) =>
				(await workerCtx.get(SessionRequestWrites, { session })).withdraw(
					{ request: request as RequestId },
					workerCtx,
				),
			root,
			{ principal: { kind: "worker", session } },
		)
		.catch((error) => {
			if (!isChordError(error, "forbidden") && !isChordError(error, "invalid") && !isChordError(error, "gone"))
				throw error;
		});
}

/** Archives a session, or brings it back. Nothing happens when it is so already, or gone for good. */
export async function setArchived(
	project: WorkspaceId,
	session: SessionId,
	archived: boolean,
	root: Root,
): Promise<void> {
	const [found] = await (await root.get(Things, {})).archivedOf({ workspaces: [session] }, root);
	if (found === undefined || found.archived === archived) return;
	// A session is archived in the workspace it lies in, and a person may have moved it out of the project. For one that
	// is archived already Pi Roam doesn't say where that was, so the project has to do.
	const parent = archived ? (await root.get(Workspace, { workspace: session })).info.value.parent : null;
	// Never missing: the server has every right.
	const parentRef = withTicks(await root.get(Workspace, { workspace: parent ?? project }), "move")!;
	await parentRef.archiveWorkspace({ workspace: session, archived }, root);
}

/** The session with this name directly in the project, if there is one. */
export async function sessionNamed(project: WorkspaceId, name: string, root: Root): Promise<WorkspaceId | undefined> {
	const children = await (await root.get(Workspace, { workspace: project })).children.watch(root);
	await children.stop();
	return children.value.rows.find((row) => row.name === name)?.workspace;
}

export async function rename(session: SessionId, name: string, root: Root): Promise<void> {
	await withTicks(await root.get(Workspace, { workspace: session }), "rename")!.setName({ name }, root);
}
