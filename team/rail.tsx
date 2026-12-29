// The sidebar of a project with a team: Main, the coordinators' sessions, then every other session in one group that
// folds. Only the coding rail's model changes (`../projects/wrap.tsx`): a level with a team gets one more place, whose
// level is those sessions' own rows, so their links, menus, pins and marks stay the rail's. That place is no workspace: it
// is told from a real one by its path (`groups`), and this file draws its row and answers its level.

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
	usePageView,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import type { HeldLevel, LevelAnswer, LevelSource, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useDrawnPage } from "@earendil-works/pi-roam/v1/web/kit";
import { markOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo } from "react";
import { useWaiting } from "../projects/waiting.ts";
import { useWhole } from "../projects/whole.ts";
import type { Around } from "../projects/wrap.tsx";
import { AllTeams, type Task, TeamKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { loudest, splitByTeam } from "./others.ts";
import { teamPlugin } from "./plugin.ts";
import styles from "./rail.module.css";

/** Whether a project's group is open, per person on this device. */
const Open = plugin("vantuh.team").pageSlot<boolean>("others-open", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

/** A project's other sessions: their rows as the rail made and ordered them, and as the level's list has them. */
type Group = {
	readonly project: WorkspaceId;
	readonly rows: readonly RailRow[];
	readonly children: readonly ChildRow[];
};

/** Each group by its row's path, which the rail hands on to the level below the row. */
const groups = new WeakMap<readonly WorkspaceId[], Group>();

const GROUP = teamPlugin.id("others") as string as KindName;

/** Whose sessions are a team's own, by the team's project. */
type Teams = ReadonlyMap<
	WorkspaceId,
	{ readonly main: string | null; readonly tasks: readonly Pick<Task, "session">[] }
>;

export function Rail({ model, BuiltIn }: Around<{ readonly model: RailModel }>) {
	const teams = useTeams();
	const name = useMessages(messages).t("others");
	const source = useMemo(() => groupedSource(model.source), [model.source]);
	return <BuiltIn model={useMemo(() => groupedModel(model, source, teams, name), [model, source, teams, name])} />;
}

/** Every team the person may read; the project of any other keeps Pi Roam's own list. */
function useTeams(): Teams {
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
			teams.set(workspace, { main, tasks: tasks.rows });
		}
		return teams;
	}, [asked, holds]);
}

function groupedModel(model: RailModel, source: LevelSource, teams: Teams, name: string): RailModel {
	return {
		...model,
		source,
		level: (held) => {
			const group = groups.get(held.path);
			if (group !== undefined) {
				const shown = new Set(held.children?.map(({ workspace }) => workspace));
				const sessions = group.rows.filter(({ workspace }) => shown.has(workspace));
				return { workspace: held.path.at(-1)!, sessions, places: [] };
			}
			const level = model.level(held);
			const found = teams.get(level.workspace);
			if (found === undefined) return level;
			const { team, others } = splitByTeam(level.sessions, found.main, found.tasks);
			if (others.length === 0) return { ...level, sessions: team };
			return { ...level, sessions: team, places: [rowOf(level.workspace, name, held, others), ...level.places] };
		},
	};
}

function groupedSource(source: LevelSource): LevelSource {
	return {
		...source,
		useLevel: (workspace, path) => {
			const group = groups.get(path);
			const level = source.useLevel(group === undefined ? workspace : undefined, path);
			const own = useGroupLevel(group, path);
			return group === undefined ? level : own;
		},
	};
}

/** The group's row: inert, so the rail reads nothing of it and always asks for its level, which folds by itself. */
function rowOf(project: WorkspaceId, name: string, held: HeldLevel, rows: readonly RailRow[]): RailRow {
	const workspace = `${GROUP}:${project}` as WorkspaceId;
	const path = [...held.path, workspace];
	const ids = new Set(rows.map((row) => row.workspace));
	groups.set(path, { project, rows, children: (held.children ?? []).filter((child) => ids.has(child.workspace)) });
	return {
		kind: "workspace",
		workspace,
		workspaceKind: GROUP,
		name,
		path,
		presence: { kind: "inert" },
		access: undefined,
	};
}

/** Whether a session shows below the group's row: all of them while it is open, else the one the page is on. */
function useShows(group: Group | undefined): (session: WorkspaceId) => boolean {
	const [open] = usePageSlot(Open, group?.project);
	// The page is loading for a moment at each click: its row must not come and go with that.
	const page = useDrawnPage(usePageView());
	const path = page.kind === "app" || page.kind === "target" ? page.path : undefined;
	return useMemo(
		() => (session) => open || path?.some(({ workspace }) => workspace === session) === true,
		[open, path],
	);
}

function useGroupLevel(group: Group | undefined, path: readonly WorkspaceId[]): LevelAnswer<HeldLevel> {
	const shows = useShows(group);
	return useMemo(() => {
		const children = (group?.children ?? []).filter(({ workspace }) => shows(workspace));
		// Nothing below the row, as while a level loads.
		return children.length === 0 ? { kind: "loading" } : { kind: "ready", value: { path, present: false, children } };
	}, [group, path, shows]);
}

export function Row({ row, model, BuiltIn }: Around<{ readonly row: RailRow; readonly model: RailModel }>) {
	const group = groups.get(row.path);
	return group === undefined ? <BuiltIn model={model} row={row} /> : <GroupRow group={group} name={row.name} />;
}

/** The group's line, one button as the rail's Archive is. */
function GroupRow({ group, name }: { readonly group: Group; readonly name: string }) {
	const [open, setOpen] = usePageSlot(Open, group.project);
	return (
		<Button
			aria-expanded={open}
			className={styles.group}
			data-vantuh-other-sessions={open ? "open" : "folded"}
			hierarchy="tertiary"
			onClick={() => setOpen(!open)}
		>
			<span className={styles.icon}>{open ? <FolderOpenIcon /> : <FolderIcon />}</span>
			<span className={styles.name}>{name}</span>
			<HiddenMark group={group} />
			<span aria-hidden className={`${styles.icon} ${styles.chevron}`}>
				<KeyboardArrowDownIcon />
			</span>
		</Button>
	);
}

/** What the sessions folded away want of the person: their questions, else the status that most asks for a look. */
function HiddenMark({ group }: { readonly group: Group }) {
	const { t } = useMessages(messages);
	const shows = useShows(group);
	const waiting = useWaiting();
	const hidden = group.children.filter(({ workspace }) => !shows(workspace));
	const asks = waiting.filter(({ session }) => hidden.some(({ workspace }) => workspace === session)).length;
	if (asks > 0)
		return (
			<span aria-label={t("waits", asks)} className={styles.waiting} role="img" title={t("waits", asks)}>
				{asks}
			</span>
		);
	const status = loudest(hidden.map(({ presence }) => (presence.kind === "present" ? markOf(presence) : "idle")));
	return status === "idle" ? null : <SessionMark status={status} />;
}
