// The Projects dashboard: a card for every project something goes on in, with a row per session that waits for the person,
// failed, works or answered unread, each a link to it; the other projects quietly below. What stands where is
// `overview.ts`'s, made of the lists the page holds anyway (`lists.ts`).

import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	type AppProps,
	AppsIcon,
	ErrorLine,
	type Target,
	useLinks,
	useMessages,
	usePageSlot,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { reasonOf, SessionMark, type SessionStatus, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type RefObject, useEffect, useId, useMemo, useRef, useState } from "react";
import { WaitingNumber } from "./asking.tsx";
import { ALL, usePicked, useStartOf } from "./current.tsx";
import styles from "./dashboard.module.css";
import { useLists } from "./lists.ts";
import { MainSession } from "./mains.ts";
import { messages } from "./messages.ts";
import { keptLayout, type Layout, type Overview, overviewOf, type Place, restOf, type Session } from "./overview.ts";
import { Tile } from "./project-row.tsx";
import { useHand } from "./still.ts";

/** A card shows this many sessions before it is unfolded. */
const SHOWN = 4;

const INFO = ["info"] as const;

/** A card's height in the grid's rows (`.cards`): its head, each row in it, and the space below it. */
const HEAD = 14;
const ROW = 11;
const GAP = 4;

export function Dashboard({ path, focus }: AppProps) {
	const { t } = useMessages(messages);
	useCodingBelowPi(path[0]?.workspace, focus);
	useEscapeBack();
	const { projects, rows, waiting, error: unread } = useLists();
	const held = useWorkspace(PI_WORKSPACE, INFO);
	const pi = held.kind === "ready" ? held.held.data.info.workspace : undefined;
	const error = unread ?? (held.kind === "failed" ? held.error : undefined);
	const page = useRef<HTMLDivElement>(null);
	const overview = useMemo(
		() =>
			pi === undefined || projects === undefined || rows === undefined
				? undefined
				: overviewOf(pi, projects, rows, waiting),
		[pi, projects, rows, waiting],
	);
	const layout = useLayout(overview, page);
	return (
		<div className={styles.page} ref={page}>
			<div className={styles.content}>
				<header className={styles.top}>
					<h1 className={styles.title}>{t("app")}</h1>
					{error === undefined && overview !== undefined ? <Summary counts={overview.counts} /> : null}
				</header>
				{error !== undefined ? (
					<ErrorLine text={error} />
				) : overview === undefined || layout === undefined ? (
					<p className={styles.note}>{t("loading")}</p>
				) : (
					<Projects layout={layout} overview={overview} />
				)}
			</div>
		</div>
	);
}

/** What stands where; as last drawn while a hand is on the page, so nothing moves away from under it. */
function useLayout(overview: Overview | undefined, page: RefObject<HTMLElement | null>): Layout | undefined {
	const still = useHand(page);
	const drawn = useRef<Layout>(undefined);
	return useMemo(() => {
		drawn.current =
			overview !== undefined && still && drawn.current !== undefined
				? keptLayout(drawn.current, overview)
				: overview?.layout;
		return drawn.current;
	}, [overview, still]);
}

/** One line over everything: how many of each sign the page shows. */
function Summary({ counts }: { readonly counts: Overview["counts"] }) {
	const { t } = useMessages(messages);
	const marks = (["failed", "working", "unread"] as const).filter((status) => counts[status] > 0);
	if (counts.waiting === 0 && marks.length === 0) return <p className={styles.note}>{t("quiet")}</p>;
	return (
		<ul className={styles.summary} data-vantuh-summary="">
			{counts.waiting > 0 ? (
				<li>
					<WaitingNumber count={counts.waiting} words={`${counts.waiting}`} />
					{t("waits", counts.waiting)}
				</li>
			) : null}
			{marks.map((status) => (
				<li key={status}>
					<span aria-hidden className={styles.sign}>
						<SessionMark status={status} />
					</span>
					{t(status, counts[status])}
				</li>
			))}
		</ul>
	);
}

function Projects({ layout: { cards, quiet }, overview }: { readonly layout: Layout; readonly overview: Overview }) {
	const { t } = useMessages(messages);
	const heading = useId();
	if (cards.length + quiet.length === 0) return <p className={styles.note}>{t("noProjects")}</p>;
	return (
		<>
			{cards.length > 0 ? (
				<ul className={styles.cards}>
					{cards.map(({ place, sessions }) => (
						<Card
							key={place}
							place={overview.places.get(place)!}
							sessions={sessions.map((session) => overview.sessions.get(session)!)}
						/>
					))}
				</ul>
			) : null}
			{cards.length > 0 && quiet.length > 0 ? (
				<h2 className={styles.heading} id={heading}>
					{t("quietProjects")}
				</h2>
			) : null}
			{quiet.length > 0 ? (
				<ul aria-labelledby={cards.length > 0 ? heading : undefined} className={styles.quiet}>
					{quiet.map((place) => (
						<li key={place}>
							<PlaceLink place={overview.places.get(place)!} shown={NONE} />
						</li>
					))}
				</ul>
			) : null}
		</>
	);
}

