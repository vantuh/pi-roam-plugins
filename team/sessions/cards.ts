// The team's side of the project's kanban board, which meets it in `../../kanban/takers.ts`: giving Main a card, finding
// the card a task is for, moving it as the work goes. A card is given as the person who pressed: Main is opened with
// their rights, and the message goes in their name.

import { idOf, isChordError, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { type BoardId, BoardKind } from "../../kanban/contract.ts";
import { type Card, type CardTaker, TakenCards } from "../../kanban/takers.ts";
import { type CardOfTask, TeamKind } from "../contract.ts";
import type { TaskRow } from "../store/tables.ts";
import { type Root, thingsIn } from "./sessions.ts";

/** The message to Main about a card, in the words of the person who gives it. */
export function cardMessage({ board, task, title }: Card): string {
	return [
		`Please take this card from our kanban board: "${title}".`,
		"",
		"Its description and files are what I want: read them with the board's tools (`vantuh__kanban__board`). How it gets " +
			"done is up to you: answer, ask me, or start one or several coordinators. Put what the card says into their brief, " +
			`and name the card in \`start\`: \`card: { board: "${board}", task: "${task}" }\`. Write to me in the card's language.`,
		"",
		"The card then shows how they stand and moves by itself: it is in `doing` while they work, and goes to `review` once all " +
			"are over and one of them landed. Move it only where that doesn't: to `review` when your answer or a report is the " +
			"result, back to `todo` when it won't be done now, with why in its description. `done` is mine to set.",
		"",
		`(board ${board}, task ${task})`,
	].join("\n");
}

/** What a coordinator is told, below its brief, of the card its task is for. */
export const cardBrief = ({ board, card }: Pick<TaskRow, "board" | "card">) =>
	"\n\n---\n" +
	`This task is for a card of the project's kanban board (board ${board}, task ${card}). It shows how your task stands and ` +
	"moves by itself: leave its column alone. If your work changes something people see, attach a picture of it to the card " +
	"before you submit (`vantuh__kanban__board__attach`), besides showing it in your chat.";

/** How long the board may take to answer, in milliseconds. It never does while its plugin is off. */
const BOARD_PATIENCE = 5_000;

/** What the board plugin lets the team do with cards; `undefined` while that plugin is off. */
export const cardsNow = (root: Root) =>
	root.get(TakenCards, {}, { readyTimeout: BOARD_PATIENCE }).catch((error) => {
		if (isChordError(error, "unavailable")) return undefined;
		throw error;
	});

/** Why no task can be for `card` in this project; an empty text when one can. */
export async function whyNoCard(project: WorkspaceId, card: CardOfTask, root: Root): Promise<string> {
	const boards = await thingsIn(project, BoardKind.name, root);
	if (!boards.some((row) => idOf(BoardKind, row) === card.board)) return `this project has no board ${card.board}`;
	const cards = await cardsNow(root);
	if (cards === undefined) return "the project's board doesn't answer: its plugin may be off";
	const title = await cards.title({ board: card.board as BoardId, task: card.task }, root);
	return title === null ? `there is no task ${card.task} on the project's board` : "";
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
