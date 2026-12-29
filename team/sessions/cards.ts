// Giving Main a card of the project's kanban board. The board plugin asks here who takes its cards
// (`../../kanban/takers.ts`). Everything happens as the person who pressed: Main is opened with their rights, and the
// message goes in their name.

import { idOf, withTicks } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import type { Card, CardTaker } from "../../kanban/takers.ts";
import { TeamKind } from "../contract.ts";
import { thingsIn } from "./sessions.ts";

/** The message to Main about a card, in the words of the person who gives it. */
export function cardMessage({ board, task, title }: Card): string {
	return [
		`Please take this card from our kanban board: "${title}".`,
		"",
		"Its description and files are what I want: read them with the board's tools (`vantuh__kanban__board`). How it gets " +
			"done is up to you: answer, ask me, or start one or several coordinators. They don't know the card, so put what " +
			"it says into their brief. Write to me in the card's language.",
		"",
		"Keep it in `doing` while work goes on, and move it to `review` once it has landed or its result is there. If it " +
			"won't be done now, move it back to `todo` and add to its description why. `done` is mine to set.",
		"",
		`(board ${board}, task ${task})`,
	].join("\n");
}

/**
 * Gives a card to the Main of the project the board is in. Answers nothing when there is no team or the person may not
 * open Main; without `text` when they may not write to it.
 */
export const giveToMain: CardTaker = async (card, ctx) => {
	const [row] = await thingsIn(card.place, TeamKind.name, ctx);
	const team = row && idOf(TeamKind, row);
	if (team === undefined) return undefined;
	const use = withTicks(await ctx.get(TeamKind.contract, { workspace: card.place, thing: team }), "use");
	if (use === undefined) return undefined;
	const { session } = await use.open({}, ctx);
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(ctx.principal!) });
	return access.answer.value?.ticks.includes("send") ? { session, text: cardMessage(card) } : { session };
};
