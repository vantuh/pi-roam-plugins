// The sidebar of a project with a team, drawn as a tree. Under Main hang its subagents, then the coordinators at work
// with theirs, then the finished ones in a group that folds. All other sessions of the project are in a second group.
// Pi Roam calls its sidebar the rail. The rail draws what a model (its data, no AI) tells it: for each level of the
// tree, which rows are in it. For a place that is unfolded, such as a project, it asks what is on the level below. This
// file only hands it another model, so links, menus, pins and marks stay Pi Roam's own (`../../projects/wrap.tsx` puts
// it in place).
// To get a tree, that model has rows that Pi Roam doesn't know, such as a group. Here they are called added rows.
// `purposes` remembers what each stands for, and three functions go by that: `TeamRailRow` draws the row,
// `useAddedLevel` says which sessions below it are unfolded, and `rowsBelow` makes the rows of them.

import { Button } from "@earendil-works/elanor-react";
import { bool, type ChildRow, type KindName, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	FolderIcon,
	FolderOpenIcon,
	KeyboardArrowDownIcon,
	plugin,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import type { HeldLevel, LevelAnswer, LevelSource, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { WaitingNumber } from "../../projects/asking.tsx";
import rowEnd from "../../projects/row-end.module.css";
import { withoutStatus } from "../../projects/silent.ts";
import { type Around, Guard } from "../../projects/wrap.tsx";
import { messages } from "../messages.ts";
import { teamPlugin } from "../plugin.ts";
import { CurrentPage, CurrentPageProvider, type MemberRole, MemberRow, SubagentLines } from "./members.tsx";
import styles from "./rail.module.css";
import { overSessions, type Teams, useTeams } from "./teams.ts";
import { groupSessions, mostUrgent, type NotLanded } from "./tree.ts";

type GroupName = "others" | "finished";

/** What is kept in the browser is declared with the browser's own `plugin`, not with `teamPlugin`. */
const webPlugin = plugin("vantuh.team");
const CLOSED_AT_FIRST = { initial: false, stored: { version: 1, schema: bool() } };
/** Whether a project's groups are unfolded. Kept for each person on this device. */
const GroupOpen = {
	others: webPlugin.pageSlot<boolean>("others-open", CLOSED_AT_FIRST),
	finished: webPlugin.pageSlot<boolean>("finished-open", CLOSED_AT_FIRST),
};

/**
 * A group that folds, with its sessions twice: as the rows to draw, and as the rail's own list has them (`children`),
 * from which it makes a level.
 */
type Group = {
	readonly kind: "fold";
	readonly name: GroupName;
	readonly project: WorkspaceId;
	readonly rows: readonly RailRow[];
	readonly children: readonly ChildRow[];
	readonly notLanded: ReadonlyMap<string, NotLanded>;
};

/**
 * What a row stands for that this file has made: Main or a coordinator (`member`), the subagents of a session
 * (`helpers`), everybody who works for Main (`branch`, no git branch), or a group (`fold`). The words are older than
 * the names around them and stand in error messages.
 */
type RowPurpose =
	| { readonly kind: "member"; readonly role: MemberRole; readonly ending?: NotLanded }
	| { readonly kind: "helpers"; readonly of: RailRow }
	/** The coordinators, and their group of finished ones. */
	| { readonly kind: "branch"; readonly rows: readonly RailRow[] }
	| Group;

/**
 * What each row of this file stands for, found by its `path`. The key is the very array and not what is in it: the rail
 * hands the row's own array on, both when it draws the row and when it asks for the level below.
 */
const purposes = new WeakMap<readonly WorkspaceId[], RowPurpose>();

/** Called when an added row can't be drawn. */
const ReportBroken = createContext<() => void>(() => {});

type GroupTitles = { readonly others: string; finished(count: number): string };

/** Pi Roam's sidebar with the tree in it. */
export function TeamRail({ model, BuiltIn }: Around<{ readonly model: RailModel }>) {
	const teams = useTeams();
	const { t } = useMessages(messages);
	const source = useMemo(() => treeSource(model.source), [model.source]);
	const tree = useMemo(() => {
		const finished = (count: number) => t("finishedCount", count);
		return treeModel(model, source, teams, { others: t("others"), finished });
	}, [model, source, teams, t]);
	// If drawing one added row fails, the sessions below it would be gone from the sidebar. Then Pi Roam's own list
	// comes back whole, until the page is loaded again.
	const [broken, setBroken] = useState(false);
	return (
		<CurrentPageProvider over={useMemo(() => overSessions(teams), [teams])}>
			<ReportBroken value={useCallback(() => setBroken(true), [])}>
				<BuiltIn model={broken ? model : tree} />
			</ReportBroken>
		</CurrentPageProvider>
	);
}

/** Pi Roam's model of the sidebar with a tree in each project that has a team. */
function treeModel(model: RailModel, source: LevelSource, teams: Teams, titles: GroupTitles): RailModel {
	return {
		...model,
		source,
		level: (held) => {
			const purpose = purposes.get(held.path);
			if (purpose !== undefined)
				return { workspace: held.path.at(-1)!, sessions: rowsBelow(purpose, held), places: NO_ROWS };
			const level = model.level(held);
			const team = teams.get(level.workspace);
			if (team === undefined) return level;
			const { main, atWork, finished, notLanded, others } = groupSessions(level.sessions, team.main, team.tasks);
			const groupRow = (group: GroupName, rows: readonly RailRow[], title: string) => {
				if (rows.length === 0) return NO_ROWS;
				const ids = new Set(rows.map((row) => row.workspace));
				const children = (held.children ?? []).filter((child) => ids.has(child.workspace));
				const project = level.workspace;
				return [
					makeAddedRow(held.path, group, project, title, {
						kind: "fold",
						name: group,
						project,
						rows,
						children,
						notLanded,
					}),
				];
			};
			const coordinators = [
				...atWork.flatMap((row) => withSubagents(row, "coordinator")),
				...groupRow("finished", finished, titles.finished(finished.length)),
			];
			return {
				...level,
				sessions: main === undefined ? coordinators : underMain(main, coordinators),
				places: [...groupRow("others", others, titles.others), ...level.places],
			};
		},
	};
}

const NO_ROWS: readonly RailRow[] = [];

/**
 * The rows below an added row. For a group these are only the ones that `held` still has: `useAddedLevel` leaves out
 * what is folded away.
 */
function rowsBelow(purpose: RowPurpose, held: HeldLevel): readonly RailRow[] {
	if (purpose.kind === "branch") return purpose.rows;
	if (purpose.kind !== "fold") return NO_ROWS;
	const shown = new Set(held.children?.map(({ workspace }) => workspace));
	const rows = purpose.rows.filter(({ workspace }) => shown.has(workspace));
	if (purpose.name === "others") return rows;
	return rows.flatMap((row) => withSubagents(row, "coordinator", purpose.notLanded.get(row.workspace)));
}

/** Main's row, the one for its subagents, and one more whose level below holds everybody who works for Main. */
function underMain(main: RailRow, rows: readonly RailRow[]): readonly RailRow[] {
	const branch = makeAddedRow(main.path.slice(0, -1), "branch", main.workspace, "", { kind: "branch", rows });
	return [...withSubagents(main, "main"), ...(rows.length === 0 ? [] : [branch])];
}

/** Two rows for a session of the team: its own, and right after it one that holds its subagents. */
function withSubagents(row: RailRow, role: MemberRole, ending?: NotLanded): readonly [RailRow, RailRow] {
	return [
		memberRow(row, role, ending),
		makeAddedRow(row.path.slice(0, -1), "helpers", row.workspace, "", { kind: "helpers", of: row }),
	];
}

/**
 * The rows made by `memberRow`, by the rail's row each was made from. The rail draws a row again whenever it is another
 * object, so the same one is given out for as long as the rail keeps its own.
 */
const memberRows = new WeakMap<
	RailRow,
	{ readonly role: MemberRole; readonly ending: NotLanded | undefined; readonly row: RailRow }
>();

/**
 * The row of Main or a coordinator: a copy of the rail's own. The original may also stand elsewhere, such as in Pinned,
 * and gets no icon and no arrow there. The `path` is copied too, as the copy is known by it (`purposes`).
 */
function memberRow(row: RailRow, role: MemberRole, ending?: NotLanded): RailRow {
	const kept = memberRows.get(row);
	if (kept?.role === role && kept.ending === ending) return kept.row;
	const made = { ...row, path: [...row.path] };
	purposes.set(made.path, { kind: "member", role, ending });
	memberRows.set(row, { role, ending, row: made });
	return made;
}

/**
 * Makes an added row. `inert` tells the rail that nothing can be read of it. So it doesn't try, shows no arrow, and
 * always asks for the level below, where this file decides what is folded.
 */
function makeAddedRow(
	parentPath: readonly WorkspaceId[],
	kind: string,
	about: WorkspaceId,
	name: string,
	purpose: RowPurpose,
): RailRow {
	const workspaceKind = teamPlugin.id(kind) as string as KindName;
	const workspace = `${workspaceKind}:${about}` as WorkspaceId;
	const path = [...parentPath, workspace];
	purposes.set(path, purpose);
	return { kind: "workspace", workspace, workspaceKind, name, path, presence: { kind: "inert" }, access: undefined };
}

/** Where the rail gets its levels from, with an answer of this file for each added row. */
function treeSource(source: LevelSource): LevelSource {
	return {
		...source,
		useLevel: (workspace, path) => {
			const purpose = purposes.get(path);
			// React wants the same hooks to run at every drawing. So both are called, and the one that isn't needed gets
			// `undefined`.
			const level = source.useLevel(purpose === undefined ? workspace : undefined, path);
			const addedLevel = useAddedLevel(purpose, path);
			return purpose === undefined ? level : addedLevel;
		},
	};
}

/** The level below an added row. A group's holds the sessions that show now. */
function useAddedLevel(purpose: RowPurpose | undefined, path: readonly WorkspaceId[]): LevelAnswer<HeldLevel> {
	const shows = useIsShown(purpose?.kind === "fold" ? purpose : undefined);
	return useMemo(() => {
		const children = purpose?.kind === "fold" ? purpose.children.filter(({ workspace }) => shows(workspace)) : [];
		// For the rail a level that is still loading shows nothing below its row, and nothing is what this has.
		if (children.length === 0 && purpose?.kind !== "branch") return { kind: "loading" };
		return { kind: "ready", value: { path, present: false, children } };
	}, [purpose, path, shows]);
}

/**
 * Whether a session of a group shows: every one while the group is unfolded, else only the one that is open. Without a
 * group the answer doesn't count, and `others` only gives the hook something to read.
 */
function useIsShown(group: Group | undefined): (session: WorkspaceId) => boolean {
	const [open] = usePageSlot(GroupOpen[group?.name ?? "others"], group?.project);
	const { path } = useContext(CurrentPage);
	return useMemo(() => (session) => open || path.includes(session), [open, path]);
}

/**
 * A row of the sidebar: Pi Roam's own, or what an added row stands for. The session of a task that is over is drawn as
 * one at rest wherever it stands, in Pinned too.
 */
export function TeamRailRow({
	row: given,
	model,
	BuiltIn,
}: Around<{ readonly row: RailRow; readonly model: RailModel }>) {
	const broken = useContext(ReportBroken);
	const { over } = useContext(CurrentPage);
	const row = useMemo(() => (over.has(given.workspace) ? atRest(given) : given), [over, given]);
	const purpose = purposes.get(row.path);
	if (purpose === undefined) return <BuiltIn model={model} row={row} />;
	return (
		<Guard fallback={null} onBroken={broken} what={`${teamPlugin.name}: drawing the tree's ${purpose.kind}`}>
			<RowByPurpose BuiltIn={BuiltIn} model={model} purpose={purpose} row={row} />
		</Guard>
	);
}

/** A session's row without its status. Its `path` stays the same array, by which `purposes` knows it. */
function atRest(row: RailRow): RailRow {
	if (row.kind !== "workspace" || row.presence.kind !== "present") return row;
	return { ...row, presence: withoutStatus(row.presence) };
}

function RowByPurpose({
	purpose,
	row,
	model,
	BuiltIn,
}: Around<{ readonly row: RailRow; readonly model: RailModel }> & { readonly purpose: RowPurpose }) {
	switch (purpose.kind) {
		case "member":
			return <MemberRow BuiltIn={BuiltIn} ending={purpose.ending} model={model} role={purpose.role} row={row} />;
		case "helpers":
			return <SubagentLines of={purpose.of} />;
		case "branch":
			// There is nothing to see in this row itself. The level below it shows, and the stylesheet draws the line
			// along that.
			return <span className={styles.branch} hidden />;
		case "fold":
			return <GroupRow group={purpose} name={row.name} />;
	}
}

/** The row of a group. The whole row is one button, as Pi Roam's own Archive is. */
function GroupRow({ group, name }: { readonly group: Group; readonly name: string }) {
	const [open, setOpen] = usePageSlot(GroupOpen[group.name], group.project);
	const chevron = (
		<span aria-hidden className={`${styles.icon} ${styles.chevron} ${group.name === "others" ? rowEnd.arrow : ""}`}>
			<KeyboardArrowDownIcon />
		</span>
	);
	return (
		<Button
			aria-expanded={open}
			className={`${rowEnd.row} ${styles.group} ${group.name === "finished" ? styles.finished : ""}`}
			data-vantuh-sessions={group.name}
			hierarchy="tertiary"
			onClick={() => setOpen(!open)}
		>
			{group.name === "finished" ? (
				chevron
			) : (
				<span className={styles.icon}>{open ? <FolderOpenIcon /> : <FolderIcon />}</span>
			)}
			<span className={styles.name}>{name}</span>
			<HiddenActivity group={group} />
			{group.name === "finished" ? null : chevron}
		</Button>
	);
}

/**
 * What the end of a group's row says of the sessions folded away: the number of their questions, and in "Other
 * sessions" a mark for the most urgent status among them. Questions hide every mark but that of a failure.
 */
function HiddenActivity({ group }: { readonly group: Group }) {
	const shows = useIsShown(group);
	const { waiting, over } = useContext(CurrentPage);
	const hidden = useMemo(() => group.children.filter(({ workspace }) => !shows(workspace)), [group, shows]);
	const asks = waiting.filter(({ session }) => hidden.some(({ workspace }) => workspace === session)).length;
	const status = mostUrgent(
		hidden.map(({ workspace, presence }) =>
			presence.kind === "present" && !over.has(workspace) ? markOf(presence) : "idle",
		),
	);
	if (status === "idle" && asks === 0) return null;
	const showsMark = status !== "idle" && (asks === 0 || status === "failed");
	return (
		<span className={rowEnd.signs}>
			{showsMark ? <SessionMark status={status} /> : null}
			{asks > 0 ? <WaitingNumber count={asks} /> : null}
		</span>
	);
}
