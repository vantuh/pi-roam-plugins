// Sessions cursor: the focus on the sidebar's current session row, then Up and Down step through the session rows and
// show each, Enter goes into the shown session's composer, Escape back (`cursor.ts`). Handled at the page level, so
// the key works from anywhere. No default key: keybindings.json gives it one.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { type Command, command, MenuIcon, pageHold, useCommand } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { type Cursor, cursor } from "./cursor.ts";
import { messages } from "./messages.ts";
import { railKeysPlugin } from "./plugin.ts";

/** Sessions cursor. */
export const SessionsCursor: Command = {
	id: railKeysPlugin.id("cursor"),
	title: messages.message("cursor"),
	icon: MenuIcon,
};

export default defineFacet((_host, self) => {
	command(self, SessionsCursor);
	pageHold(self, SessionsCursorHold);
	self.contribute(Translations, messages.translations);
});

/** The command's handler and the cursor's key listeners, for the page's life. */
function SessionsCursorHold() {
	const held = useRef<Cursor | undefined>(undefined);
	useEffect(() => {
		const made = cursor();
		held.current = made;
		return () => {
			made.dispose();
			if (held.current === made) held.current = undefined;
		};
	}, []);
	useCommand(SessionsCursor, () => held.current?.start());
	return null;
}
