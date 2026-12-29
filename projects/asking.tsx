// The amber number at the end of a session's row while its agent waits for the person, in every rail: the only sign there
// then, but for a failed run's. Used by `../attention` and `../team` too, so it is there with any of them on. Each hands
// the rail a model whose session rows end in the number (`wrap.tsx`); the outermost does it for all, the others see so
// by the model and add nothing.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComponentType, createContext, useContext, useMemo } from "react";
import styles from "./asking.module.css";
import { messages } from "./messages.ts";
import rowEnd from "./row-end.module.css";
import type { Waiting } from "./waiting.ts";
import type { Around } from "./wrap.tsx";

type Rail = Around<{ readonly model: RailModel }>;

/** Marks a model whose session rows have the number; the same symbol in every plugin's bundle, kept by a copy. */
const NUMBERED = Symbol.for("vantuh.numbered");

/** How many requests of each session wait for the person. */
const Asking = createContext<ReadonlyMap<WorkspaceId, number>>(new Map());

/** The rail with the number on its session rows, `useWaiting` read only where no plugin further out did it. */
export function askingRail(useWaiting: () => readonly Waiting[]): ComponentType<Rail> {
	const Reading = (props: Rail) => <AskingRail {...props} waiting={useWaiting()} />;
	return (props) => (NUMBERED in props.model ? <props.BuiltIn model={props.model} /> : <Reading {...props} />);
}

/** The rail with the number of `waiting` on its session rows. */
export function AskingRail({ model, BuiltIn, waiting }: Rail & { readonly waiting: readonly Waiting[] }) {
	const asking = useMemo(() => {
		const counts = new Map<WorkspaceId, number>();
		for (const { session } of waiting) if (session !== undefined) counts.set(session, (counts.get(session) ?? 0) + 1);
		return counts;
	}, [waiting]);
	return (
		<Asking value={asking}>
			<BuiltIn model={useMemo(() => numberedModel(model), [model])} />
		</Asking>
	);
}

function numberedModel(model: RailModel): RailModel {
	const numbered: RailModel = {
		...model,
		look: (row) => {
			const look = model.look(row);
			const session = row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
			return session && look.mark !== undefined ? { ...look, mark: numberedMark(look.mark) } : look;
		},
	};
	return Object.assign(numbered, { [NUMBERED]: true });
}

type MarkView = ComponentType<{ readonly row: RailRow }>;

/** One component per mark: a new one at each look would mount every row's anew. */
const numberedMarks = new WeakMap<MarkView, MarkView>();

function numberedMark(Mark: MarkView): MarkView {
	const made = numberedMarks.get(Mark);
	if (made !== undefined) return made;
	const Numbered: MarkView = ({ row }) => {
		const count = useContext(Asking).get(row.workspace);
		if (count === undefined) return <Mark row={row} />;
		const failed = row.kind === "workspace" && row.presence.kind === "present" && markOf(row.presence) === "failed";
		return (
			<span className={rowEnd.signs}>
				{failed ? <Mark row={row} /> : null}
				<WaitingNumber count={count} />
			</span>
		);
	};
	numberedMarks.set(Mark, Numbered);
	return Numbered;
}

/** How many requests wait for the person (`words` says where, if not right here): amber is only ever that. */
export function WaitingNumber({ count, words: where }: { readonly count: number; readonly words?: string }) {
	const { t } = useMessages(messages);
	const words = where ?? t("waiting", count);
	return (
		<span className={rowEnd.sign}>
			<span aria-label={words} className={styles.number} role="img" title={words}>
				{count}
			</span>
		</span>
	);
}
