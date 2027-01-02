// The Projects dashboard: a card for every project something goes on in (`cards.tsx`), the other projects quietly below.
// What stands where is `overview.ts`'s, made of the lists the page holds anyway (`../lists.ts`).

import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	ErrorLine,
	type Target,
	useLinks,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { type RefObject, useEffect, useId, useMemo, useRef } from "react";
import { WaitingNumber } from "../asking.tsx";
import { useEscape } from "../escape.ts";
import { useLists } from "../lists.ts";
import { messages } from "../messages.ts";
import { Card, IN_CODING, PlaceLink } from "./cards.tsx";
import styles from "./dashboard.module.css";
import { keptLayout, type Layout, type Overview, overviewOf } from "./overview.ts";
import { useHand } from "./still.ts";

const INFO = ["info"] as const;

export function Dashboard({ path, focus }: AppProps) {
	const { t } = useMessages(messages);
	useCodingBelowPi(path[0]?.workspace, focus);
	useEscape(goBack);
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
							<PlaceLink place={overview.places.get(place)!} />
						</li>
					))}
				</ul>
			) : null}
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
 * Goes back to the page the person came from (Back), as long as that page is Pi's: the Navigation API's `canGoBack`
 * (same-origin entries only) where the browser has it, else any history entry.
 */
function goBack(): boolean {
	const navigation = (window as { navigation?: { readonly canGoBack: boolean } }).navigation;
	if (navigation === undefined ? window.history.length <= 1 : !navigation.canGoBack) return false;
	window.history.back();
	return true;
}
