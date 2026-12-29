// Moving a card of the project's kanban board as the tasks for it go: to `doing` when one starts, to `review` once all are
// over and one landed. Each task does either only once, and a card that a person moved after that stays where they put it.

import { sleep } from "@earendil-works/pi-roam/v1";
import type { BoardId } from "../../kanban/contract.ts";
import { FINAL_STATES } from "../contract.ts";
import { cardsNow } from "../sessions/cards.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import { type JobContext, MAX_ROWS, readTask } from "./job.ts";

/** `followed` in a task's row, once its card was moved for its start, and for its end. */
const STARTED = 1;
const ENDED = 2;
/** How long the job waits while the board's plugin is off, in milliseconds. */
const BOARD_AWAY = 15_000;

const isOver = ({ state }: TaskRow) => FINAL_STATES.includes(state);

/** Whether the task's card hasn't been moved yet for what happened to the task. */
export const isCardBehind = (row: TaskRow) => row.card !== "" && row.followed < (isOver(row) ? ENDED : STARTED);

/**
 * The job for a task whose card is behind. The board leaves a card alone that was moved after `at`, when the thing
 * happened. So this can be cut off and run again, or run late, and never undoes what a person did meanwhile.
 */
export async function followCard({ store, root, host }: JobContext, team: TeamRow, id: string): Promise<void> {
	const row = await readTask({ store, root, host }, id);
	if (row === undefined || !isCardBehind(row)) return;
	const cards = await cardsNow(root);
	if (cards === undefined) return await sleep(BOARD_AWAY, root);
	const card = { board: row.board as BoardId, task: row.card };
	if (row.followed < STARTED)
		await cards.follow(
			{ ...card, from: ["todo", "review"], to: "doing", at: row.startedAt, session: team.main },
			root,
		);
	if (isOver(row)) {
		const all = (await store.tasks.ofTeam.page({ team: team.team }, MAX_ROWS, root)).items.filter(
			(each) => each.card === row.card,
		);
		// Only from `doing`: a card that a person put elsewhere while the work went on stays there.
		if (all.every(isOver) && all.some(({ state }) => state === "landed"))
			await cards.follow(
				{ ...card, from: ["doing"], to: "review", at: Math.max(...all.map(({ changedAt }) => changedAt)) },
				root,
			);
	}
	await store.patch({ task: row.task, from: [row.state], set: { followed: isOver(row) ? ENDED : STARTED } }, root);
}
