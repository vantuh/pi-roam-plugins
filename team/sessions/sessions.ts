// What the server asks of sessions and does to them: how one stands, telling it something, asking a person in its name,
// archiving it. Raising a request as a session's worker follows Ultimate's `asking.ts` (MIT,
// https://github.com/HazAT/ultimate): only such a request has a card in the session and can be taken back.

import {
	type Ctx,
	idOf,
	isChordError,
	type JsonValue,
	type KindName,
	type NativeWatchable,
	type PiRoamPrincipal,
	type RequestId,
	type SessionId,
	SessionRequests,
	SessionRequestWrites,
	ThingsList,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, type SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { teamPlugin } from "../plugin.ts";
import type { Answer } from "../requests.ts";

export type Root = Ctx<PiRoamPrincipal>;
export type Host = ServerRuntime["host"];

/** The things of `kind` living in `workspace`. */
export async function thingsIn(workspace: WorkspaceId, kind: KindName, root: Root) {
	const listed = await (await root.get(ThingsList, { workspace, kind, from: "here" })).list.watch(root);
	await listed.stop();
	return listed.value.rows;
}

/** Whether `place`, a session or a project, is there, archived (with what holds it, too), or gone for good. */
export async function placeOf(place: WorkspaceId, root: Root): Promise<"live" | "archived" | "gone"> {
	const [found] = await (await root.get(Things, {})).archivedOf({ workspaces: [place] }, root);
	return found === undefined ? "gone" : found.archived ? "archived" : "live";
}
const isLive = async (session: SessionId, root: Root) => (await placeOf(session, root)) === "live";

/** How each of `sessions` stands, by its id; one that is archived or gone is left out. */
export async function standings(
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

/** Puts `text` in front of the main conversation of `session`; the same `id` again is placed once. */
export async function tell(session: SessionId, id: string, text: string, root: Root): Promise<void> {
	const control = await root.get(SessionControl, { session });
	const author = { kind: "plugin", plugin: teamPlugin.name, name: "Team" } as const;
	await control.send({ text, author, requestId: `${teamPlugin.name}:${id}`, whenBusy: "followUp" }, root);
}

export async function stopRun(session: SessionId, root: Root): Promise<void> {
	if (await isLive(session, root)) await (await root.get(SessionControl, { session })).stop({}, root);
}

/** Whether a question of `session`'s agents to people is open. */
export function asksPeople(session: SessionId, host: Host, root: Root): Promise<boolean> {
	return host.root(
		async (as) =>
			(await (await as.get(SessionRequests, { session })).page({ closed: false, limit: 1 }, as)).rows.length > 0,
		root,
		{ principal: { kind: "worker", session } },
	);
}

/** Asks the people of `session` in the name of its agents; the same `key` again answers the same request. */
export async function ask(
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
		async (as) => {
			const writes = await as.get(SessionRequestWrites, { session });
			const origin = { conversation, toolCall: `team:${key}` };
			const { request } = await writes.raise({ type, input, why: "", origin, invocation: invocationOf(key) }, as);
			return request;
		},
		root,
		{ principal: { kind: "worker", session } },
	);
}

/**
 * The key of a raise in the only form Pi Roam takes, a Durable task's id: it wakes that task once the request settles, and
 * no session gets to ids this large.
 */
function invocationOf(key: string): string {
	let hash = 0n;
	for (const char of key) hash = (hash * 131n + BigInt(char.codePointAt(0)!)) % 2n ** 47n;
	return String(1_000_000_000_000_000n + hash);
}

/** How a request stands, as its raiser reads it. */
export async function outcomeOf(request: string, root: Root) {
	const { outcome } = await root.get(RequestOutcomeOf, { request: request as RequestId });
	const { value } = outcome as NativeWatchable<{ kind: string; result?: unknown; answers?: readonly Said[] }>;
	if (value.kind === "open") return undefined;
	const said = value.answers?.[0];
	const by = said?.name || "Somebody";
	if (value.kind === "resolved") return { by, ...(value.result as Answer) };
	if (value.kind === "declined") return { by, yes: false, note: said?.why ?? "" };
	// Expired, closed or gone: nobody decided.
	return "nobody" as const;
}
type Said = { readonly name?: string; readonly why?: string };

/** Takes back a request of `session`'s; one settled or gone already is left. */
export async function takeBack(session: SessionId, request: string, host: Host, root: Root): Promise<void> {
	await host
		.root(
			async (as) =>
				(await as.get(SessionRequestWrites, { session })).withdraw({ request: request as RequestId }, as),
			root,
			{ principal: { kind: "worker", session } },
		)
		.catch((error) => {
			if (!isChordError(error, "forbidden") && !isChordError(error, "invalid") && !isChordError(error, "gone"))
				throw error;
		});
}

/** Archives `session` of `project`, or brings it back; one that is gone, or so already, is left. */
export async function setArchived(
	project: WorkspaceId,
	session: SessionId,
	archived: boolean,
	root: Root,
): Promise<void> {
	const [found] = await (await root.get(Things, {})).archivedOf({ workspaces: [session] }, root);
	if (found === undefined || found.archived === archived) return;
	// A person may have moved it; where an archived one was, nobody says.
	const own = archived ? (await root.get(Workspace, { workspace: session })).info.value.parent : null;
	// The server has every tick.
	const place = withTicks(await root.get(Workspace, { workspace: own ?? project }), "move")!;
	await place.archiveWorkspace({ workspace: session, archived }, root);
}

/** The session right in `project` called `name`. */
export async function sessionNamed(project: WorkspaceId, name: string, root: Root): Promise<WorkspaceId | undefined> {
	const children = await (await root.get(Workspace, { workspace: project })).children.watch(root);
	await children.stop();
	return children.value.rows.find((row) => row.name === name)?.workspace;
}

export async function rename(session: SessionId, name: string, root: Root): Promise<void> {
	await withTicks(await root.get(Workspace, { workspace: session }), "rename")!.setName({ name }, root);
}
