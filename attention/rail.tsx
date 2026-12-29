// The rail with each level's sessions in the order they need the person, and under a session's row one line saying why:
// the question it asks or the reason its run failed. Both draw around the coding app's own views (`wrap.tsx`): the rail
// gets a model whose levels are ordered and whose session rows end in the number of questions, so its folds, menus, pins
// and links stay the coding app's.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, reasonOf, useFailureWords } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComponentType, createContext, useContext, useMemo, useRef } from "react";
import { useAreaModel } from "../projects/area-model.ts";
import { useWaiting, type Waiting } from "../projects/waiting.ts";
import type { Around } from "../projects/wrap.tsx";
import { firstLine } from "./first-line.ts";
import { messages } from "./messages.ts";
import { byNeed, inPlace, type Standing, standingOf } from "./order.ts";
import styles from "./rail.module.css";
import { useHand } from "./still.ts";

/** What a session's agent asks the person: the newest question's words and how many there are. */
type Need = { readonly text: string; readonly count: number };
type Needs = ReadonlyMap<WorkspaceId, Need>;

const NeedsNow = createContext<Needs>(new Map());

/** The requests by the session that raised them, given the newest first. */
function needsOf(waiting: readonly Waiting[]): Needs {
	const needs = new Map<WorkspaceId, Need>();
	for (const { session, description } of waiting) {
		if (session === undefined) continue;
		const newest = needs.get(session);
		needs.set(session, { text: newest?.text ?? firstLine(description), count: (newest?.count ?? 0) + 1 });
	}
	return needs;
}

export function Rail({ model: whole, BuiltIn }: Around<{ readonly model: RailModel }>) {
	// This rail stands in the place of the projects plugin's, so it keeps to the area picked there.
	const model = useAreaModel(whole);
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
				<BuiltIn model={ordered} />
			</div>
		</NeedsNow>
	);
}

/** `model` with its levels' sessions by need (`still`: where they were `drawn`) and the number on its session rows. */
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
		look: (row) => {
			const look = model.look(row);
			return isSession(row) && look.mark !== undefined ? { ...look, mark: numbered(look.mark) } : look;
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

type MarkView = ComponentType<{ readonly row: RailRow }>;

/** One component per mark: a new one at each look would mount every row's anew. */
const numberedMarks = new WeakMap<MarkView, MarkView>();

/** `Mark` with the number of questions: beside it while the session works, else in its place. */
function numbered(Mark: MarkView): MarkView {
	const made = numberedMarks.get(Mark);
	if (made !== undefined) return made;
	const Numbered: MarkView = ({ row }) => {
		const { t } = useMessages(messages);
		const count = useContext(NeedsNow).get(row.workspace)?.count;
		if (count === undefined) return <Mark row={row} />;
		const works = row.kind === "workspace" && row.presence.kind === "present" && markOf(row.presence) === "working";
		return (
			<span className={styles.marks}>
				{works ? <Mark row={row} /> : null}
				<span aria-label={t("waits", count)} className={styles.number} role="img" title={t("waits", count)}>
					{count}
				</span>
			</span>
		);
	};
	numberedMarks.set(Mark, Numbered);
	return Numbered;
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
	if (need !== undefined && need.text !== "") return { kind: "asks", text: need.text };
	return failure === undefined || failure === "" ? undefined : { kind: "failed", text: failure };
}
