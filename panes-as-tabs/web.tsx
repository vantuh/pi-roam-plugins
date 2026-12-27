// The area's watch (`as-tabs.ts`) and Escape out of the Steps tab (`steps-escape.ts`) mounted once per session view:
// in a side entry's `commands`, which a session view with a side area mounts. The entry itself never opens:
// `opens: "open"` keeps it out of the area's "+" menu, and nothing opens its token.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { DockToRightIcon } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, type SideCommandsProps, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useAsTabs } from "./as-tabs.ts";
import { useBackToChat } from "./back-to-chat.ts";
import { messages } from "./messages.ts";
import { panesAsTabsPlugin } from "./plugin.ts";
import { useStepsEscape } from "./steps-escape.ts";

/** The hidden entry's token: only its `commands` matter. */
const WatchEntry = panesAsTabsPlugin.sidePart<undefined>("watch");

export default defineFacet((_host, self) => {
	self.contribute(SessionParts, [
		sidePart({
			token: WatchEntry,
			title: messages.message("title"),
			icon: DockToRightIcon,
			component: () => null,
			opens: "open",
			commands: Watch,
		}),
	]);
	self.contribute(Translations, messages.translations);
});

/** The watch of one session view's area, and its Escape out of Steps. */
function Watch({ session, conversation }: SideCommandsProps<undefined>) {
	useAsTabs(session);
	useStepsEscape(session, useBackToChat(session, conversation));
	return null;
}
