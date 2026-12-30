// The three panes this plugin is about, by the names a session's area gives them.

import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { TerminalsPane } from "@earendil-works/pi-roam/v1/web/terminals";
import { type SessionPart, StepsPane } from "@earendil-works/pi-roam/v1/web/transcript";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";

type Token = { readonly part: string };

/** A side entry with one tab is `side:<part>`. */
const paneOf = ({ part }: Token) => `side:${part}` as PaneId;

export const TERMINALS = paneOf(TerminalsPane);
export const STEPS = paneOf(StepsPane);
export const CHANGES = paneOf(ChangesPaneToken);

/** Whether a plugin that is on brings the entry: Pi's terminals or changes may be off. */
export function offers(parts: readonly SessionPart[] | undefined, token: Token): boolean {
	return parts?.some(({ part }) => part === token.part) === true;
}

/** The element of the page that shows session `session`. */
export function frameOf(session: string): HTMLElement | null {
	return document.querySelector(`[data-coding-session="${CSS.escape(session)}"]`);
}
