// What comes late into a chat may change a height above the reader only while its list stands still: an iPhone keeps
// what one reads in its place then, but not under a finger nor while a flick glides, and the view jumps by as much as
// the height changed (`docs/plugin-guide.md`, part 5).

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** The list of a chat, as Pi Roam marks it. */
const LIST = "[data-transcript-scroller]";
/** The list stands still once it was quiet for this many milliseconds. */
const SETTLE_MS = 150;
/**
 * As long, while a finger is down or `scrollend` still to come: a finger that lands on a glide holds it, and the page
 * hears nothing of it. Then it counts as rest all the same, as a row that goes takes the lift of the finger on it along.
 */
const NO_END_MS = 5000;

export type Rest = {
	/** Runs `change`, which changes the element's height: now if that moves nothing above the reader, else at rest. */
	when(change: () => void): () => void;
	stop(): void;
};

/** Listens from now on whether the list around `element` moves. */
export function watchRest(element: Element): Rest {
	const list = element.closest(LIST);
	const waiting = new Set<() => void>();
	let moving: ReturnType<typeof setTimeout> | undefined;
	let finger = false;
	let scrolls = false;
	const still = () => {
		moving = undefined;
		const changes = [...waiting];
		waiting.clear();
		for (const change of changes) change();
	};
	const heard = (event: Event) => {
		if (event.type === "scroll") scrolls = "onscrollend" in list!;
		else if (event.type === "scrollend") scrolls = false;
		else finger = (event as TouchEvent).touches.length > 0;
		clearTimeout(moving);
		moving = setTimeout(still, finger || scrolls ? NO_END_MS : SETTLE_MS);
	};
	const events = ["scroll", "scrollend", "touchstart", "touchend", "touchcancel"];
	for (const type of events) list?.addEventListener(type, heard, { passive: true });
	return {
		when(change) {
			if (list === null || moving === undefined || isBelowTop(element, list)) change();
			else waiting.add(change);
			return () => void waiting.delete(change);
		},
		stop() {
			clearTimeout(moving);
			waiting.clear();
			for (const type of events) list?.removeEventListener(type, heard);
		},
	};
}

const isBelowTop = (element: Element, list: Element) =>
	element.getBoundingClientRect().top >= list.getBoundingClientRect().top;

/** `value` as `element` may show it: a new one only once its height moves nothing. `last`: no other will come. */
export function useAtRest<T>(element: RefObject<Element | null>, value: T, last: boolean): T {
	const [shown, show] = useState(() => value);
	const rest = useRef<Rest>(undefined);
	const over = last && shown === value;
	useLayoutEffect(() => {
		if (over || element.current === null) return;
		const watched = watchRest(element.current);
		rest.current = watched;
		return () => {
			rest.current = undefined;
			watched.stop();
		};
	}, [element, over]);
	useLayoutEffect(() => {
		if (shown === value) return;
		const change = () => show(() => value);
		if (rest.current === undefined) change();
		else return rest.current.when(change);
	}, [shown, value]);
	return shown;
}
