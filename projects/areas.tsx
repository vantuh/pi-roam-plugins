// The areas switch at the top of the coding rail: one press opens a top-level place as the rail's root. An area is a
// project right below Pi whose own Opens with is the coding app: the coding app roots its rail at the highest place of
// the run of places opening with it, so with Pi opening with another app, each area is a root of its own and the rail
// shows only what is below it. All opens Pi itself in the coding app (the whole tree). Nothing here filters rows: the
// rail's root does.

import { SegmentedControl } from "@earendil-works/elanor-react";
import { type ChildRow, nullable, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AppsIcon,
	FolderIcon,
	HomeIcon,
	NeurologyIcon,
	plugin,
	slotOf,
	useHost,
	useLinks,
	useMessages,
	usePageSlot,
	usePageView,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentType, useEffect, useState } from "react";
import styles from "./areas.module.css";
import { messages } from "./messages.ts";

const IN_CODING = { kind: "app", app: CodingApp } as const;

/** The area that goes last in the switch, whatever its name sorts as. */
export const LAST = /obsidian/i;

/**
 * The session the person was last on in each area (its part: the switch's value), per person on this device: a press
 * opens it, the area's start composer while there is none.
 */
export const LastSession = plugin("vantuh.projects").pageSlot<string | null>("last-session", {
	initial: null,
	stored: { version: 1, schema: nullable(str({ max: 64 })) },
});

/** The switch's value for the whole tree. */
export const ALL = "all";

/**
 * The switch's value as last drawn, kept across the rail's remount: the coding app draws a new rail for a new root, so
 * a switch that mounts with another value than this one animates from it (the old item shrinking, the new one growing).
 * `undefined` on a fresh page: nothing animates.
 */
let shown: string | undefined;

/** The rail's header section: All and the areas, the rail's root pressed; nothing while Pi has no area. */
export function AreaSwitch({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const pi = model.rootPath[0];
	const level = model.source.useLevel(pi, pi === undefined ? [] : [pi]);
	const value = root === pi ? ALL : root;
	useRememberSession(root, value);
	const [from] = useState(() => (shown === value ? undefined : shown));
	useEffect(() => {
		shown = value;
	}, [value]);
	if (pi === undefined || level.kind !== "ready") return null;
	const places = (level.value.children ?? [])
		.filter((child) => child.kind === Project.name && child.presence.kind === "present")
		// The level's order (by name), but Obsidian last.
		.sort((a, b) => Number(LAST.test(a.name)) - Number(LAST.test(b.name)));
	if (places.length === 0) return null;
	return (
		<SegmentedControl.Root
			aria-label={t("areas")}
			className={styles.areas}
			data-entering={from === undefined ? undefined : ""}
			data-vantuh-areas=""
			density="compact"
			onValueChange={(picked) => {
				const next = picked[0];
				// A press on the pressed item unpresses it: the root stays.
				if (next === undefined || next === value) return;
				const last = slotOf(host, LastSession, next).read() as WorkspaceId | null;
				const area = next === ALL ? pi : (next as WorkspaceId);
				links.open({ kind: "workspace", workspace: last ?? area }, IN_CODING);
			}}
			value={[value]}
		>
			<SegmentedControl.Item
				aria-label={t("all")}
				className={styles.area}
				data-leaving={from === ALL ? "" : undefined}
				title={t("all")}
				value={ALL}
			>
				<AppsIcon />
				<span className={styles.label}>{t("all")}</span>
			</SegmentedControl.Item>
			{places.map((place) => (
				<AreaItem key={place.workspace} leaving={from === place.workspace} model={model} place={place} />
			))}
		</SegmentedControl.Root>
	);
}

/**
 * Keeps the session the page shows as the area's last (`value`'s part of `LastSession`), while it is below the rail's
 * root: the old rail stays drawn while the next address loads, and must not take the next area's session.
 */
function useRememberSession(root: WorkspaceId, value: string): void {
	const page = usePageView();
	const [, remember] = usePageSlot(LastSession, value);
	const session =
		page.kind === "app" &&
		page.target?.kind === "workspace" &&
		page.path.at(-1)?.kind === SessionWorkspace.name &&
		page.path.some((row) => row.workspace === root)
			? page.target.workspace
			: undefined;
	useEffect(() => {
		if (session !== undefined) remember(session);
	}, [session, remember]);
}

/** One area's item, while its own Opens with is the coding app (a project that opens with nothing is no area). */
function AreaItem({
	place,
	model,
	leaving,
}: {
	readonly place: ChildRow;
	readonly model: RailModel;
	readonly leaving: boolean;
}) {
	const facts = model.source.useFacts(place.workspace);
	if (facts.kind !== "ready") return null;
	const opens = facts.value.opensWith;
	if (opens?.kind !== "app" || opens.app !== CodingApp) return null;
	const Icon = iconOf(place.name);
	return (
		<SegmentedControl.Item
			aria-label={place.name}
			className={styles.area}
			data-leaving={leaving ? "" : undefined}
			data-vantuh-area={place.workspace}
			title={place.name}
			value={place.workspace}
		>
			<Icon />
			<span className={styles.label}>{place.name}</span>
		</SegmentedControl.Item>
	);
}

/** An area's icon, by its name: work a briefcase, personal a home, Obsidian or research a brain, else a folder. */
export function iconOf(name: string): ComponentType {
	if (/work|робот|job/i.test(name)) return WorkIcon;
	if (/personal|персон|home|дім/i.test(name)) return HomeIcon;
	if (/obsidian|research|дослід|знан|notes/i.test(name)) return NeurologyIcon;
	return FolderIcon;
}

/*! @license Apache-2.0
 * Google Material Symbols' "work", as Elanor's icons draw it. Apache-2.0.
 */
function WorkIcon() {
	return (
		<svg
			aria-hidden="true"
			fill="currentColor"
			focusable="false"
			height={20}
			viewBox="0 -960 960 960"
			width={20}
			xmlns="http://www.w3.org/2000/svg"
		>
			<path d="M168-144q-29.7 0-50.85-21.15Q96-186.3 96-216v-432q0-29.7 21.15-50.85Q138.3-720 168-720h168v-72.21Q336-822 357.18-843q21.17-21 50.91-21h144.17Q582-864 603-842.85q21 21.15 21 50.85v72h168q29.7 0 50.85 21.15Q864-677.7 864-648v432q0 29.7-21.15 50.85Q821.7-144 792-144H168Zm0-72h624v-432H168v432Zm240-504h144v-72H408v72ZM168-216v-432 432Z" />
		</svg>
	);
}
