// A task's card on the board: its title with how the work stands, the description's first line, its files, whom it is
// with, and whether something written in it isn't saved. Pressed it opens the task; it is dragged to another column, or
// on a phone moved with its button.

import { Card, IconButton } from "@earendil-works/elanor-react";
import { DraftIcon, MoreHorizIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Task } from "../contract.ts";
import { messages } from "../messages.ts";
import type { TakerShown } from "../takers.web.ts";
import styles from "./card.module.css";
import { WithWhom, WorkSign } from "./work.tsx";

export function TaskCard({
	task,
	taker,
	fileCount,
	isOpen,
	isUnsaved,
	mayMove,
	onOpen,
	onDragged,
	onMove,
}: {
	readonly task: Task;
	/** Who takes the cards here in place of a session of their own; `null`: nobody. */
	readonly taker: TakerShown | null;
	readonly fileCount: number;
	readonly isOpen: boolean;
	readonly isUnsaved: boolean;
	readonly mayMove: boolean;
	readonly onOpen: () => void;
	/** Its drag began, or ended. */
	readonly onDragged: (isDragged: boolean) => void;
	/** Asks where to move it, where it can't well be dragged. */
	readonly onMove: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<li className={styles.item}>
			<Card
				aria-current={isOpen ? "true" : undefined}
				className={styles.card}
				data-kanban-task={task.task}
				draggable={mayMove}
				onClick={onOpen}
				onDragEnd={() => onDragged(false)}
				onDragStart={(event) => {
					event.dataTransfer.effectAllowed = "move";
					onDragged(true);
				}}
				onKeyDown={(event) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						onOpen();
					}
				}}
				role="button"
				tabIndex={0}
			>
				<span className={styles.titled}>
					<span className={styles.title}>{task.title}</span>
					<WorkSign taker={taker} task={task} />
				</span>
				{task.description === "" ? null : <span className={styles.preview}>{firstLine(task.description)}</span>}
				{fileCount === 0 ? null : (
					<span className={styles.files}>
						<DraftIcon />
						{t("files", fileCount)}
					</span>
				)}
				<WithWhom taker={taker} task={task} />
				{isUnsaved ? <span className={styles.unsaved}>{t("unsaved")}</span> : null}
			</Card>
			{onMove === undefined ? null : (
				<IconButton
					aria-label={t("moveTask", task.title)}
					className={styles.more}
					density="default"
					onClick={onMove}
				>
					<MoreHorizIcon />
				</IconButton>
			)}
		</li>
	);
}

function firstLine(markdown: string): string {
	const line = markdown.split("\n").find((text) => text.trim() !== "") ?? "";
	return line.replace(/^[#>*\-\s]+/, "").trim();
}
