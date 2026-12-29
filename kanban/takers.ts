// Where another plugin's server says who takes a board's cards in place of a session of their own: `../team` gives them
// to its project's Main, by a declaration of its own copy of this file. With none on, "Take into work" makes a session.

import type { Ctx, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { BoardId } from "./contract.ts";
import { kanbanPlugin } from "./plugin.ts";

/** A card handed over, and where its board lives. */
export type Card = {
	readonly place: WorkspaceId;
	readonly board: BoardId;
	readonly task: string;
	readonly title: string;
};

/**
 * The session that takes the cards where `card` is, ready to be written to, and what it is told of `card` in the name of the
 * person calling (`ctx`): no `text` where they can't write to it, nothing at all where nobody takes cards for them.
 */
export type CardTaker = (
	card: Card,
	ctx: Ctx<PiRoamPrincipal>,
) => Promise<{ readonly session: SessionId; readonly text?: string } | undefined>;

/** In plugin order: the first that takes a card has it. */
export const CardTakers = kanbanPlugin.registry<CardTaker, readonly CardTaker[]>("takers", { version: 1 });
