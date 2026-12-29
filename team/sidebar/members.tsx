// The rows of Main, the coordinators and their subagents in the sidebar. To Pi Roam's own row of a session this adds an
// icon, an arrow that folds its subagents, and a mark when one of those folded away has failed.
// A subagent isn't a session: it is a further conversation inside one. So its row opens the tab that Pi Roam has for
// it, and puts that beside the chat first, or it would open in a split view.
// In the names that are stored or that stand in the page (`helpers-open`, `data-vantuh-helper`, `showHelpers`) a
// subagent is called a helper.

import { IconButton } from "@earendil-works/elanor-react";
import { bool, idOf, NO_TIME, sessionOf, ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AgentKind, type SubagentRow } from "@earendil-works/pi-roam/v1/sessions";
import {
	CallSplitIcon,
	KeyboardArrowDownIcon,
	plugin,
	type StoredSlotValue,
	slotOf,
	useHeldEach,
	useHost,
	useLinks,
	useMessages,
	usePageSlot,
	usePageView,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useDrawnPage } from "@earendil-works/pi-roam/v1/web/kit";
import { applyPaneEdit, groupOf, type PaneId, type PaneNode, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { markOf, SessionMark, TimeAgo, useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { SubagentPane } from "@earendil-works/pi-roam/v1/web/subagents";
import { type ComponentType, type CSSProperties, createContext, type ReactNode, useContext, useMemo } from "react";
import { type Area, Areas, TRANSCRIPT } from "../../panes-as-tabs/area.ts";
import { WaitingNumber } from "../../projects/asking.tsx";
import rowEnd from "../../projects/row-end.module.css";
import { useWaiting, type Waiting } from "../../projects/waiting.ts";
import type { Around } from "../../projects/wrap.tsx";
import { messages } from "../messages.ts";
import styles from "./rail.module.css";
import type { NotLanded } from "./tree.ts";

export type MemberRole = "main" | "coordinator";

/** Whether a session's subagents are unfolded. Kept for each person on this device. */
const SubagentsOpen = plugin("vantuh.team").pageSlot<boolean>("helpers-open", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

type PageState = {
	/** The workspaces from the outermost to the one that is open: areas, the project, the session. */
	readonly path: readonly WorkspaceId[];
	/** The subagent whose conversation is open. */
	readonly subagent: string | undefined;
	/** The questions that wait for the person. */
	readonly waiting: readonly Waiting[];
};

/** What is open on the page, and what waits for the person. Read once here for all rows. */
export const CurrentPage = createContext<PageState>({ path: [], subagent: undefined, waiting: [] });

export function CurrentPageProvider({ children }: { readonly children: ReactNode }) {
	const waiting = useWaiting();
	// At each click the page is loading for a moment. `useDrawnPage` keeps the last one until then, or a folded row
	// would come and go.
	const page = useDrawnPage(usePageView());
	const path = page.kind === "app" || page.kind === "target" ? page.path : undefined;
	// A conversation's address is `~side/<pane>/<conversation>` in a tab of its own, or `~c/<conversation>` in the chat.
	const [first, part, conversationInPane] = page.kind === "app" ? page.piece : [];
	const conversation =
		first === "~side" && part === SubagentPane.part ? conversationInPane : first === "~c" ? part : undefined;
	const current = useMemo(
		() => ({ path: (path ?? []).map(({ workspace }) => workspace), subagent: conversation, waiting }),
		[path, conversation, waiting],
	);
	return <CurrentPage value={current}>{children}</CurrentPage>;
}

const NONE: readonly SubagentRow[] = [];

/**
 * A session's subagents without the archived ones, and which of them show: all when unfolded, else only the one that is
 * open.
 */
function useSubagents(session: WorkspaceId) {
	const agent = useSessionAgent(sessionOf(session), ["subagents"]);
	const all = agent.kind === "ready" ? agent.held.data.subagents.rows : NONE;
	const [open, setOpen] = usePageSlot(SubagentsOpen, session);
	const { path, subagent: subagentOnPage } = useContext(CurrentPage);
	const current = path.at(-1) === session ? subagentOnPage : undefined;
	const shown = open ? all : all.filter(({ conversation }) => conversation === current);
	return { all, shown, open, setOpen, current };
}

/**
 * Whether a subagent has failed in any of the sessions. It takes three steps: each session's agent thing, the subagents
 * of each, and their state.
 */
export function useAnyFailed(sessions: readonly WorkspaceId[]): boolean {
	const lists = useHeldEach(
		ThingsList,
		useMemo(
			() => sessions.map((workspace) => ({ workspace, kind: AgentKind.name, from: "here" as const })),
			[sessions],
		),
		["list"],
	);
	const agents = useMemo(
		() =>
			lists.flatMap((hold, index) => {
				const row = hold.kind === "ready" ? hold.held.data.list.rows[0] : undefined;
				const thing = row && idOf(AgentKind, row);
				return thing === undefined ? [] : [{ workspace: sessions[index]!, thing }];
			}),
		[lists, sessions],
	);
	return useHeldEach(AgentKind.contract, agents, ["subagents"]).some(
		(hold) => hold.kind === "ready" && hold.held.data.subagents.rows.some(({ run }) => run.kind === "failed"),
	);
}

/**
 * The row of Main or a coordinator: Pi Roam's own row with the icon of its role, the arrow for its subagents, and a
 * mark when one of those has failed. How a task ended that didn't land (`ending`) stands after the name. Pi Roam's row
 * has no place for a word there, so the stylesheet draws it.
 */
export function MemberRow({
	role,
	ending,
	row,
	model,
	BuiltIn,
}: Around<{ readonly row: RailRow; readonly model: RailModel }> & {
	readonly role: MemberRole;
	readonly ending: NotLanded | undefined;
}) {
	const { t } = useMessages(messages);
	const { all, shown, open, setOpen, current } = useSubagents(row.workspace);
	const subagentShown = shown.some(({ conversation }) => conversation === current);
	const drawn = useMemo(() => memberModel(model, role, subagentShown), [model, role, subagentShown]);
	const failed = all.some((each) => each.run.kind === "failed" && !shown.includes(each));
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the row's own link is what is pressed, by a pointer or a key.
		// biome-ignore lint/a11y/useKeyWithClickEvents: Enter on the link is a click too.
		<div
			className={`${styles.member} ${role === "main" ? styles.main : ""} ${ending === undefined ? "" : styles.ended}`}
			data-vantuh-role={role}
			onClick={({ target }) => {
				if (target instanceof Element && target.closest("a[data-coding-row]") !== null) setOpen(true);
			}}
			style={ending && ({ "--ending": JSON.stringify(t(ending)) } as CSSProperties)}
		>
			{all.length === 0 ? null : (
				<IconButton
					aria-expanded={open}
					aria-label={t(open ? "hideHelpers" : "showHelpers", row.name)}
					className={styles.arrow}
					density="compact"
					hierarchy="tertiary"
					onClick={() => setOpen(!open)}
				>
					<span aria-hidden className={styles.chevron}>
						<KeyboardArrowDownIcon />
					</span>
				</IconButton>
			)}
			<HiddenFailure value={failed}>
				<BuiltIn model={drawn} row={row} />
			</HiddenFailure>
		</div>
	);
}

/**
 * Whether a subagent that is folded away has failed, for the mark in the row. Its questions need no sign here: the
 * number on the session's row counts them already.
 */
const HiddenFailure = createContext(false);

/** Pi Roam's model of the rows, changed for a row of Main or a coordinator. */
function memberModel(model: RailModel, role: MemberRole, subagentShown: boolean): RailModel {
	return {
		...model,
		// While a subagent is open its own row is the selected one, not the session's.
		state: { ...model.state, useSelected: (row) => model.state.useSelected(row) && !subagentShown },
		look: (row) => {
			const look = model.look(row);
			return {
				...look,
				// Where Pi Roam also lists what is in a session, the start of the row folds that, and has to go on doing
				// so.
				lead: look.lead === "disclosure" ? "fold" : "icon",
				icon: { kind: "row", component: ICONS[role] },
				mark: look.mark && withFailureMark(look.mark),
			};
		},
	};
}

type MarkView = ComponentType<{ readonly row: RailRow }>;

/**
 * One component for each mark, made once. With a new one at each drawing, React would build the marks of all rows anew.
 */
const failureMarks = new WeakMap<MarkView, MarkView>();

/** Pi Roam's mark at the end of a row, with a red one beside it when a hidden subagent has failed. */
function withFailureMark(Mark: MarkView): MarkView {
	const made = failureMarks.get(Mark);
	if (made !== undefined) return made;
	const Marked: MarkView = ({ row }) => {
		const failed = useContext(HiddenFailure);
		const own = row.kind === "workspace" && row.presence.kind === "present" ? markOf(row.presence) : "idle";
		// Pi Roam's mark alone. Where that draws nothing, the row shows its time.
		if (!failed || own === "failed") return <Mark row={row} />;
		return (
			<span className={rowEnd.signs}>
				<SessionMark status="failed" />
				<Mark row={row} />
			</span>
		);
	};
	failureMarks.set(Mark, Marked);
	return Marked;
}

const ICONS = { main: MainIcon, coordinator: CoordinatorIcon };

function MainIcon() {
	return (
		<RoleIcon name="main">
			<svg aria-hidden="true" fill="currentColor" viewBox="0 0 20 20">
				<path d="M10 3.5 16.5 10 10 16.5 3.5 10Z" />
			</svg>
		</RoleIcon>
	);
}

function CoordinatorIcon() {
	return (
		<RoleIcon name="coordinator">
			<CallSplitIcon />
		</RoleIcon>
	);
}

function RoleIcon({ name, children }: { readonly name: MemberRole | "helper"; readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	return (
		<span aria-label={t(name)} className={styles.role} data-vantuh-icon={name} role="img" title={t(name)}>
			{children}
		</span>
	);
}

/** The rows of a session's subagents, below its own row. */
export function SubagentLines({ of }: { readonly of: RailRow }) {
	const { t } = useMessages(messages);
	const { shown, current } = useSubagents(of.workspace);
	if (shown.length === 0) return <span className={styles.nothing} hidden />;
	return (
		<ul aria-label={t("helpersOf", of.name)} className={styles.subagents}>
			{shown.map((row) => (
				<SubagentLine
					key={row.conversation}
					row={row}
					selected={row.conversation === current}
					session={of.workspace}
				/>
			))}
		</ul>
	);
}

type SubagentLineProps = { readonly session: WorkspaceId; readonly row: SubagentRow; readonly selected: boolean };

function SubagentLine({ session, row, selected }: SubagentLineProps) {
	const { conversation, name, run, lastActivityAt } = row;
	const host = useHost();
	const links = useLinks();
	const { waiting } = useContext(CurrentPage);
	const asks = waiting.filter((each) => each.session === session && each.conversation === conversation).length;
	const status = subagentStatus(row);
	const piece = ["~side", SubagentPane.part, conversation];
	return (
		<li>
			<a
				aria-current={selected ? "page" : undefined}
				className={`${rowEnd.row} ${styles.subagent}`}
				data-vantuh-helper={`${session}:${conversation}`}
				href={links.href({ kind: "workspace", workspace: session }, { kind: "piece", piece })}
				// This runs before the link opens the tab. Once the tab has its place, it stays there.
				onClick={() => slotOf(host, Areas, session).set((area) => withTabBesideChat(area, conversation))}
				title={name}
			>
				<span className={styles.icon}>
					<RoleIcon name="helper">
						<svg aria-hidden="true" fill="currentColor" viewBox="0 0 20 20">
							<circle cx="10" cy="10" r="2.5" />
						</svg>
					</RoleIcon>
				</span>
				<span className={styles.name}>{name}</span>
				{asks > 0 || status !== "idle" ? (
					<span className={rowEnd.signs}>
						{status === "failed" || (status === "working" && asks === 0) ? (
							<SessionMark reason={run.kind === "failed" ? run.reason : undefined} status={status} />
						) : null}
						{asks > 0 ? <WaitingNumber count={asks} /> : null}
					</span>
				) : (
					<TimeAgo at={lastActivityAt} className={styles.time} />
				)}
			</a>
		</li>
	);
}

/**
 * How a subagent stands. One that has never been active is about to start, so it counts as working. Pi Roam doesn't say
 * whether somebody has read a subagent's answer, so there is no `unread`.
 */
function subagentStatus({ run, lastActivityAt }: SubagentRow) {
	if (run.kind === "failed") return "failed";
	return run.kind === "busy" || (run.kind === "idle" && lastActivityAt === NO_TIME) ? "working" : "idle";
}

const SUBAGENT_PANE = `side:${SubagentPane.part}/`;

/**
 * The layout of a session's page (`area`) with the subagent's tab in the same group as the chat, as wide as that. Pi
 * Roam itself would open it in a split. Subagents that are in a split already move along, as the chat's group takes the
 * whole width only once no split is left.
 */
function withTabBesideChat(area: Area, conversation: string): Area {
	const tree = area.tree as unknown as PaneNode;
	const chat = groupOf(tree, TRANSCRIPT)?.paneGroup;
	if (chat === undefined) return area;
	const pane = `${SUBAGENT_PANE}${encodeURIComponent(conversation)}` as PaneId;
	let next = groupOf(tree, pane) === undefined ? addTab(tree, chat, pane) : tree;
	for (const each of panesOf(next))
		if (each.startsWith(SUBAGENT_PANE) && groupOf(next, each)?.paneGroup !== chat)
			next = applyPaneEdit(next, { kind: "move", pane: each, paneGroup: chat, before: null });
	const view = { kind: "part", part: SubagentPane.part, tabs: "each", piece: [conversation] };
	const views = { ...(area.views as Record<string, StoredSlotValue>), [pane]: view };
	return { ...area, tree: next as unknown as StoredSlotValue, views };
}

/** The layout with one more tab in the group `group`; a split holds groups or further splits. */
function addTab(node: PaneNode, group: string, pane: PaneId): PaneNode {
	if (node.kind === "split") return { ...node, children: node.children.map((child) => addTab(child, group, pane)) };
	return node.paneGroup === group ? { ...node, tabs: [...node.tabs, pane] } : node;
}
