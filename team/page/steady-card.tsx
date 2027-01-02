// Pi Roam's card of a question, at a height that doesn't come and go. Pi drops the card's words until it has read the
// question again: all of them each time the page's connection comes back, a settled one's form with every change of any
// question, a title when a session is made or named anywhere. Our question is often higher than a phone, so without this
// the chat jumps from one end of the card to the other. Once Pi keeps the words, this file can go.

import type { RequestCard } from "@earendil-works/pi-roam/v1/web";
import { type ComponentProps, useLayoutEffect, useRef } from "react";
import { watchRest } from "../../projects/at-rest.ts";
import type { Around } from "../../projects/wrap.tsx";
import styles from "./steady-card.module.css";

const QUESTION = ":scope > [data-team-question]";

export function SteadyCard({ BuiltIn, ...props }: Around<ComponentProps<typeof RequestCard>>) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const { current: around } = box;
		const card = around?.firstElementChild;
		if (!around || !card) return;
		let ours = false;
		// The card's least height is always its last whole one. Set only once the words are gone it would come too late:
		// Safari lays the list out as they go, and has scrolled by then.
		const sizes = new ResizeObserver(() => {
			ours ||= card.querySelector(QUESTION) !== null;
			if (card.querySelector(":scope > * > h3") === null || (ours && card.querySelector(QUESTION) === null)) return;
			around.style.removeProperty("--kept");
			around.style.setProperty("--kept", `${card.getBoundingClientRect().height}px`);
		});
		const rest = watchRest(card);
		const words = new MutationObserver(() => {
			sizes.disconnect();
			for (const part of card.children) sizes.observe(part);
			if (around.dataset.waits !== undefined && card.childElementCount > 1) rest.when(show);
		});
		// The first words of a card the list has just drawn, above the reader, wait for the list's rest.
		around.dataset.waits = "";
		const show = () => {
			delete around.dataset.waits;
			rest.stop();
		};
		words.observe(card, { childList: true });
		return () => {
			sizes.disconnect();
			words.disconnect();
			rest.stop();
		};
	}, []);
	return (
		<div className={styles.box} data-team-steady="" ref={box}>
			<BuiltIn {...props} />
		</div>
	);
}
