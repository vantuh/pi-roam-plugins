// The one answer to "has this session's run ended, and how", for this plugin's page and the server of `push`: each
// follows a Selection of its own (`sessionsFor`) and hands its rows to a `RunEnds`. A session works while any of its
// agents does, so a run ends with the last helper. It ended once nothing worked there for `SETTLE_MS`: a parent's report
// arrives a moment after its subagents end, and starts the next run. How it ended is what the session's row says then of
// its main conversation; one that was stopped, or whose session is gone, is nothing to tell.

import type { Plugin, SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";

/** `plugin`'s Selection of the sessions anywhere in Pi: those at work, then the newest, so one page has what ends now. */
export const sessionsFor = <N extends string>(plugin: Plugin<N>) =>
	plugin.selection("sessions", {
		kinds: [SessionWorkspace],
		depth: "below",
		sort: [
			{ by: "summary", field: "busy", dir: "desc" },
			{ by: "touchedAt", dir: "desc" },
		],
	});

/** How long nothing may work in a session until its run counts as ended. */
export const SETTLE_MS = 3000;

export type Outcome = "finished" | "failed";

type Row = Pick<SelectionRow<WorkspaceId>, "row" | "name" | "summary">;

/** The row's summary; the list types it as an open map, and the sessions plugin fills it. */
const summaryOf = (row: Row | undefined) => row?.summary as SessionSummary | null | undefined;

/** Whether any agent works in the row's session, a subagent too. */
const works = (row: Row | undefined) => Boolean(summaryOf(row)?.busy);

/** Tells `ended` of each run that ends in the rows it is given (see the file's head). */
export class RunEnds {
	readonly #ended: (session: WorkspaceId, name: string, outcome: Outcome) => void;
	#rows: ReadonlyMap<WorkspaceId, Row> = new Map();
	/** The sessions that stopped working a moment ago. */
	readonly #settling = new Map<WorkspaceId, ReturnType<typeof setTimeout>>();

	constructor(ended: (session: WorkspaceId, name: string, outcome: Outcome) => void) {
		this.#ended = ended;
	}

	/** Takes the list as it is now. The first one only says what works: nothing ended yet. */
	follow(rows: readonly Row[]): void {
		const before = this.#rows;
		this.#rows = new Map(rows.map((row) => [row.row, row]));
		for (const session of new Set([...before.keys(), ...this.#rows.keys()])) {
			if (works(this.#rows.get(session))) {
				clearTimeout(this.#settling.get(session));
				this.#settling.delete(session);
			} else if (works(before.get(session))) {
				this.#settling.set(
					session,
					setTimeout(() => this.#settled(session), SETTLE_MS),
				);
			}
		}
	}

	close(): void {
		for (const timer of this.#settling.values()) clearTimeout(timer);
		this.#settling.clear();
	}

	#settled(session: WorkspaceId): void {
		this.#settling.delete(session);
		const row = this.#rows.get(session);
		const run = summaryOf(row)?.run;
		if (row !== undefined && (run === "idle" || run === "failed"))
			this.#ended(session, row.name, run === "failed" ? "failed" : "finished");
	}
}