const NONE: readonly WorkspaceId[] = [];

function Card({ place, sessions }: { readonly place: Place; readonly sessions: readonly Session[] }) {
	const { t } = useMessages(messages);
	const [unfolded, setUnfolded] = useState(false);
	const rows = unfolded ? sessions : sessions.slice(0, SHOWN);
	const folds = sessions.length > SHOWN;
	// A question in a folded row shows at the project.
	const said = sessions.filter((session) => rows.includes(session) || session.waiting === 0);
	return (
		<li
			className={styles.card}
			data-vantuh-card={place.id}
			style={{ gridRowEnd: `span ${HEAD + ROW * (rows.length + (folds ? 1 : 0)) + GAP}` }}
		>
			<h2 className={styles.head}>
				<PlaceLink large place={place} shown={said.map(({ id }) => id)} />
			</h2>
			{rows.length > 0 ? (
				<ul>
					{rows.map((session) => (
						<li key={session.id}>
							<SessionLink session={session} />
						</li>
					))}
				</ul>
			) : null}
			{folds ? (
				<button
					aria-expanded={unfolded}
					className={styles.more}
					onClick={() => setUnfolded(!unfolded)}
					type="button"
				>
					{unfolded ? t("less") : t("more", sessions.length - SHOWN)}
				</button>
			) : null}
		</li>
	);
}

/**
 * A project, the sidebar with it: its main session where one is named (`mains.ts`) and right in it, else what a pick in
 * the sidebar's list opens. Its sign says what none of its sessions' rows (`shown`) does.
 */
function PlaceLink({
	place,
	shown,
	large = false,
}: {
	readonly place: Place;
	readonly shown: readonly WorkspaceId[];
	readonly large?: boolean;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const startOf = useStartOf();
	const [, pick] = usePicked();
	const { id, path, at } = place;
	const main = usePageSlot(MainSession, id)[0] as WorkspaceId | null;
	const listed = useLists().sessions;
	const known = place.name !== undefined;
	const name = place.name ?? t("global");
	const visited = known ? id : ALL;
	// One archived or not shown to the person isn't listed.
	const opens = main !== null && listed?.get(main) === id ? main : startOf(id, visited);
	return (
		<a
			className={styles.place}
			data-vantuh-place={id}
			href={links.href({ kind: "workspace", workspace: opens }, IN_CODING)}
			onClick={() => pick(visited)}
		>
			{known ? (
				<Tile large={large} name={name} workspace={id} />
			) : (
				<span className={styles.global}>
					<AppsIcon />
				</span>
			)}
			<span className={styles.name} title={name}>
				{name}
			</span>
			{path === undefined ? null : (
				<span className={styles.path} title={path}>
					<bdi>{path}</bdi>
				</span>
			)}
			<span className={styles.end}>
				<Signs {...restOf(place, shown)} />
				<TimeAgo at={at} className={styles.time} />
			</span>
		</a>
	);
}

function SessionLink({ session }: { readonly session: Session }) {
	const links = useLinks();
	const { id, row } = session;
	return (
		<a
			className={styles.session}
			data-vantuh-session={id}
			href={links.href({ kind: "workspace", workspace: id }, IN_CODING)}
		>
			<span className={styles.mark}>
				<Signs reason={reasonOf(row)} {...session} />
			</span>
			<span className={styles.name} title={row.name}>
				{row.name}
			</span>
			<TimeAgo at={row.touchedAt} className={styles.time} />
		</a>
	);
}

/** The sidebar's signs: the amber number in place of the mark, but beside a failed one's. */
function Signs({
	status,
	waiting,
	reason,
}: {
	readonly status: SessionStatus;
	readonly waiting: number;
	readonly reason?: string | undefined;
}) {
	return (
		<>
			{status === "idle" || (waiting > 0 && status !== "failed") ? null : (
				<SessionMark reason={reason} status={status} />
			)}
			{waiting > 0 ? <WaitingNumber count={waiting} /> : null}
		</>
	);
}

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
 * What the dashboard links to opens in the coding app: a link made in an app stays in that app (the dashboard, which
 * draws no session), so it names Coding.
 */
const IN_CODING = { kind: "app", app: CodingApp } as const;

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
