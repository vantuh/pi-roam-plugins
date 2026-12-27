// Terminal: the Terminals pane (its newest running terminal) in the session view around the focus; where the session
// has none, or the pane shows one that ended, it starts one (`terminal-focus.ts`), and the focus goes into it. A
// terminal that ends while shown is removed and its tab closes (`terminal-exit.ts`). No default key: keybindings.json
// gives it one. Pressed again while the Terminals pane is the one shown, it goes back to the chat (`useBackToChat`).
//
// The command and the watch live in a side entry's `commands` (mounted in the session view's command scope, inside its
// side area), which opens pi.terminals' entry by its token. The entry itself never opens: `opens: "open"` keeps it out
// of the area's "+" menu, and nothing opens its token.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { type Command, command, TerminalIcon, useCommand } from "@earendil-works/pi-roam/v1/web";
import { TerminalsPane } from "@earendil-works/pi-roam/v1/web/terminals";
import {
	SessionParts,
	type SideCommandsProps,
	sidePart,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useBackToChat } from "../panes-as-tabs/back-to-chat.ts";
import { messages } from "./messages.ts";
import { terminalKeysPlugin } from "./plugin.ts";
import { useCloseEndedTerminal } from "./terminal-exit.ts";
import { focusTerminal } from "./terminal-focus.ts";

/** Terminal: the pane, and a new terminal where there is none running. */
export const OpenOrNewTerminal: Command = {
	id: terminalKeysPlugin.id("terminal"),
	title: messages.message("terminal"),
	icon: TerminalIcon,
};

/** The Terminals pane's id, as the session area names it. */
const TERMINALS = "side:pi.terminals.pane";

/** The hidden entry's token: only its `commands` matter. */
const CommandsEntry = terminalKeysPlugin.sidePart<undefined>("commands");

export default defineFacet((_host, self) => {
	command(self, OpenOrNewTerminal);
	self.contribute(SessionParts, [
		sidePart({
			token: CommandsEntry,
			title: messages.message("terminal"),
			icon: TerminalIcon,
			component: () => null,
			opens: "open",
			commands: TerminalCommands,
		}),
	]);
	self.contribute(Translations, messages.translations);
});

/** The command's handler and the ended terminals' watch in one session view. */
function TerminalCommands({ session, conversation }: SideCommandsProps<undefined>) {
	const side = useSessionSide();
	const backToChat = useBackToChat(session, conversation);
	useCloseEndedTerminal(session);
	useCommand(
		OpenOrNewTerminal,
		side === undefined
			? undefined
			: () => {
					if (backToChat(TERMINALS)) return;
					side.open(TerminalsPane);
					focusTerminal({ pressNew: true });
				},
	);
	return null;
}
