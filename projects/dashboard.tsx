// The Projects dashboard: a card per project the person reaches, in its colour, saying how many sessions it has, which
// of them work, failed, wait for the person (their Inbox) or answered unread, and how many terminals run in them. Each
// card holds its project's level (its sessions, live); the Inbox's waiting requests and the machines' running terminals
// are held once for every card.

import {
	PI_WORKSPACE,
	RequestInbox,
	type SelectionRow,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type AppProps,
	ErrorLine,
	FolderIcon,
	type Target,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { markOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { AllProjects, ColorMark, colorOf } from "./colors.ts";
import styles from "./dashboard.module.css";
import { messages } from "./messages.ts";
import { MachineTerminals } from "./terminals-mirror.ts";

/** The dashboard's lists belong to the app, not a history entry. */
const SCREEN = { screen: "vantuh.projects.dashboard" } as const;

/** Where something stands for the cards: the workspaces (sessions or places) it names, each counted once. */
type Pointers = readonly (readonly WorkspaceId[])[];

export function Dashboard({ path, focus }: AppProps) {
	const { t } = useMessages(messages);
	useCodingBelowPi(path[0]?.workspace, focus);
	const list = useSelection(AllProjects, { workspace: PI_WORKSPACE, ...SCREEN });
	const waiting = useWaiting();
	const { pointers: terminals, readers } = useRunningTerminals();
	const action = useAction();
	useEscapeBack();
	return (
		<div className={styles.page}>
			{readers}
			<div className={styles.content}>
				<h1 className={styles.title}>{t("title")}</h1>
				{list.kind === "failed" ? (
					<ErrorLine text={list.error} />
				) : list.kind !== "ready" ? (
					<p className={styles.note}>{t("loading")}</p>
				) : list.rows.length === 0 ? (
					<p className={styles.note}>{t("empty")}</p>
				) : (
					<>
						<div className={styles.grid}>
							{list.rows.map((row) => (
								<ProjectCard key={row.row} row={row} terminals={terminals} waiting={waiting} />
							))}
						</div>
						{list.moreAfter ? (
							<button
								className={styles.more}
								onClick={() => void action.run((ctx) => list.more(ctx))}
								type="button"
							>
								{t("more")}
							</button>
						) : null}
					</>
				)}
			</div>
		</div>
	);
}

/** A project's card: a link to its last active session (the project itself while it has none), its colour, its sessions' counts and statuses, its terminals. */
function ProjectCard({
	row,
	waiting,
	terminals,
}: {
	readonly row: SelectionRow;
	readonly waiting: Pointers;
	readonly terminals: Pointers;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const project = row.row as WorkspaceId;
	const color = colorOf(row.marks[ColorMark.name]);
	const hold = useWorkspace(project, CHILDREN);
	const stats = useMemo(() => {
		if (hold.kind !== "ready") return undefined;
		const sessions = hold.held.data.children.rows.filter(
			(child) => child.kind === SessionWorkspace.name && child.presence.kind === "present",
		);
		const ids = new Set<WorkspaceId>([project, ...sessions.map((session) => session.workspace)]);
		const counts = { working: 0, failed: 0, unread: 0 };
		let touchedAt = row.touchedAt;
		let latest: { readonly session: WorkspaceId; readonly at: number } | undefined;
		for (const session of sessions) {
			if (session.presence.kind !== "present") continue;
			const status = markOf(session.presence);
			if (status !== "idle") counts[status] += 1;
			touchedAt = Math.max(touchedAt, session.presence.touchedAt) as typeof touchedAt;
			if (latest === undefined || session.presence.touchedAt > latest.at)
				latest = { session: session.workspace, at: session.presence.touchedAt };
		}
		const inside = (pointers: Pointers) => pointers.filter((names) => names.some((name) => ids.has(name))).length;
		return {
			sessions: sessions.length,
			...counts,
			waiting: inside(waiting),
			terminals: inside(terminals),
			touchedAt,
			latest: latest?.session,
		};
	}, [hold, project, row.touchedAt, waiting, terminals]);
	return (
		<a
			className={`${styles.card} ${color === undefined ? "" : styles[color]}`}
			data-vantuh-project={project}
			href={links.href({ kind: "workspace", workspace: stats?.latest ?? project }, IN_CODING)}
		>
			<div className={styles.head}>
				<span className={styles.icon}>
					<FolderIcon />
				</span>
				<span className={styles.name}>{row.name}</span>
				{stats === undefined ? null : <TimeAgo at={stats.touchedAt} className={styles.time} />}
			</div>
			{hold.kind === "failed" || hold.kind === "unavailable" ? (
				<p className={styles.note}>{t("unavailable")}</p>
			) : stats === undefined ? (
				<p className={styles.note}>{t("loading")}</p>
			) : (
				<>
					<p className={styles.counts}>
						{t("sessions", stats.sessions)} · {t("terminals", stats.terminals)}
					</p>
					<ul className={styles.statuses}>
						{stats.working > 0 ? (
							<li>
								<SessionMark status="working" />
								{t("working", stats.working)}
							</li>
						) : null}
						{stats.waiting > 0 ? (
							<li className={styles.waiting}>
								<span aria-hidden className={styles.dot} />
								{t("waiting", stats.waiting)}
							</li>
						) : null}
						{stats.failed > 0 ? (
							<li>
								<SessionMark status="failed" />
								{t("failed", stats.failed)}
							</li>
						) : null}
						{stats.unread > 0 ? (
							<li>
								<SessionMark status="unread" />
								{t("unread", stats.unread)}
							</li>
						) : null}
						{stats.working + stats.waiting + stats.failed + stats.unread === 0 ? (
							<li className={styles.quiet}>{t("quiet")}</li>
						) : null}
					</ul>
				</>
			)}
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
