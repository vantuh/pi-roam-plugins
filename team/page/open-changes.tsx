// The way from the question about a landing to its code: Pi Roam's Changes pane in the session of the task's
// coordinator. `../tasks/asked-change.ts` has it show just the commit that would land.

import { ButtonLink } from "@earendil-works/elanor-react";
import { type SessionId, type WorkspaceId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Vcs } from "@earendil-works/pi-roam/v1/vcs";
import {
	CallSplitIcon,
	slotOf,
	useAction,
	useHeld,
	useHost,
	useLinks,
	useMessages,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";
import { useEffect, useState } from "react";
import { Areas } from "../../panes-as-tabs/area.ts";
import { withTabBesideChat } from "../beside-chat.ts";
import { messages } from "../messages.ts";
import { ASKED_CHANGE } from "../questions.ts";
import styles from "./team.module.css";

const NO_READ = [] as const;
/** The Changes pane as Pi Roam's layout of a session's page names and stores it. */
const CHANGES = `side:${ChangesPaneToken.part}` as PaneId;
const VIEW = { kind: "part", part: ChangesPaneToken.part, tabs: "one", piece: [] };
/**
 * What the plugin panes-as-tabs adds to a session's page. It takes the pane out of its split only where the session's
 * page is open already, so for somebody who comes from the Inbox the link does it.
 */
const PANES_AS_TABS = "vantuh.panes-as-tabs.watch";

/**
 * The link to the pane. It shows only once the pane is known to show this reader the asked commit: not with Pi Roam's
 * version control or git plugin off, nor for somebody who may not read the files. Until then it keeps its room, or on a
 * phone, where it has a line of its own, its coming would move the button for yes away from under a finger.
 */
export function OpenChanges({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const asTabs = useRegistry(SessionParts)?.some(({ part }) => part === PANES_AS_TABS);
	const where = useConversationLocation(session, undefined);
	const at = where.kind === "ready" ? where.chosen : null;
	const hold = useHeld(Vcs, { session }, NO_READ);
	const review = hold.kind === "ready" ? hold.held.plain : undefined;
	const { overlap } = useAction();
	const [shown, setShown] = useState(false);
	useEffect(() => {
		if (at === null || review === undefined) return;
		const aborted = new AbortController();
		void overlap((ctx) => review.stack({ at }, withAbortSignal(aborted.signal, ctx))).then((read) => {
			// A refusal isn't told: then there is just no link, and the command below the files says how to look.
			if (!aborted.signal.aborted)
				setShown(
					read.kind === "done" && read.value.kind === "repository" && read.value.stack.backend === ASKED_CHANGE,
				);
		});
		return () => aborted.abort();
	}, [at, review, overlap]);
	const piece = ["~side", ChangesPaneToken.part];
	return (
		<ButtonLink
			className={styles.changes}
			data-team-open-changes={shown ? "" : undefined}
			density="compact"
			hierarchy="tertiary"
			href={links.href({ kind: "workspace", workspace: session as WorkspaceId }, { kind: "piece", piece })}
			iconStart={<CallSplitIcon />}
			onClick={() => {
				refreshPane(session);
				// This runs before the link opens the pane. Once that has its place, it stays there.
				if (asTabs) slotOf(host, Areas, session).set((area) => withTabBesideChat(area, CHANGES, VIEW));
			}}
		>
			{t("openChanges")}
		</ButtonLink>
	);
}

/**
 * Presses Refresh in the session's Changes pane if that was open before: Pi Roam keeps it as it was read then, which can
 * be before the task was submitted.
 */
function refreshPane(session: SessionId): void {
	document.querySelector<HTMLElement>(`[data-coding-session="${CSS.escape(session)}"] [data-vcs-refresh]`)?.click();
}
