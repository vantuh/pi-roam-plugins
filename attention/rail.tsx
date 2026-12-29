// The rail with each level's sessions in the order they need the person, and under a session's row one line saying why:
// the question it asks or the reason its run failed. Both draw around the coding app's own views (`wrap.tsx`): the rail
// gets a model whose levels are ordered, so its folds, menus, pins and links stay the coding app's. The number of questions
// at a row's end is `../projects/asking.tsx`'s.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, reasonOf, useFailureWords } from "@earendil-works/pi-roam/v1/web/sessions";
import { createContext, useContext, useMemo, useRef } from "react";
import { AskingRail } from "../projects/asking.tsx";
import { useHand } from "../projects/still.ts";
import { useWaiting, type Waiting } from "../projects/waiting.ts";
import type { Around } from "../projects/wrap.tsx";
import { firstLine } from "./first-line.ts";
import { byNeed, inPlace, type Standing, standingOf } from "./order.ts";
import styles from "./rail.module.css";

/** What a session's agent asks the person: the newest question's words. */
type Needs = ReadonlyMap<WorkspaceId, string>;

const NeedsNow = createContext<Needs>(new Map());

/** The requests by the session that raised them, given the newest first. */
function needsOf(waiting: readonly Waiting[]): Needs {
	const needs = new Map<WorkspaceId, string>();
	for (const { session, description } of waiting)
		if (session !== undefined && !needs.has(session)) needs.set(session, firstLine(description));
	return needs;
}

export function Rail({ model, BuiltIn }: Around<{ readonly model: RailModel }>) {
	const waiting = useWaiting();
	const needs = useMemo(() => needsOf(waiting), [waiting]);
	const area = useRef<HTMLDivElement>(null);
	const still = useHand(area);
	/** Each level's sessions as last drawn, by id: where they stay while a hand is there. */
	const drawn = useRef(new Map<WorkspaceId, readonly WorkspaceId[]>());
	const ordered = useMemo(() => orderedModel(model, needs, still, drawn.current), [model, needs, still]);
	return (
		<NeedsNow value={needs}>
			<div className={styles.around} ref={area}>
				<AskingRail BuiltIn={BuiltIn} model={ordered} waiting={waiting} />
			</div>
		</NeedsNow>
	);
}

/** `model` with its levels' sessions by need (`still`: where they were `drawn`). */
function orderedModel(
	model: RailModel,
	needs: Needs,
	still: boolean,
	drawn: Map<WorkspaceId, readonly WorkspaceId[]>,
): RailModel {
	return {
		...model,
		level: (held) => {
			const level = model.level(held);
			const before = still ? drawn.get(level.workspace) : undefined;
			const sessions =
				before === undefined
					? byNeed(level.sessions, (row) => standing(row, needs.has(row.workspace)))
					: inPlace(level.sessions, before, (row) => row.workspace);
			drawn.set(
				level.workspace,
				sessions.map((row) => row.workspace),
			);
			return { ...level, sessions };
		},
	};
}

function standing(row: RailRow, asks: boolean): Standing {
	return row.kind === "workspace" && row.presence.kind === "present"
		? standingOf(asks, markOf(row.presence), row.presence.touchedAt, Date.now())
		: "rests";
}

function isSession(row: RailRow): row is RailRow & { readonly kind: "workspace" } {
	return row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
}

/** A row with its line. A session's stays in one box with or without it, so its menu and its rename outlive a change. */
export function Row(props: Around<{ readonly row: RailRow; readonly model: RailModel }>) {
	const { row, model, BuiltIn } = props;
	if (!isSession(row)) return <BuiltIn model={model} row={row} />;
	return <SessionRow {...props} row={row} />;
}

function SessionRow({
	row,
	model,
	BuiltIn,
}: Around<{ readonly row: RailRow; readonly model: RailModel }> & { readonly row: RailRow & { kind: "workspace" } }) {
	const why = useWhy(row);
	return (
		<div className={styles.row}>
			<BuiltIn model={model} row={row} />
			{why === undefined ? null : (
				// The row's own link is the one for the keyboard: this only makes the line part of the row for a pointer.
				<a
					className={styles.why}
					data-vantuh-why={why.kind}
					href={model.linkOf(row)}
					tabIndex={-1}
					title={why.text}
				>
					<span className={styles.words}>{why.text}</span>
				</a>
			)}
		</div>
	);
}

type Why = { readonly kind: "asks" | "failed"; readonly text: string };

/** What the row's line says, if anything: what the person must answer, else why the run failed. */
function useWhy(row: RailRow & { readonly kind: "workspace" }): Why | undefined {
	const need = useContext(NeedsNow).get(row.workspace);
	const failed = row.presence.kind === "present" && standing(row, need !== undefined) === "failed";
	const reason = failed ? reasonOf(row.presence) : undefined;
	const failure = useFailureWords(reason === undefined ? undefined : { reason }) ?? reason;
	if (need !== undefined && need !== "") return { kind: "asks", text: need };
	return failure === undefined || failure === "" ? undefined : { kind: "failed", text: failure };
}
