// A project's row in the coding rail: its two letters on a tile in its colour in the folder's place, and at its end
// what goes on anywhere below it. The switcher shows both too.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, usePageView } from "@earendil-works/pi-roam/v1/web";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { WaitingNumber } from "../asking.tsx";
import { useColor, useCounts } from "../lists.ts";
import { messages } from "../messages.ts";
import rowEnd from "../row-end.module.css";
import colors from "./colors.module.css";
import { lettersOf } from "./letters.ts";
import styles from "./project-row.module.css";

/** A project's letters on its colour (grey until the projects are read). */
export function Tile({
	workspace,
	name,
	quiet = false,
	large = false,
}: {
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly quiet?: boolean;
	readonly large?: boolean;
}) {
	const color = useColor(workspace);
	return (
		<span
			aria-hidden
			className={`${styles.tile} ${color === undefined ? "" : colors[color]}`}
			data-large={large ? "" : undefined}
			data-quiet={quiet ? "" : undefined}
			data-vantuh-project-color={color}
			data-vantuh-project-tile=""
		>
			{lettersOf(name)}
		</span>
	);
}

/** The row's tile, quieter where the page is in another project. */
export function ProjectTile({ row }: { readonly row: RailRow }) {
	const page = usePageView();
	const here = page.kind === "app" && page.path.some(({ workspace }) => workspace === row.workspace);
	return <Tile name={row.name} quiet={!here} workspace={row.workspace} />;
}

/**
 * The agents at work below the project and what waits for the person there; that something failed or is unread only
 * while the project is folded (the stylesheet's rule): unfolded, its sessions' rows say so themselves. Nothing while all
 * rests.
 * With `own` the projects inside it are left out: their rows are in view.
 */
export function ProjectCounts({
	row,
	own = false,
}: {
	readonly row: Pick<RailRow, "workspace">;
	readonly own?: boolean;
}) {
	const { t } = useMessages(messages);
	const here = useCounts(row.workspace, own);
	if (here === undefined) return null;
	return (
		<span className={`${rowEnd.signs} ${styles.counts}`} data-vantuh-project-counts="">
			{here.working > 0 ? (
				<span className={styles.working} data-vantuh-working="" title={t("working", here.working)}>
					{here.working}
				</span>
			) : null}
			{here.failed > 0 ? (
				<span className={styles.folded} title={t("failed", here.failed)}>
					<SessionMark status="failed" />
				</span>
			) : null}
			{here.waiting > 0 ? <WaitingNumber count={here.waiting} /> : null}
			{here.unread > 0 ? (
				<span className={styles.folded} title={t("unread", here.unread)}>
					<SessionMark status="unread" />
				</span>
			) : null}
		</span>
	);
}
