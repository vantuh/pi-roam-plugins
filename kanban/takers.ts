// Where another plugin's server says who takes a board's cards in place of a session of their own: `../team` gives them
// to its project's Main, by a declaration of its own copy of this file. With none on, "Take into work" makes a session.

import {
	arr,
	type Ctx,
	int,
	method,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	type SessionId,
	str,
	union,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { BoardId, Column, TaskId } from "./contract.ts";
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

/**
 * A card goes from one of the columns `from` to `to` because of something that happened at `at`; where nobody has it yet,
 * it is `session`'s from then on.
 */
export const CardMove = obj({
	board: BoardId,
	task: TaskId,
	from: arr(Column),
	to: Column,
	at: int(),
	session: opt(str({ max: 64 })),
});

/** What the taker's server may do with a card by itself, as the work it started for it goes on. */
export const TakenCards = kanbanPlugin.local("taken-cards", {
	version: 1,
	params: {},
	members: {
		/** A card's title; `null`: there is none. */
		title: method(obj({ board: BoardId, task: TaskId }), union([str(), nul()])),
		/** Moves a card as its work goes. Leaves one alone that was moved since, or is gone. Safe to repeat. */
		follow: method(CardMove, nul()),
	},
});
