// What the new task's form and a task's details share: the keys that save, the check of a title, the column to pick.

import { invalid } from "@earendil-works/pi-roam/v1";
import { PickRow, RowList, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { KeyboardEvent } from "react";
import { COLUMNS, type Column } from "../contract.ts";
import { messages } from "../messages.ts";

/** Whether a key press is Enter; held down it is one press, so a refusal is read before the next. */
export function isEnter(event: KeyboardEvent): boolean {
	return event.key === "Enter" && !event.repeat;
}

/** Whether a key press saves what is written: Enter with Command or Ctrl. */
export function saves(event: KeyboardEvent): boolean {
	return isEnter(event) && (event.metaKey || event.ctrlKey);
}

/** Refuses an empty title. */
export function titled(title: string): string {
	if (title.trim() === "")
		throw invalid("args", "kanban: a task needs a title", { message: messages.message("titleNeeded") });
	return title.trim();
}

/** A task's column, to be picked where `onPick` is given. */
export function StatusRow({
	column,
	onPick,
	pending,
}: {
	readonly column: Column;
	readonly onPick: ((column: Column) => void) | undefined;
	readonly pending?: boolean;
}) {
	const { t } = useMessages(messages);
	return (
		<RowList>
			<PickRow<Column>
				label={t("status")}
				onPick={onPick}
				options={COLUMNS.map((value) => ({ value, label: t(value) }))}
				pending={pending}
				presentation="dropdown"
				value={column}
			/>
		</RowList>
	);
}
