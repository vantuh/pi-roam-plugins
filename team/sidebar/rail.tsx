// The sidebar of a project with a team as a tree: Main, and under it on a thin line its own subagents, the coordinators at
// work with theirs, and the finished ones in a group that folds; every other session in one more group. Only the coding
// rail's model changes (`../../projects/wrap.tsx`): its sessions' links, menus, pins and marks stay the rail's. A level with
// a team gets more places, whose levels are those sessions' own rows. Such a place is no workspace: it is told from a real
// one by its path (`places`), and this file draws its row and answers its level.

import { Button } from "@earendil-works/elanor-react";
import { bool, type ChildRow, idOf, type KindName, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	FolderIcon,
	FolderOpenIcon,
	KeyboardArrowDownIcon,
	plugin,
	useHeldEach,
	useMessages,
	usePageSlot,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import type { HeldLevel, LevelAnswer, LevelSource, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { WaitingNumber } from "../../projects/asking.tsx";
import rowEnd from "../../projects/row-end.module.css";
import { useWhole } from "../../projects/whole.ts";
import { type Around, Guard } from "../../projects/wrap.tsx";
import { AllTeams, type Task, TeamKind } from "../contract.ts";
import { messages } from "../messages.ts";
import { teamPlugin } from "../plugin.ts";
import { Helpers, Member, Now, NowProvider, type Role, useAnyFailed } from "./members.tsx";
import styles from "./rail.module.css";
import { loudest, treeOf } from "./tree.ts";

type FoldKind = "others" | "finished";

/** Whether a project's groups are open, per person on this device. */
const web = plugin("vantuh.team");
const FOLDED = { initial: false, stored: { version: 1, schema: bool() } };
const Folds = {
	others: web.pageSlot<boolean>("others-open", FOLDED),
	finished: web.pageSlot<boolean>("finished-open", FOLDED),
};

/** Sessions of a project in one group: their rows in their order, and as the level's list has them. */
type Fold = {
	readonly kind: "fold";
	readonly fold: FoldKind;
	readonly project: WorkspaceId;
	readonly rows: readonly RailRow[];
	readonly children: readonly ChildRow[];
};

/** What a row this file made stands for. */
type Place =
	| { readonly kind: "member"; readonly role: Role }
	| { readonly kind: "helpers"; readonly of: RailRow }
	/** The coordinators under Main. */
	| { readonly kind: "branch"; readonly rows: readonly RailRow[] }
	| Fold;

/** Each of these rows by its path, which the rail hands on to the level below the row. */
const places = new WeakMap<readonly WorkspaceId[], Place>();

/** Whose sessions are a team's own, by the team's project, and whether the person may open its Main. */
type Teams = ReadonlyMap<
	WorkspaceId,
	{
		readonly main: string | null;
		readonly tasks: readonly Pick<Task, "session" | "state">[];
		readonly use: boolean;
	}
>;

/** Tells the rail that a row of this file's can't be drawn. */
const Broken = createContext<() => void>(() => {});

type Names = { readonly others: string; finished(count: number, landed: boolean): string };

export function Rail({ model, BuiltIn }: Around<{ readonly model: RailModel }>) {
	const teams = useTeams();
	const { t } = useMessages(messages);
	const source = useMemo(() => treeSource(model.source), [model.source]);
	const tree = useMemo(() => {
		const finished = (count: number, landed: boolean) => t(landed ? "landedCount" : "finishedCount", count);
		return treeModel(model, source, teams, { others: t("others"), finished });
	}, [model, source, teams, t]);
	// A row that can't be drawn would hide those below it: the rail's own list then, until the page is loaded anew.
	const [broken, setBroken] = useState(false);
	return (
		<NowProvider>
			<Broken value={useCallback(() => setBroken(true), [])}>
				<BuiltIn model={broken ? model : tree} />
			</Broken>
		</NowProvider>
	);
}

/** Every team the person may read; the project of any other keeps Pi Roam's own list. */
export function useTeams(): Teams {
	const list = useWhole(useSelection(AllTeams, { workspace: PI_WORKSPACE, screen: "pi.page" }));
	const rows = list.kind === "ready" ? list.rows : undefined;
	const asked = useMemo(
		() =>
			(rows ?? []).flatMap(({ kind, parent, row }) => {
				const thing = idOf(TeamKind, { kind, thing: row });
				return thing === undefined ? [] : [{ workspace: parent, thing }];
			}),
		[rows],
	);
	const holds = useHeldEach(TeamKind.contract, asked, ["main", "tasks"]);
	return useMemo(() => {
		const teams = new Map();
		for (const [at, { workspace }] of asked.entries()) {
			const hold = holds[at];
			if (hold?.kind !== "ready") continue;
			const { main, tasks } = hold.held.data;
			teams.set(workspace, { main, tasks: tasks.rows, use: hold.held.can.use !== undefined });
		}
		return teams;
	}, [asked, holds]);
}

function treeModel(model: RailModel, source: LevelSource, teams: Teams, names: Names): RailModel {
	return {
		...model,
		source,
		level: (held) => {
			const place = places.get(held.path);
			if (place !== undefined)
				return { workspace: held.path.at(-1)!, sessions: rowsOf(place, held), places: NO_ROWS };
			const level = model.level(held);
			const team = teams.get(level.workspace);
			if (team === undefined) return level;
			const { main, open, finished, landed, others } = treeOf(level.sessions, team.main, team.tasks);
			const fold = (kind: FoldKind, rows: readonly RailRow[], name: string) => {
				if (rows.length === 0) return NO_ROWS;
				const ids = new Set(rows.map((row) => row.workspace));
				const children = (held.children ?? []).filter((child) => ids.has(child.workspace));
				const project = level.workspace;
				return [placeRow(held.path, kind, project, name, { kind: "fold", fold: kind, project, rows, children })];
			};
			const coordinators = [
				...open.flatMap((row) => withHelpers(row, "coordinator")),
				...fold("finished", finished, names.finished(finished.length, landed)),
			];
			return {
				...level,
				sessions: main === undefined ? coordinators : underMain(main, coordinators),
				places: [...fold("others", others, names.others), ...level.places],
			};
		},
	};
}

const NO_ROWS: readonly RailRow[] = [];

/** The rows of the level below a row of this file's, those of `held` where they fold. */
function rowsOf(place: Place, held: HeldLevel): readonly RailRow[] {
	if (place.kind === "branch") return place.rows;
	if (place.kind !== "fold") return NO_ROWS;
	const shown = new Set(held.children?.map(({ workspace }) => workspace));
	const rows = place.rows.filter(({ workspace }) => shown.has(workspace));
	return place.fold === "others" ? rows : rows.flatMap((row) => withHelpers(row, "coordinator"));
}

function underMain(main: RailRow, rows: readonly RailRow[]): readonly RailRow[] {
	const branch = placeRow(main.path.slice(0, -1), "branch", main.workspace, "", { kind: "branch", rows });
	return [...withHelpers(main, "main"), ...(rows.length === 0 ? [] : [branch])];
}

/** The rail's row for `row` with its role's look, and the place of its subagents. */
function withHelpers(row: RailRow, role: Role): readonly [RailRow, RailRow] {
	return [
		member(row, role),
		placeRow(row.path.slice(0, -1), "helpers", row.workspace, "", { kind: "helpers", of: row }),
	];
}

/** The rail draws a row anew only for another object: each session's stays while the rail's own does. */
const members = new WeakMap<RailRow, { readonly role: Role; readonly row: RailRow }>();

/** A copy, so that the same session's row elsewhere (Pinned, a rail without the team) stays as it is. */
function member(row: RailRow, role: Role): RailRow {
	const kept = members.get(row);
	if (kept?.role === role) return kept.row;
	const made = { ...row, path: [...row.path] };
	places.set(made.path, { kind: "member", role });
	members.set(row, { role, row: made });
	return made;
}

/** A row of this file's: inert, so the rail reads nothing of it and always asks for its level, which folds by itself. */
function placeRow(above: readonly WorkspaceId[], kind: string, of: WorkspaceId, name: string, place: Place): RailRow {
	const workspaceKind = teamPlugin.id(kind) as string as KindName;
	const workspace = `${workspaceKind}:${of}` as WorkspaceId;
	const path = [...above, workspace];
	places.set(path, place);
	return { kind: "workspace", workspace, workspaceKind, name, path, presence: { kind: "inert" }, access: undefined };
}

function treeSource(source: LevelSource): LevelSource {
	return {
		...source,
		useLevel: (workspace, path) => {
			const place = places.get(path);
			const level = source.useLevel(place === undefined ? workspace : undefined, path);
			const own = useOwnLevel(place, path);
			return place === undefined ? level : own;
		},
	};
}

function useOwnLevel(place: Place | undefined, path: readonly WorkspaceId[]): LevelAnswer<HeldLevel> {
	const shows = useShows(place?.kind === "fold" ? place : undefined);
	return useMemo(() => {
		const children = place?.kind === "fold" ? place.children.filter(({ workspace }) => shows(workspace)) : [];
		// Nothing below the row, as while a level loads.
		if (children.length === 0 && place?.kind !== "branch") return { kind: "loading" };
		return { kind: "ready", value: { path, present: false, children } };
	}, [place, path, shows]);
}

/** Whether a session shows below its group's row: all of them while it is open, else the one the page is on. */
function useShows(group: Fold | undefined): (session: WorkspaceId) => boolean {
	const [open] = usePageSlot(Folds[group?.fold ?? "others"], group?.project);
	const { path } = useContext(Now);
	return useMemo(() => (session) => open || path.includes(session), [open, path]);
}

export function Row(props: Around<{ readonly row: RailRow; readonly model: RailModel }>) {
	const { row, model, BuiltIn } = props;
	const broken = useContext(Broken);
	const place = places.get(row.path);
	if (place === undefined) return <BuiltIn model={model} row={row} />;
	return (
		<Guard fallback={null} onBroken={broken} what={`${teamPlugin.name}: drawing the tree's ${place.kind}`}>
			<PlaceRow {...props} place={place} />
		</Guard>
	);
}

function PlaceRow({
	place,
	row,
	model,
	BuiltIn,
}: Around<{ readonly row: RailRow; readonly model: RailModel }> & { readonly place: Place }) {
	switch (place.kind) {
		case "member":
			return <Member BuiltIn={BuiltIn} model={model} role={place.role} row={row} />;
		case "helpers":
			return <Helpers of={place.of} />;
		case "branch":
			// Its level is what shows: the stylesheet draws the line along it.
			return <span className={styles.branch} hidden />;
		case "fold":
			return <FoldRow group={place} name={row.name} />;
	}
}

/** A group's line, one button as the rail's Archive is. */
function FoldRow({ group, name }: { readonly group: Fold; readonly name: string }) {
	const [open, setOpen] = usePageSlot(Folds[group.fold], group.project);
	const chevron = (
		<span aria-hidden className={`${styles.icon} ${styles.chevron} ${group.fold === "others" ? rowEnd.arrow : ""}`}>
			<KeyboardArrowDownIcon />
		</span>
	);
	return (
		<Button
			aria-expanded={open}
			className={`${rowEnd.row} ${styles.fold} ${group.fold === "finished" ? styles.finished : ""}`}
			data-vantuh-sessions={group.fold}
			hierarchy="tertiary"
			onClick={() => setOpen(!open)}
		>
			{group.fold === "finished" ? (
				chevron
			) : (
				<span className={styles.icon}>{open ? <FolderOpenIcon /> : <FolderIcon />}</span>
			)}
			<span className={styles.name}>{name}</span>
			<HiddenMark group={group} />
			{group.fold === "finished" ? null : chevron}
		</Button>
	);
}

/** What the sessions folded away want: that one failed, and their questions, else the status that most asks for a look. */
function HiddenMark({ group }: { readonly group: Fold }) {
	const shows = useShows(group);
	const { waiting } = useContext(Now);
	const hidden = useMemo(() => group.children.filter(({ workspace }) => !shows(workspace)), [group, shows]);
	const ids = useMemo(() => hidden.map(({ workspace }) => workspace), [hidden]);
	// Of an ordinary session its own status says enough.
	const failed = useAnyFailed(group.fold === "finished" ? ids : NO_IDS);
	const asks = waiting.filter(({ session }) => session !== undefined && ids.includes(session)).length;
	const status = loudest([
		...hidden.map(({ presence }) => (presence.kind === "present" ? markOf(presence) : "idle")),
		failed ? "failed" : "idle",
	]);
	if (status === "idle" && asks === 0) return null;
	return (
		<span className={rowEnd.signs}>
			{status === "idle" || (asks > 0 && status !== "failed") ? null : <SessionMark status={status} />}
			{asks > 0 ? <WaitingNumber count={asks} /> : null}
		</span>
	);
}

const NO_IDS: readonly WorkspaceId[] = [];
