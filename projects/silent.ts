// Where another plugin names sessions whose status says nothing any more, as nobody has to look after them: only the
// questions in them still count, here on each project's row, in the switcher's list and on the dashboard. `../team` names
// its finished tasks, by a declaration of its own copy of this file, and draws their rows by the same rule.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { markOf } from "@earendil-works/pi-roam/v1/web/sessions";

const NONE: readonly WorkspaceId[] = [];

/** The sessions; whoever sets them sets them back to none as it goes. */
export const SilentSessions = plugin("vantuh.projects").pageSlot<readonly WorkspaceId[]>("silent-sessions", {
	initial: NONE,
});

/** What a session's row says, without its status: as of one at rest whose answer was read. */
export function withoutStatus<Row extends Parameters<typeof markOf>[0]>(row: Row): Row {
	const { [ReadAt.name]: _, ...marks } = row.marks;
	return { ...row, attention: "none", marks };
}
