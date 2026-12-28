// Whether a person's hand is in the sidebar: then its rows keep their places, so none moves away under a press. The
// idea and its times are Ultimate's (`ultimate.shell`, MIT, https://github.com/HazAT/ultimate).

import { type RefObject, useEffect, useState } from "react";

/** How long a pointer at rest still counts as a hand, in ms. */
const REST = 5_000;

/** Whether a pointer moves or a key's focus stands in `area`. */
export function useHand(area: RefObject<HTMLElement | null>): boolean {
	const [hand, setHand] = useState(false);
	useEffect(() => {
		const element = area.current;
		if (element === null) return;
		let rest: ReturnType<typeof setTimeout> | undefined;
		const focused = () => element.querySelector(":focus-visible") !== null;
		const release = () => {
			clearTimeout(rest);
			setHand(focused());
		};
		const here = () => {
			clearTimeout(rest);
			rest = setTimeout(release, REST);
			setHand(true);
		};
		const left = (event: PointerEvent) => {
			// A finger leaves with every lift: it rests first.
			if (event.pointerType === "mouse") release();
		};
		// The next element has the focus only after this event.
		const blurred = () => setTimeout(() => (element.matches(":hover") ? here() : release()));
		element.addEventListener("pointermove", here);
		element.addEventListener("pointerdown", here);
		element.addEventListener("pointerleave", left);
		element.addEventListener("focusin", release);
		element.addEventListener("focusout", blurred);
		return () => {
			clearTimeout(rest);
			element.removeEventListener("pointermove", here);
			element.removeEventListener("pointerdown", here);
			element.removeEventListener("pointerleave", left);
			element.removeEventListener("focusin", release);
			element.removeEventListener("focusout", blurred);
		};
	}, [area]);
	return hand;
}
