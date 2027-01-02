// Push on the page, for the Pi's owners: the Notifications section of the person's settings (`settings.tsx`), and a page
// hold. That one answers the server, which asks as a run ends, that somebody is at this page (`Push.here`), so nothing is
// sent, and shows the session a pressed notification names (`pressed.ts`).

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { InboxIcon, pageHold, useAction, useEvents, useHeld } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useRef } from "react";
import { Push, WORKER_SCOPE } from "./contract.ts";
import { messages } from "./messages.ts";
import { usePressed } from "./pressed.ts";
import { NotificationsSection } from "./settings.tsx";

export default defineFacet((_host, self) => {
	pageHold(self, PushHold);
	preferenceSection(self, {
		name: "notifications",
		title: messages.message("section"),
		icon: InboxIcon,
		component: NotificationsSection,
	});
	self.contribute(Translations, messages.translations);
});

const NO_READ = [] as const;

/** How long a page in front may go untouched until whoever opened it counts as gone. */
const AWAY_MS = 2 * 60_000;

/** What a person does on a page. */
const TOUCHES = ["pointerdown", "pointermove", "wheel", "touchmove", "keydown"] as const;

function PushHold() {
	const hold = useHeld(Push, {}, NO_READ);
	const push = hold.kind === "ready" ? hold.held.plain : undefined;
	const { overlap } = useAction(push);

	/** When somebody last touched this page; opening it is the first time. */
	const touched = useRef(performance.timeOrigin);
	useEffect(() => {
		const touch = () => {
			touched.current = Date.now();
		};
		for (const type of TOUCHES) window.addEventListener(type, touch, { capture: true, passive: true });
		return () => {
			for (const type of TOUCHES) window.removeEventListener(type, touch, { capture: true });
		};
	}, []);

	useEvents(push?.asked, () => {
		if (push === undefined || document.visibilityState !== "visible" || !document.hasFocus()) return;
		if (Date.now() - touched.current < AWAY_MS) void overlap((ctx) => push.here(ctx));
	});

	usePressed();

	// A newer script replaces the worker at the next load, not only at the next Enable.
	useEffect(() => {
		if (!("serviceWorker" in navigator)) return;
		void navigator.serviceWorker
			.getRegistration(WORKER_SCOPE)
			.then((registration) => registration?.update())
			.catch(() => undefined);
	}, []);

	return null;
}
