// The task kind (`vantuh.tasks.task`): one task of a project, a thing of its own so it can be linked, mentioned, moved
// and archived like any other. Its name is its title; it has a status, a priority and a Markdown description, one live
// text people and agents edit at once. Read sees all of it; Write changes it and includes Read. Data only: every facet
// imports it.

import {
	arr,
	editor,
	type IdOf,
	method,
	nul,
	obj,
	oneOf,
	opt,
	participant,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { tasksPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The statuses, in the order a task moves through them. `research`: look into it, change nothing yet. */
export const STATUSES = ["todo", "research", "doing", "done"] as const;
export const Status = oneOf(...STATUSES);
export type Status = Static<typeof Status>;

/** The priorities, highest first (Jira's five). */
export const PRIORITIES = ["highest", "high", "medium", "low", "lowest"] as const;
export const Priority = oneOf(...PRIORITIES);
export type Priority = Static<typeof Priority>;

/** The largest description, in UTF-8 bytes (256 KiB): a task's notes, not a document. */
export const DESCRIPTION_BYTES_MAX = 256 * 1024;

/** A description's Markdown, empty allowed. */
export const Description = str({ max: DESCRIPTION_BYTES_MAX });

/** An exact replacement in a description now: `old` occurs in it exactly once. */
export const DescriptionEdit = obj({
	old: str({ min: 1, max: DESCRIPTION_BYTES_MAX }),
	new: str({ max: DESCRIPTION_BYTES_MAX }),
});

/** The replacements of one edit, applied in order. */
export const DescriptionEdits = arr(DescriptionEdit, { min: 1, max: 100 });

/** The description's shared text: its members `text`, `textOpen`, `textEdit`, `textSelect`, `textCursors`. */
export const TaskText = tasksPlugin.text("text");

/** The task kind's one view. */
export const TaskView = tasksPlugin.view("task");

/** A task: its status, its priority and its description. */
export const TaskKind = tasksPlugin.thing("task", {
	version: 1,
	make: { atLeast: editor },
	state: { status: Status, priority: Priority, ...TaskText.state },
	methods: {
		setStatus: method(obj({ status: Status }), nul()),
		setPriority: method(obj({ priority: Priority }), nul()),
		/** The description now, whole. */
		readText: method(obj({}), obj({ markdown: str() })),
		/** A whole new description, applied as the one stretch that differs, merged with whoever types. */
		writeText: method(obj({ markdown: Description }), nul()),
		/** Exact replacements in the description now, all or nothing. */
		edit: method(obj({ edits: DescriptionEdits }), nul()),
		...TaskText.methods,
	},
	events: { ...TaskText.events },
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["status", "priority", "readText", ...TaskText.reads],
			atLeast: viewer,
		},
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "setStatus", "setPriority", "writeText", "edit", ...TaskText.writes],
			atLeast: participant,
		},
	},
	/** A new task's start: `todo`, `medium` and an empty description where left out. */
	input: obj({ status: opt(Status), priority: opt(Priority), description: opt(Description) }),
});

/** A task's id. */
export type TaskId = IdOf<typeof TaskKind>;
export const TaskId = str<TaskId>();
