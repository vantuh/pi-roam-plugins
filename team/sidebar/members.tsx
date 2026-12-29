// The team's sessions in the sidebar (`rail.tsx`): each one's icon, the arrow that folds its subagents, what it says of
// those folded away; and the subagents' rows. A subagent is a conversation in its session, no session of its own, so its
// row opens Pi Roam's tab for it, put beside the chat at the area's whole width first.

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
import { type ComponentType, createContext, type ReactNode, useContext, useMemo } from "react";
import { type Area, Areas, TRANSCRIPT } from "../../panes-as-tabs/area.ts";
import { WaitingNumber } from "../../projects/asking.tsx";
import rowEnd from "../../projects/row-end.module.css";
import { useWaiting, type Waiting } from "../../projects/waiting.ts";
import type { Around } from "../../projects/wrap.tsx";
import { messages } from "../messages.ts";
import styles from "./rail.module.css";

export type Role = "main" | "coordinator";

/** Whether a session's subagents show, per person on this device. */
const HelpersOpen = plugin("vantuh.team").pageSlot<boolean>("helpers-open", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

type Shown = {
	/** The places the page is in, down to its session. */
	readonly path: readonly WorkspaceId[];
	/** The subagent it shows. */
	readonly helper: string | undefined;
	readonly waiting: readonly Waiting[];
};

/** What the page shows and what waits for the person, read once for all rows. */
export const Now = createContext<Shown>({ path: [], helper: undefined, waiting: [] });

export function NowProvider({ children }: { readonly children: ReactNode }) {
	const waiting = useWaiting();
	// The page is loading for a moment at each click: a folded row must not come and go with that.
	const page = useDrawnPage(usePageView());
	const at = page.kind === "app" || page.kind === "target" ? page.path : undefined;
	const [first, part, helper] = page.kind === "app" ? page.piece : [];
	const conversation = first === "~side" && part === SubagentPane.part ? helper : first === "~c" ? part : undefined;
	const now = useMemo(
		() => ({ path: (at ?? []).map(({ workspace }) => workspace), helper: conversation, waiting }),
		[at, conversation, waiting],
	);
	return <Now value={now}>{children}</Now>;
}

const NONE: readonly SubagentRow[] = [];

/** A session's subagents that aren't archived, and which of them show: all while open, else the one the page is on. */
function useHelpers(session: WorkspaceId) {
	const agent = useSessionAgent(sessionOf(session), ["subagents"]);
	const all = agent.kind === "ready" ? agent.held.data.subagents.rows : NONE;
	const [open, setOpen] = usePageSlot(HelpersOpen, session);
	const { path, helper } = useContext(Now);
	const current = path.at(-1) === session ? helper : undefined;
	const shown = open ? all : all.filter(({ conversation }) => conversation === current);
	return { all, shown, open, setOpen, current };
}

/** Whether a subagent of any of `sessions` failed. */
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
			lists.flatMap((hold, at) => {
				const row = hold.kind === "ready" ? hold.held.data.list.rows[0] : undefined;
				const thing = row && idOf(AgentKind, row);
				return thing === undefined ? [] : [{ workspace: sessions[at]!, thing }];
			}),
		[lists, sessions],
	);
	return useHeldEach(AgentKind.contract, agents, ["subagents"]).some(
		(hold) => hold.kind === "ready" && hold.held.data.subagents.rows.some(({ run }) => run.kind === "failed"),
	);
}

/** Main's or a coordinator's row: the rail's own with an icon for its role, an arrow, and what its subagents want. */
export function Member({
	role,
	row,
	model,
	BuiltIn,
}: Around<{ readonly row: RailRow; readonly model: RailModel }> & { readonly role: Role }) {
	const { t } = useMessages(messages);
	const { all, shown, open, setOpen, current } = useHelpers(row.workspace);
	const helperShown = shown.some(({ conversation }) => conversation === current);
	const drawn = useMemo(() => memberModel(model, role, helperShown), [model, role, helperShown]);
	const failed = all.some((each) => each.run.kind === "failed" && !shown.includes(each));
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the row's own link is what is pressed, by a pointer or a key.
		// biome-ignore lint/a11y/useKeyWithClickEvents: Enter on the link is a click too.
		<div
			className={`${styles.member} ${role === "main" ? styles.main : ""}`}
			data-vantuh-role={role}
			onClick={({ target }) => {
				if (target instanceof Element && target.closest("a[data-coding-row]") !== null) setOpen(true);
			}}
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
			<HiddenFailed value={failed}>
				<BuiltIn model={drawn} row={row} />
			</HiddenFailed>
		</div>
	);
}

/** Whether a subagent folded away under a session's row failed. That one asks its session's number says already. */
const HiddenFailed = createContext(false);

