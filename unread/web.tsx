// Pi Roam calls a session unread while its newest answer is later than the reader's read mark (`ReadAt`), and never one
// without a mark; the mark comes with the first answer the reader sees there. So a session they wrote to and left before
// it answered never says that it did. Here a session without an answer yet gets the earliest mark there is, "nothing read
// so far", and the rest stays Pi Roam's: its rule, its sign, and its own later mark once an answer is seen (a mark only
// rises, so this one never takes a seen answer back).

import { defineFacet, MyMarks, PI_WORKSPACE, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { pageHold, useAction, useHeld, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { NewestSessions } from "./sessions.ts";

export default defineFacet((_host, self) => {
	pageHold(self, NothingReadYet);
});

/** The page's own list: one hold serves it across navigations. Its first page is enough: a new session is the newest. */
const PAGE = { workspace: PI_WORKSPACE, screen: "pi.page" } as const;

const NO_READ = [] as const;

/** Before any answer. Not 0: that is the mark's fallback, which is stored as no mark. */
const NOTHING_READ = 1;

/** Whether the reader has no read mark on `row`'s session, which has not answered yet. */
function isNew({ marks, summary }: SelectionRow): boolean {
	return marks[ReadAt.name] === undefined && !summary?.answeredAt;
}

function NothingReadYet() {
	const list = useSelection(NewestSessions, PAGE);
	const rows = list.kind === "ready" ? list.rows : undefined;
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(marks);
	/** The sessions marked or being marked, until their row says so. */
	const asked = useRef(new Set<WorkspaceId>());
	useEffect(() => {
		if (rows === undefined || marks === undefined) return;
		for (const row of rows) {
			const session = row.row as WorkspaceId;
			if (!isNew(row) || asked.current.has(session)) continue;
			asked.current.add(session);
			const mark = { workspace: session, row: session, mark: ReadAt.name, value: NOTHING_READ };
			void overlap((ctx) => marks.plain.set(mark, ctx)).then((reply) => {
				// Refused or cut off: the list's next change tries again.
				if (reply.kind !== "done") asked.current.delete(session);
			});
		}
	}, [rows, marks, overlap]);
	return null;
}
