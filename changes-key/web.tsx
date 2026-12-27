// Open changes: the Changes pane (pi.vcs) in the session view around the focus. The vcs plugin declares no command for
// its pane, so this plugin does, as a side entry's `commands` (mounted in the session view's command scope, inside its
// side area), and opens pi.vcs's own entry by its token. The entry itself never opens: `opens: "open"` keeps it out
// of the area's "+" menu, and nothing opens its token. No default key: keybindings.json gives it one. Pressed again
// while the Changes pane is the one shown, it goes back to the chat (`useBackToChat`); so does Escape
// (`escape-back.ts`).

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CallSplitIcon, type Command, command, useCommand } from "@earendil-works/pi-roam/v1/web";
import {
	SessionParts,
	type SideCommandsProps,
	sidePart,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";
import { useBackToChat } from "../panes-as-tabs/back-to-chat.ts";
import { useEscapeBack } from "./escape-back.ts";
import { messages } from "./messages.ts";
import { changesKeyPlugin } from "./plugin.ts";
import { useSplitChanges } from "./split-changes.ts";

/** Open changes. */
export const OpenChanges: Command = {
	id: changesKeyPlugin.id("open"),
	title: messages.message("openChanges"),
	icon: CallSplitIcon,
};

/** The Changes pane's id, as the session area names it. */
const CHANGES = "side:pi.vcs.changes";

/** The hidden entry's token: only its `commands` matter. */
const CommandsEntry = changesKeyPlugin.sidePart<undefined>("commands");

export default defineFacet((_host, self) => {
	command(self, OpenChanges);
	self.contribute(SessionParts, [
		sidePart({
			token: CommandsEntry,
			title: messages.message("openChanges"),
			icon: CallSplitIcon,
			component: () => null,
			opens: "open",
			commands: ChangesCommands,
		}),
	]);
	self.contribute(Translations, messages.translations);
});

/** The handler of Open changes in one session view. */
function ChangesCommands({ session, conversation }: SideCommandsProps<undefined>) {
	const side = useSessionSide();
	const backToChat = useBackToChat(session, conversation);
	useSplitChanges(session);
	useEscapeBack(session, CHANGES, backToChat);
	useCommand(
		OpenChanges,
		side === undefined
			? undefined
			: () => {
					if (!backToChat(CHANGES)) side.open(ChangesPaneToken);
				},
	);
	return null;
}
