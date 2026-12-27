// The board's part on a phone (below 48rem), where a column takes the screen's width: the row of columns over the board.

import { IconButton } from "@earendil-works/elanor-react";
import { AddIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import styles from "./board.module.css";
import { COLUMNS, type Column } from "./contract.ts";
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
