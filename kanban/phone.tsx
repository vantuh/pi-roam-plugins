// The board's parts on a phone (below 48rem), where a column takes the screen's width: the row of columns over the
// board, and the sheet that moves a card (a column off the screen is hard to drag to).

import { IconButton } from "@earendil-works/elanor-react";
import { AddIcon, ChoiceRow, RowList, RowSheet, useMessages, ViewAgendaIcon } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import styles from "./board.module.css";
import { COLUMNS, type Column, type Task } from "./contract.ts";
import { messages } from "./messages.ts";

/** The columns with their counts, the one in view marked; a press scrolls to it. New task at the end. */
export function ColumnTabs({
	counts,
	shown,
	onShow,
	onNew,
}: {
	readonly counts: Readonly<Record<Column, number>>;
	readonly shown: Column;
	readonly onShow: (column: Column) => void;
	readonly onNew: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const current = useRef<HTMLButtonElement>(null);
	// A row wider than the screen follows the columns.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the column in view is what moves `current`.
	useEffect(() => {
		current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [shown]);
	return (
		<div className={styles.bar}>
			<nav aria-label={t("columns")} className={styles.tabs}>
				{COLUMNS.map((column) => (
					<button
						aria-current={column === shown ? "true" : undefined}
						className={styles.tab}
						data-column={column}
						data-kanban-tab={column}
						key={column}
						onClick={() => onShow(column)}
						ref={column === shown ? current : undefined}
						type="button"
					>
						{t(column)}
						<span className={styles.tabCount}>{counts[column]}</span>
					</button>
				))}
			</nav>
			{onNew === undefined ? null : (
				<IconButton aria-label={t("newTask")} density="default" hierarchy="primary" onClick={onNew}>
					<AddIcon />
				</IconButton>
			)}
		</div>
	);
}

/** Asks which column a card goes to. */
export function MoveSheet({
	task,
	onMove,
	onClose,
}: {
	readonly task: Task;
	readonly onMove: (column: Column) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<RowSheet
			data={{ "data-kanban-move": task.task }}
			Icon={ViewAgendaIcon}
			line={t("moveTo")}
			onClose={onClose}
			title={task.title}
		>
			{({ close }) => (
				<RowList>
					{COLUMNS.map((column) => (
						<ChoiceRow
							current={column === task.column}
							Icon={undefined}
							key={column}
							name={t(column)}
							onChoose={() => {
								close();
								onMove(column);
							}}
						/>
					))}
				</RowList>
			)}
		</RowSheet>
	);
}
