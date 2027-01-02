// The dictation plugin's mic in a task's details and in the new task's form, and where what is said there waits.

import { BACKGROUND_CONTEXT, reportError } from "@earendil-works/pi-roam/v1";
import { type RefObject, useEffect } from "react";
import { DictationMic } from "../../dictation/contract.web.ts";
import { endPlace } from "../../dictation/takes.ts";
import { insertAtCaret } from "./insert.ts";

/** The name of a task's description for the mic: what was said for it waits under that. */
const placeOf = (task: string) => `kanban ${task}`;

/** What was said for `from` and isn't in words yet goes along to the task `to`, or away with a new one nobody wants. */
export const endMic = (from: string, to?: string) =>
	void endPlace(placeOf(from), to && placeOf(to)).catch((error) =>
		reportError("kanban: what was said for a new task", error, BACKGROUND_CONTEXT),
	);

/** The mic for `task`'s description, `field`; nothing where that plugin is off or the person may not dictate. */
export function FieldMic({
	field,
	task,
}: {
	readonly field: RefObject<HTMLTextAreaElement | null>;
	readonly task: string;
}) {
	// A field nobody clicked has its caret at the start: words said there go after what it holds.
	useEffect(() => {
		const end = field.current?.value.length ?? 0;
		field.current?.setSelectionRange(end, end);
	}, [field]);
	return (
		<DictationMic
			focus={() => field.current?.focus()}
			insert={(text) => {
				if (field.current !== null) insertAtCaret(field.current, text);
			}}
			place={placeOf(task)}
		/>
	);
}
