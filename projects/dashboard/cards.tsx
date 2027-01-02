// A project on the dashboard: its card, with a row per session that waits for the person, failed, works or answered
// unread, each a link to it; or, where nothing goes on, its link alone.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { AppsIcon, useLinks, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { reasonOf, SessionMark, type SessionStatus, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { WaitingNumber } from "../asking.tsx";
import { useLists } from "../lists.ts";
import { MainSession } from "../mains.ts";
import { messages } from "../messages.ts";
import { Tile } from "../row/project-row.tsx";
import { ALL, usePicked, useStartOf } from "../switcher/current.ts";
import styles from "./dashboard.module.css";
import { type Place, restOf, type Session } from "./overview.ts";

/** A card shows this many sessions before it is unfolded. */
const SHOWN = 4;

/** A card's height in the grid's rows (`.cards`): its head, each row in it, and the space below it. */
const HEAD = 14;
const ROW = 11;
const GAP = 4;

/**
 * What the dashboard links to opens in the coding app: a link made in an app stays in that app (the dashboard, which
 * draws no session), so it names Coding.
 */
export const IN_CODING = { kind: "app", app: CodingApp } as const;

export function Card({ place, sessions }: { readonly place: Place; readonly sessions: readonly Session[] }) {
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
export function PlaceLink({
	place,
	shown = [],
	large = false,
}: {
	readonly place: Place;
	readonly shown?: readonly WorkspaceId[];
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
