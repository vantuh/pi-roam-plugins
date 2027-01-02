// The board view's piece of the address: none for the board, or a task's id: its link opens it over the board.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

/** `[]` for the board, `["<task>"]` for a task over it; an id is a uuid, checked no closer: an unknown one opens nothing. */
export const TaskRoute: RouteShape<string | undefined> = {
	parse: (segments) => {
		const [task] = segments;
		if (segments.length > 1 || (task !== undefined && !/^[0-9a-f-]{1,64}$/.test(task))) return undefined;
		return { value: task, inner: [] };
	},
	format: (task) => (task === undefined ? [] : [task]),
};
