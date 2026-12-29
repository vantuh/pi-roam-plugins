// The areas switch at the top of the coding rail: an area is a project right below Pi, a press keeps the rail to it
// (`area-model.ts`) and opens the session the person was last on there. All shows the whole tree and leaves the page
// where it is.

import { SegmentedControl } from "@earendil-works/elanor-react";
import { nullable, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AppsIcon,
	FolderIcon,
	HomeIcon,
	NeurologyIcon,
	useLinks,
	useMessages,
	usePageSlot,
	usePageView,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentType, useEffect } from "react";
import { ALL, areasOf, useAreaModel, usePageArea, usePickedArea, webPlugin } from "./area-model.ts";
import styles from "./areas.module.css";
import { messages } from "./messages.ts";
import type { Around } from "./wrap.tsx";

const IN_CODING = { kind: "app", app: CodingApp } as const;

/**
 * The session the person was last on in each area (its part: the switch's value), per person on this device: a press
 * opens it, the area's start composer while there is none.
 */
const LastSession = webPlugin.pageSlot<string | null>("last-session", {
	initial: null,
	stored: { version: 1, schema: nullable(str({ max: 64 })) },
});

/** A hold for its state alone: whether the person may still open it. */
const NO_READ = [] as const;

/**
 * The session the person was last on in area `key` (the switch's value), while it can be opened: this device keeps the
 * memory, so the session may since have been archived or deleted elsewhere, and its address says "Not available" then.
 */
export function useLastSession(key: string): WorkspaceId | undefined {
	const [last] = usePageSlot(LastSession, key);
	const session = (last ?? undefined) as WorkspaceId | undefined;
	return useWorkspace(session, NO_READ).kind === "ready" ? session : undefined;
}

/** The coding app's rail, kept to the picked area. */
export function AreaRail({ model, BuiltIn }: Around<{ readonly model: RailModel }>) {
	return <BuiltIn model={useAreaModel(model)} />;
}

/** The rail's header section: All and the areas, the one the rail keeps to pressed; nothing while Pi has no area. */
export function AreaSwitch({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const [, pick] = usePickedArea();
	const pi = model.rootPath[0];
	const level = model.source.useLevel(pi, pi === undefined ? [] : [pi]);
	const value = root === pi ? ALL : root;
	useFollowPage();
	if (level.kind !== "ready") return null;
	const areas = areasOf(level.value.children ?? []);
	if (areas.length === 0) return null;
	return (
		<SegmentedControl.Root
			aria-label={t("areas")}
			className={styles.areas}
			data-vantuh-areas=""
			density="compact"
			value={[value]}
		>
			<SwitchItem icon={AppsIcon} name={t("all")} onPress={() => pick(ALL)} value={ALL} />
			{areas.map(({ workspace, name }) => (
				<AreaItem
					key={workspace}
					name={name}
					onPress={(last) => {
						if (value === workspace) return;
						pick(workspace);
						links.open({ kind: "workspace", workspace: last ?? workspace }, IN_CODING);
					}}
					workspace={workspace}
				/>
			))}
		</SegmentedControl.Root>
	);
}

/**
 * Keeps the session the page shows as its area's last, and the picked area the one the page is in: a link from
 * elsewhere (the Inbox, a notification) may lead into another. All stays All.
 */
function useFollowPage(): void {
	const page = usePageView();
	const area = usePageArea();
	const [picked, pick] = usePickedArea();
	const [, remember] = usePageSlot(LastSession, area ?? ALL);
	const session =
		page.kind === "app" && page.target?.kind === "workspace" && page.path.at(-1)?.kind === SessionWorkspace.name
			? page.target.workspace
			: undefined;
	useEffect(() => {
		if (session !== undefined) remember(session);
	}, [session, remember]);
	useEffect(() => {
		if (area !== undefined && picked !== ALL) pick(area);
	}, [area, picked, pick]);
}

/** One area's item: its press gets the session last seen there. */
function AreaItem({
	workspace,
	name,
	onPress,
}: {
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly onPress: (last: WorkspaceId | undefined) => void;
}) {
	const last = useLastSession(workspace);
	return <SwitchItem icon={iconOf(name)} name={name} onPress={() => onPress(last)} value={workspace} />;
}

function SwitchItem({
	value,
	name,
	icon: Icon,
	onPress,
}: {
	readonly value: string;
	readonly name: string;
	readonly icon: ComponentType;
	readonly onPress: () => void;
}) {
	return (
		<SegmentedControl.Item
			aria-label={name}
			className={styles.area}
			data-vantuh-area={value}
			onClick={onPress}
			title={name}
			value={value}
		>
			<Icon />
			<span className={styles.label}>{name}</span>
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
