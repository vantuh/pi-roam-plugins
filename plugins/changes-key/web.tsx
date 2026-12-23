// Open changes: the Changes pane (pi.vcs) in the session view around the focus. The vcs plugin declares no command for
// its pane, so this plugin does, as a side entry's `commands` (mounted in the session view's command scope, inside its
// side area), and opens pi.vcs's own entry by its token. The entry itself never opens: `opens: "open"` keeps it out
// of the area's "+" menu, and nothing opens its token. No default key: keybindings.json gives it one.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CallSplitIcon, type Command, command, useCommand } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";
import { messages } from "./messages.ts";
import { changesKeyPlugin } from "./plugin.ts";

/** Open changes. */
export const OpenChanges: Command = {
	id: changesKeyPlugin.id("open"),
	title: messages.message("openChanges"),
	icon: CallSplitIcon,
};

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
function ChangesCommands() {
	const side = useSessionSide();
	useCommand(OpenChanges, side === undefined ? undefined : () => side.open(ChangesPaneToken));
	return null;
}
