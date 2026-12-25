// The Projects dashboard: a card for All and one per area (a project right below Pi, Obsidian last), in its colour,
// saying how many projects and sessions it holds anywhere below it, which of those sessions work, failed, wait for the
// person (their Inbox) or answered unread, and how many terminals run in them. The projects and sessions are two
// Selections read whole from Pi (each row names its parent, so every row finds its area); the Inbox's waiting requests
// and the machines' running terminals are held once for every card.

import {
	type EpochMs,
	PI_WORKSPACE,
	RequestInbox,
	type SelectionRow,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	type AppProps,
	AppsIcon,
	ErrorLine,
	FolderIcon,
	type PagedHold,
	type Target,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	usePageSlot,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { markOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComponentType, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { ALL, iconOf, LAST, LastSession } from "./areas.tsx";
import { AllProjects, AllSessions, type Color, ColorMark, colorOf } from "./colors.ts";
import styles from "./dashboard.module.css";
import { messages } from "./messages.ts";
import { MachineTerminals } from "./terminals-mirror.ts";

/** The dashboard's lists belong to the app, not a history entry. */
const SCREEN = { screen: "vantuh.projects.dashboard" } as const;

/** Where something stands for the cards: the workspaces (sessions or places) it names, each counted once. */
type Pointers = readonly (readonly WorkspaceId[])[];

/** One card: All (`area` undefined) or an area, and what is anywhere below it. */
type Card = {
	readonly key: string;
	readonly name: string;
	readonly icon: ComponentType;
	readonly color: Color | undefined;
	/** The workspace the card opens when the person was on no session there: the area, or Pi for All (once known). */
	readonly home: WorkspaceId | undefined;
	readonly projects: number;
	readonly sessions: number;
	readonly working: number;
	readonly failed: number;
	readonly unread: number;
	readonly waiting: number;
	readonly terminals: number;
	readonly touchedAt: EpochMs | undefined;
	readonly latest: WorkspaceId | undefined;
};

export function Dashboard({ path, focus }: AppProps) {
	const { t } = useMessages(messages);
	useCodingBelowPi(path[0]?.workspace, focus);
	const level = useWorkspace(PI_WORKSPACE, CHILDREN);
	const projects = useWhole(useSelection(AllProjects, { workspace: PI_WORKSPACE, ...SCREEN }));
	const sessions = useWhole(useSelection(AllSessions, { workspace: PI_WORKSPACE, ...SCREEN }));
	const waiting = useWaiting();
	const { pointers: terminals, readers } = useRunningTerminals();
	useEscapeBack();
	const areas = useMemo(
		() =>
			level.kind === "ready"
				? level.held.data.children.rows
						.filter((child) => child.kind === Project.name && child.presence.kind === "present")
						// The level's order (by name), but Obsidian last, as the rail's switch.
						.sort((a, b) => Number(LAST.test(a.name)) - Number(LAST.test(b.name)))
				: [],
		[level],
	);
	const cards = useMemo(() => {
		if (projects.kind !== "ready" || sessions.kind !== "ready") return undefined;
		const parentOf = new Map<WorkspaceId, WorkspaceId>();
		for (const row of [...projects.rows, ...sessions.rows]) parentOf.set(row.row as WorkspaceId, row.parent);
		const ids = new Set(areas.map((area) => area.workspace));
		// The area a workspace is in (itself, or the nearest of its places), or none (Pi, Global's sessions).
		const areaOf = (workspace: WorkspaceId): WorkspaceId | undefined => {
			let at: WorkspaceId | undefined = workspace;
			for (let hops = 0; at !== undefined && hops < 64; hops += 1) {
				if (ids.has(at)) return at;
				at = parentOf.get(at);
			}
			return undefined;
		};
		const inArea = (area: WorkspaceId | undefined) => (workspace: WorkspaceId) =>
			area === undefined || areaOf(workspace) === area;
		const colorRow = new Map(projects.rows.map((row) => [row.row as WorkspaceId, row]));
		// Pi's id: the app opens as a global one (no path) from Home's tile, so an area's parent tells it.
		const pi = path[0]?.workspace ?? (areas[0] === undefined ? undefined : colorRow.get(areas[0].workspace)?.parent);
		const tally = (area: WorkspaceId | undefined) => {
			const here = inArea(area);
			const counts = { working: 0, failed: 0, unread: 0 };
			let sessionCount = 0;
			let latest: SelectionRow | undefined;
			for (const session of sessions.rows) {
				if (!here(session.row as WorkspaceId)) continue;
				sessionCount += 1;
				const status = markOf(session);
				if (status !== "idle") counts[status] += 1;
				// The rows come newest first.
				latest ??= session;
			}
			const inside = (pointers: Pointers) => pointers.filter((names) => names.some(here)).length;
			return {
				projects: projects.rows.filter((row) => row.row !== area && here(row.row as WorkspaceId)).length,
				sessions: sessionCount,
				...counts,
				waiting: inside(waiting),
				terminals: inside(terminals),
				touchedAt: latest?.touchedAt,
				latest: latest?.row as WorkspaceId | undefined,
			};
		};
		const all: Card = { key: ALL, name: t("all"), icon: AppsIcon, color: undefined, home: pi, ...tally(undefined) };
		return [
			all,
			...areas.map(
				(area): Card => ({
					key: area.workspace,
					name: area.name,
					icon: iconOf(area.name),
					color: colorOf(colorRow.get(area.workspace)?.marks[ColorMark.name]),
					home: area.workspace,
					...tally(area.workspace),
				}),
			),
		];
	}, [path, areas, projects, sessions, waiting, terminals, t]);
	const failed = [level, projects, sessions].find((hold) => hold.kind === "failed");
	return (
		<div className={styles.page}>
			{readers}
			<div className={styles.content}>
				<h1 className={styles.title}>{t("title")}</h1>
				{failed?.kind === "failed" ? (
					<ErrorLine text={failed.error} />
				) : cards === undefined ? (
					<p className={styles.note}>{t("loading")}</p>
				) : (
					<div className={styles.grid}>
						{cards.map((card) => (
							<AreaCard card={card} key={card.key} />
						))}
					</div>
				)}
			</div>
		</div>
	);
}

/**
 * Reads every page of `list` (each next one once the last is in): the cards count what is anywhere below an area, so a
 * page short of the whole would undercount. Answers `list` itself, ready only once whole.
 */
function useWhole<R>(list: PagedHold<R>): PagedHold<R> {
	const { run, pending } = useAction();
	const ready = list.kind === "ready" ? list : undefined;
	useEffect(() => {
		// One page at a time: the next once the last is in (`more` answers when its rows are).
		if (ready?.moreAfter && !pending) void run((ctx) => ready.more(ctx));
	}, [ready, pending, run]);
	return ready?.moreAfter ? LOADING : list;
}

const LOADING = { kind: "loading" } as const;

/**
 * A card: a link to the session the person was last on there (as the rail's switch keeps it), else its newest
 * session, else the area itself (Pi for All), in Coding; its colour, what is below it, their statuses, its terminals.
 */
function AreaCard({ card }: { readonly card: Card }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const [last] = usePageSlot(LastSession, card.key);
	const Icon = card.icon;
	const open = (last as WorkspaceId | null) ?? card.latest ?? card.home;
	const href = open === undefined ? undefined : links.href({ kind: "workspace", workspace: open }, IN_CODING);
	return (
		<a
			className={`${styles.card} ${card.color === undefined ? "" : styles[card.color]}`}
			data-vantuh-area-card={card.key}
			href={href}
		>
			<div className={styles.head}>
				<span className={styles.icon}>
					<Icon />
				</span>
				<span className={styles.name}>{card.name}</span>
				<span className={styles.folders} title={t("folders", card.projects)}>
					<FolderIcon />
					{card.projects}
				</span>
				{card.touchedAt === undefined ? null : <TimeAgo at={card.touchedAt} className={styles.time} />}
			</div>
			<p className={styles.counts}>
				{t("sessions", card.sessions)} · {t("terminals", card.terminals)}
			</p>
			<ul className={styles.statuses}>
				{card.working > 0 ? (
					<li>
						<SessionMark status="working" />
						{t("working", card.working)}
					</li>
				) : null}
				{card.waiting > 0 ? (
					<li className={styles.waiting}>
						<span aria-hidden className={styles.dot} />
						{t("waiting", card.waiting)}
					</li>
				) : null}
				{card.failed > 0 ? (
					<li>
						<SessionMark status="failed" />
						{t("failed", card.failed)}
					</li>
				) : null}
				{card.unread > 0 ? (
					<li>
						<SessionMark status="unread" />
						{t("unread", card.unread)}
					</li>
				) : null}
				{card.working + card.waiting + card.failed + card.unread === 0 ? (
					<li className={styles.quiet}>{t("quiet")}</li>
				) : null}
			</ul>
		</a>
	);
}

const CHILDREN = ["children"] as const;

/**
 * Where Pi opens with the dashboard, everything below it that opens with nothing of its own (a session in Global, a
 * thing) would show the dashboard too: anything but Pi itself is handed to the coding app in place.
 */
function useCodingBelowPi(pi: WorkspaceId | undefined, focus: Target | null): void {
	const links = useLinks();
	const elsewhere = focus !== null && !(focus.kind === "workspace" && focus.workspace === pi);
	useEffect(() => {
		if (elsewhere && focus !== null) links.replace(focus, IN_CODING);
	}, [elsewhere, focus, links]);
}

/**
 * A card opens in the coding app: a link made in an app stays in that app (the dashboard, which draws no session), so
 * it names Coding.
 */
const IN_CODING = { kind: "app", app: CodingApp } as const;

const REVISION = ["revision"] as const;

/** At most this many waiting requests are read: past it, the cards undercount. */
const WAITING_LIMIT = 100;

/** The Inbox's requests waiting for the person, each as the workspaces it names (its place, its session). */
function useWaiting(): Pointers {
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [read, setRead] = useState<Pointers>(NONE);
	// biome-ignore lint/correctness/useExhaustiveDependencies: each revision of the Inbox is a reason to read it again
	useEffect(() => {
		if (held === undefined) return;
		let active = true;
		// Read again at each revision of the Inbox (a request raised, answered, declined).
		void overlap((ctx) => held.plain.actionablePage({ limit: WAITING_LIMIT }, ctx)).then((reply) => {
			if (!active || reply.kind !== "done") return;
			setRead(
				reply.value.rows.map((request) =>
					request.conversation === undefined
						? [request.workspace]
						: [request.workspace, request.conversation.session as SessionId as WorkspaceId],
				),
			);
		});
		return () => {
			active = false;
		};
	}, [held, revision, overlap]);
	return read;
}

const NONE: Pointers = [];

/** The running terminals on every machine the person may use, each as the session it belongs to, and their readers. */
function useRunningTerminals(): { readonly pointers: Pointers; readonly readers: ReactNode } {
	const machines = useMachines(PI_WORKSPACE);
	const used = useMemo(
		() =>
			machines.kind === "ready"
				? machines.rows.filter((machine) => machine.access === "use").map((machine) => machine.machine)
				: [],
		[machines],
	);
	const [byMachine, setByMachine] = useState<Readonly<Record<string, Pointers>>>({});
	const pointers = useMemo(() => used.flatMap((machine) => byMachine[machine] ?? NONE), [used, byMachine]);
	const onRead = useCallback(
		(machine: MachineId, read: Pointers) => setByMachine((before) => ({ ...before, [machine]: read })),
		[],
	);
	const readers = used.map((machine) => <MachineReader key={machine} machine={machine} onRead={onRead} />);
	return { pointers, readers };
}

const TERMINALS = ["terminals"] as const;

/** Holds one machine's kept terminals and tells the running ones (by their session); draws nothing. */
function MachineReader({
	machine,
	onRead,
}: {
	readonly machine: MachineId;
	readonly onRead: (machine: MachineId, read: Pointers) => void;
}) {
	const hold = useHeld(MachineTerminals, { workspace: PI_WORKSPACE, machine }, TERMINALS);
	const rows = hold.kind === "ready" ? hold.held.data.terminals.rows : undefined;
	useEffect(() => {
		const running: Pointers = (rows ?? []).flatMap((row) =>
			row.exitCode === null && row.owner.kind === "session" ? [[row.owner.session as SessionId as WorkspaceId]] : [],
		);
		onRead(machine, running);
	}, [rows, machine, onRead]);
	return null;
}

/** Something open above the dashboard that Escape belongs to. */
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Whether `target` takes typed keys. */
function typing(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || target.closest("input, textarea, select, [data-terminal-input]") !== null)
	);
}

/**
 * Escape goes back to the page the person came from (Back), as long as that page is Pi's: the Navigation API's
 * `canGoBack` (same-origin entries only) where the browser has it, else any history entry. The listener sits on the
 * window, bubbling, so a key already taken (a menu, a popup, a sheet), typed into a field, or pressed while a dialog or
 * menu is open is left alone.
 */
function useEscapeBack(): void {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (typing(event.target) || document.querySelector(OVERLAY) !== null) return;
			const navigation = (window as { navigation?: { readonly canGoBack: boolean } }).navigation;
			if (navigation === undefined ? window.history.length <= 1 : !navigation.canGoBack) return;
			event.preventDefault();
			window.history.back();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);
}
