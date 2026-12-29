// The page's side of `takers.ts`: what the button calls the one who takes the cards, and which session is theirs.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** Who takes the cards of the boards right in a place, for this page's person; `session` is `null` until it is made. */
export type TakerShown = { readonly name: string; readonly session: string | null };

/** By the place; whoever sets it sets it back to `null` as it goes. */
export const TakerSlot = plugin("vantuh.kanban").pageSlot<TakerShown | null>("taker", { initial: null });