function memberModel(model: RailModel, role: Role, helperShown: boolean): RailModel {
	return {
		...model,
		// The page shows a subagent, whose own row says so.
		state: { ...model.state, useSelected: (row) => model.state.useSelected(row) && !helperShown },
		look: (row) => {
			const look = model.look(row);
			return {
				...look,
				// With things on, a session's lead folds those.
				lead: look.lead === "disclosure" ? "fold" : "icon",
				icon: { kind: "row", component: ICONS[role] },
				mark: look.mark && marked(look.mark),
			};
		},
	};
}

type MarkView = ComponentType<{ readonly row: RailRow }>;

/** One component per mark: a new one at each look would mount every row's anew. */
const markedMarks = new WeakMap<MarkView, MarkView>();

function marked(Mark: MarkView): MarkView {
	const made = markedMarks.get(Mark);
	if (made !== undefined) return made;
	const Marked: MarkView = ({ row }) => {
		const failed = useContext(HiddenFailed);
		const own = row.kind === "workspace" && row.presence.kind === "present" ? markOf(row.presence) : "idle";
		// Nothing, where the rail's own mark is nothing, leaves the row its time.
		if (!failed || own === "failed") return <Mark row={row} />;
		return (
			<span className={rowEnd.signs}>
				<SessionMark status="failed" />
				<Mark row={row} />
			</span>
		);
	};
	markedMarks.set(Mark, Marked);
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

function RoleIcon({ name, children }: { readonly name: Role | "helper"; readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	return (
		<span aria-label={t(name)} className={styles.role} data-vantuh-icon={name} role="img" title={t(name)}>
			{children}
		</span>
	);
}

/** The subagents that show below a session's row. */
export function Helpers({ of }: { readonly of: RailRow }) {
	const { t } = useMessages(messages);
	const { shown, current } = useHelpers(of.workspace);
	if (shown.length === 0) return <span className={styles.nothing} hidden />;
	return (
		<ul aria-label={t("helpersOf", of.name)} className={styles.helpers}>
			{shown.map((row) => (
				<Helper key={row.conversation} row={row} selected={row.conversation === current} session={of.workspace} />
			))}
		</ul>
	);
}

type HelperProps = { readonly session: WorkspaceId; readonly row: SubagentRow; readonly selected: boolean };

function Helper({ session, row, selected }: HelperProps) {
	const { conversation, name, run, lastActivityAt } = row;
	const host = useHost();
	const links = useLinks();
	const { waiting } = useContext(Now);
	const asks = waiting.filter((each) => each.session === session && each.conversation === conversation).length;
	const status = statusOf(row);
	const piece = ["~side", SubagentPane.part, conversation];
	return (
		<li>
			<a
				aria-current={selected ? "page" : undefined}
				className={`${rowEnd.row} ${styles.helper}`}
				data-vantuh-helper={`${session}:${conversation}`}
				href={links.href({ kind: "workspace", workspace: session }, { kind: "piece", piece })}
				// Before the link opens the tab, which stays where it is once it is there.
				onClick={() => slotOf(host, Areas, session).set((area) => besideChat(area, conversation))}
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

/** Failed, at work (also before its worker first said so), else at rest: Pi Roam knows no unread of a subagent. */
function statusOf({ run, lastActivityAt }: SubagentRow) {
	if (run.kind === "failed") return "failed";
	return run.kind === "busy" || (run.kind === "idle" && lastActivityAt === NO_TIME) ? "working" : "idle";
}

const HELPER_PANE = `side:${SubagentPane.part}/`;

/**
 * `area` with subagent `conversation`'s tab in the chat's group, as wide as the chat. Pi Roam's own place for it is a
 * split, so the subagents it put there come along: the chat's group is only then the whole width.
 */
function besideChat(area: Area, conversation: string): Area {
	const tree = area.tree as unknown as PaneNode;
	const chat = groupOf(tree, TRANSCRIPT)?.paneGroup;
	if (chat === undefined) return area;
	const pane = `${HELPER_PANE}${encodeURIComponent(conversation)}` as PaneId;
	let next = groupOf(tree, pane) === undefined ? withTab(tree, chat, pane) : tree;
	for (const each of panesOf(next))
		if (each.startsWith(HELPER_PANE) && groupOf(next, each)?.paneGroup !== chat)
			next = applyPaneEdit(next, { kind: "move", pane: each, paneGroup: chat, before: null });
	const view = { kind: "part", part: SubagentPane.part, tabs: "each", piece: [conversation] };
	const views = { ...(area.views as Record<string, StoredSlotValue>), [pane]: view };
	return { ...area, tree: next as unknown as StoredSlotValue, views };
}

function withTab(node: PaneNode, group: string, pane: PaneId): PaneNode {
	if (node.kind === "split") return { ...node, children: node.children.map((child) => withTab(child, group, pane)) };
	return node.paneGroup === group ? { ...node, tabs: [...node.tabs, pane] } : node;
}
