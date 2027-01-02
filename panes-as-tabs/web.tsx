// The panes of a session, one at a time at full width, with a key in and back: Terminals, Steps and Changes open as tabs
// (`as-tabs.ts`), Terminal and Open changes are commands that show their pane, or the chat again when it is shown
// already (`back-to-chat.ts`), and Escape leaves Steps and Changes (`escape.ts`). No default keys: keybindings.json
// gives them.
//
// All of it is mounted once per session view, in a side entry's `commands`: that is in the view's command scope and
// inside its side area. The entry itself never opens: `opens: "open"` keeps it out of the area's "+" menu, and nothing
// opens its token. `../team` tells by the entry (`watch`) that this plugin is on.

import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import {
	CallSplitIcon,
	type Command,
	command,
	DockToRightIcon,
	plugin,
	TerminalIcon,
	useCommand,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { TerminalsPane } from "@earendil-works/pi-roam/v1/web/terminals";
import {
	SessionParts,
	type SessionSide,
	type SideCommandsProps,
	sidePart,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";
import { guarded } from "../projects/wrap.tsx";
import { useAsTabs } from "./as-tabs.ts";
import { type BackToChat, useBackToChat } from "./back-to-chat.ts";
import { useEscapeToChat } from "./escape.ts";
import { messages } from "./messages.ts";
import { CHANGES, offers, TERMINALS } from "./panes.ts";
import { panesAsTabsPlugin } from "./plugin.ts";
import { useSplitChanges } from "./split-changes.ts";
import { endedWell, useCloseEndedTerminal } from "./terminal-exit.ts";
import { focusTerminal } from "./terminal-focus.ts";
import { useTerminals } from "./terminals.ts";

// The commands carry the names of the two plugins they came from, terminal-keys and changes-key: people's
// keybindings.json names them so, and a key bound to an id nobody has does nothing, without a word.
const Terminal: Command = {
	id: plugin("vantuh.terminal-keys").id("terminal"),
	title: messages.message("terminal"),
	icon: TerminalIcon,
};
const OpenChanges: Command = {
	id: plugin("vantuh.changes-key").id("open"),
	title: messages.message("changes"),
	icon: CallSplitIcon,
};

/** The hidden entry's token: only its `commands` matter. */
const WatchEntry = panesAsTabsPlugin.sidePart<undefined>("watch");

export default defineFacet((_host, self) => {
	command(self, Terminal);
	command(self, OpenChanges);
	self.contribute(SessionParts, [
		sidePart({
			token: WatchEntry,
			title: messages.message("title"),
			icon: DockToRightIcon,
			component: () => null,
			opens: "open",
			commands: guarded("panes-as-tabs", Panes),
		}),
	]);
	self.contribute(Translations, messages.translations);
});

type PaneProps = { readonly session: SessionId; readonly side: SessionSide; readonly backToChat: BackToChat };

/** One session view's panes; a command only where its pane is, as Pi's terminals or changes may be off. */
function Panes({ session, conversation }: SideCommandsProps<undefined>) {
	const side = useSessionSide();
	const parts = useRegistry(SessionParts);
	const backToChat = useBackToChat(session, conversation);
	useAsTabs(session);
	useEscapeToChat(session, backToChat);
	if (side === undefined) return null;
	return (
		<>
			{offers(parts, TerminalsPane) && <TerminalKey backToChat={backToChat} session={session} side={side} />}
			{offers(parts, ChangesPaneToken) && <ChangesKey backToChat={backToChat} session={session} side={side} />}
		</>
	);
}

/** The key into the terminal and back, and the end of a terminal that ended well. */
function TerminalKey({ session, side, backToChat }: PaneProps) {
	const rows = useTerminals(session);
	useCloseEndedTerminal(session, rows);
	useCommand(Terminal, () => {
		if (backToChat(TERMINALS)) return;
		side.open(TerminalsPane);
		focusTerminal((terminal) => rows?.some((row) => row.terminal === terminal && endedWell(row)) === true);
	});
	return null;
}

/** The key into the changes and back, and their Split layout. */
function ChangesKey({ session, side, backToChat }: PaneProps) {
	useSplitChanges(session);
	useCommand(OpenChanges, () => {
		if (!backToChat(CHANGES)) side.open(ChangesPaneToken);
	});
	return null;
}
