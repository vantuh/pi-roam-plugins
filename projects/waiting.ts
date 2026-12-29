// The Inbox's requests that wait for the person, read again at each of its revisions: the dashboard's cards and the
// rail's projects and sessions count them (`asking.tsx`), `vantuh.attention` shows each one's words at its session.

import { RequestInbox, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";

/** A request waiting for the person: its place, the session whose agent raised it (if one did), and its words. */
export type Waiting = {
	readonly workspace: WorkspaceId;
	readonly session: WorkspaceId | undefined;
	/** That agent's conversation there: the session's main one, or a subagent's. */
	readonly conversation: string | undefined;
	readonly description: string;
};

const REVISION = ["revision"] as const;

/** At most this many waiting requests are read: past it, everything here undercounts. */
const WAITING_LIMIT = 100;

/** Notes an agent leaves with the `ultimate.ask` plugin: to read, nothing waits for them. */
const NOTE = "ultimate.ask.note";

const NONE: readonly Waiting[] = [];

/** The requests waiting for the person, the newest first; none while they load. */
export function useWaiting(): readonly Waiting[] {
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [read, setRead] = useState(NONE);
	// biome-ignore lint/correctness/useExhaustiveDependencies: each revision of the Inbox is a reason to read it again
	useEffect(() => {
		if (held === undefined) return;
		let active = true;
		// Read again at each revision of the Inbox (a request raised, answered, declined).
		void overlap((ctx) => held.plain.actionablePage({ limit: WAITING_LIMIT }, ctx)).then((reply) => {
			if (!active || reply.kind !== "done") return;
			setRead(
				reply.value.rows
					.filter(({ type }) => type !== NOTE)
					.map(({ workspace, conversation, description }) => ({
						workspace,
						session: conversation?.session,
						conversation: conversation?.key,
						description,
					})),
			);
		});
		return () => {
			active = false;
		};
	}, [held, revision, overlap]);
	return read;
}
