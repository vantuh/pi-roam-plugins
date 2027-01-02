// A column of the board: its name, how many cards it has, New task, and the cards, one of which can be dropped on it.

import { IconButton } from "@earendil-works/elanor-react";
import { AddIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Column } from "../contract.ts";
import { messages } from "../messages.ts";
import styles from "./board.module.css";

export function BoardColumn({
	column,
	count,
	takesCard,
	isOver,
	setOver,
	onDropped,
	onNew,
	children,
}: {
	readonly column: Column;
	readonly count: number;
	/** A card is being dragged, and the person may move it. */
	readonly takesCard: boolean;
	/** It is over this column; `setOver` says over which, for the whole board. */
	readonly isOver: boolean;
	readonly setOver: Dispatch<SetStateAction<Column | undefined>>;
	readonly onDropped: () => void;
	readonly onNew: (() => void) | undefined;
	/** The cards, a list item each. */
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<section
			aria-label={t(column)}
			className={styles.column}
			data-kanban-column={column}
			data-over={isOver ? "" : undefined}
			onDragLeave={() => setOver((now) => (now === column ? undefined : now))}
			onDragOver={(event) => {
				if (!takesCard) return;
				event.preventDefault();
				setOver(column);
			}}
			onDrop={(event) => {
				event.preventDefault();
				setOver(undefined);
				onDropped();
			}}
		>
			<header className={styles.head}>
				<span className={styles.dot} data-column={column} />
				<span className={styles.name}>{t(column)}</span>
				<span className={styles.count}>{count}</span>
				{onNew === undefined ? null : (
					<IconButton aria-label={t("newTaskIn", t(column))} onClick={onNew}>
						<AddIcon />
					</IconButton>
				)}
			</header>
			<ol className={styles.cards}>
				{count === 0 ? <li className={styles.empty}>{t("empty")}</li> : null}
				{children}
			</ol>
		</section>
	);
}
