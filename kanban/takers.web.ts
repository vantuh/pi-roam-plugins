// The page's side of `takers.ts`: what the button calls the one who takes the cards, which session is theirs, and how the
// work they started for a card stands.

import { plugin } from "@earendil-works/pi-roam/v1/web";

const web = plugin("vantuh.kanban");

/** Who takes the cards of the boards right in a place, for this page's person; `session` is `null` until it is made. */
export type TakerShown = { readonly name: string; readonly session: string | null };

/** By the place; whoever sets it sets it back to `null` as it goes. */
export const TakerSlot = web.pageSlot<TakerShown | null>("taker", { initial: null });

/** One piece of work the taker started for a card. */
export type CardWork = {
	readonly id: string;
	readonly title: string;
	/** Where it is done; `null`: nowhere yet, or no more. */
	readonly session: string | null;
	/** How it stands, in the taker's own words for this page's person. */
	readonly status: string;
	/** What that asks of people: an answer (`waits`), a look because it went wrong (`wrong`), or nothing. */
	readonly tone: "waits" | "wrong" | "quiet";
	/** How many questions wait there for this page's person. */
	readonly questions: number;
	readonly over: boolean;
};

/** By the card, what matters most first; whoever sets it sets it back to none as it goes. */
export const WorkSlot = web.pageSlot<readonly CardWork[]>("work", { initial: [] });
