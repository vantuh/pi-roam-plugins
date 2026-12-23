// The tags on the page: "Tags…" in a session row's menu (the coding rail's), opening the tags sheet (a modal route over
// the page, the session and the tags it carries in its address), and the rail's Tags section: one group per tag that
// carries sessions, its sessions drawn through `RailRowView` as Pinned draws its own.

import { SideNavigation } from "@earendil-works/elanor-react";
import {
	type Context,
	defineFacet,
	MyMarks,
	type SessionId,
	Translations,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	InputRow,
	type RouteShape,
	RowList,
	RowNote,
	SheetFrame,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import {
	CodingRailActions,
	CodingRailSections,
	type RailRow,
	RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { type ModalRouteProps, modalRouteView, openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { memo, useId, useMemo, useState } from "react";
import { LabelIcon } from "./label-icon.tsx";
import { messages } from "./messages.ts";
import { tagsPlugin } from "./plugin.ts";
import styles from "./tags.module.css";
import { COLORS, type Color, TagMarks, TagNames, TagSessions } from "./tags.ts";

/** The tags sheet over the page: `?modal=vantuh.tags.pick/<session>/<colour>…`. */
const TagsModalRoute = tagsPlugin.modalRoute("pick");

/** What the sheet's address holds: the session, and the tags it carried when the menu opened it. */
type Picked = { readonly session: SessionId; readonly carried: readonly Color[] };

const pickedRoute: RouteShape<Picked> = {
	parse: (segments) => {
		const [session, ...colors] = segments;
		// Read back from the address (a trust boundary): a session id and known colours only.
		if (session === undefined || session === "") return undefined;
		const carried = colors.filter((each): each is Color => (COLORS as readonly string[]).includes(each));
		return { value: { session: session as SessionId, carried }, inner: [] };
	},
	format: (value) => [value.session, ...value.carried],
};

export default defineFacet((_host, self) => {
	self.contribute(CodingRailActions, [
		{
			id: tagsPlugin.id("menu"),
			title: messages.message("menuItem"),
			icon: LabelIcon,
			order: 75,
			appliesTo: isSessionRow,
			run: async (row: RailRow, _ctx: Context) => {
				if (!isSessionRow(row) || row.kind !== "workspace") return;
				const marks = row.presence.kind === "present" ? row.presence.marks : {};
				const carried = COLORS.filter((color) => marks[TagMarks[color].name] === true);
				openModalRoute(TagsModalRoute, pickedRoute.format({ session: row.workspace as SessionId, carried }));
			},
		},
	]);
	self.contribute(CodingRailSections, [
		{ slot: "body", part: tagsPlugin.id("section"), order: 20, component: TagsSection },
	]);
	modalRouteView(self, { id: TagsModalRoute, component: TagsSheet, route: pickedRoute });
	self.contribute(Translations, messages.translations);
});

/** A present session's row: what carries tags. */
function isSessionRow(row: RailRow): boolean {
	return row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name && row.presence.kind === "present";
}

/** A tag's name: the person's, else its colour's. */
function useTagName(): (color: Color) => string {
	const [names] = usePreference(TagNames);
	const { t } = useMessages(messages);
	return (color) => names[color] ?? t(color);
}

/** A tag's dot and name. */
function TagLabel({ color, name }: { readonly color: Color; readonly name: string }) {
	return (
		<span className={styles.label}>
			<span aria-hidden className={`${styles.dot} ${styles[color]}`} />
			{name}
		</span>
	);
}

const NO_READ = [] as const;

/** The tags sheet: a switch per tag on the session, then the tags' names. */
function TagsSheet({ route, close }: ModalRouteProps<Picked>) {
	const { t } = useMessages(messages);
	const nameOf = useTagName();
	const [names, setNames] = usePreference(TagNames);
	const picked = route.value;
	const [carried, setCarried] = useState<ReadonlySet<Color>>(() => new Set(picked.carried));
	const [drafts, setDrafts] = useState<Partial<Record<Color, string>>>({});
	const marks = useHeld(MyMarks, {}, NO_READ);
	const action = useAction();
	const toggle = (color: Color, on: boolean) => {
		if (marks.kind !== "ready") return;
		const set = marks.held.plain.set;
		setCarried((before) => {
			const next = new Set(before);
			if (on) next.add(color);
			else next.delete(color);
			return next;
		});
		void action
			.overlap((ctx) =>
				set({ workspace: picked.session, row: picked.session, mark: TagMarks[color].name, value: on }, ctx),
			)
			.then((result) => {
				// A refused write puts the switch back.
				if (result.kind !== "done")
					setCarried((before) => {
						const next = new Set(before);
						if (on) next.delete(color);
						else next.add(color);
						return next;
					});
			});
	};
	/** Saves the drafts of `colors` in one write (each write replaces every name): blank or the colour's own resets. */
	const rename = (colors: readonly Color[]) => {
		const next = { ...names };
		let changed = false;
		for (const color of colors) {
			const draft = drafts[color];
			if (draft === undefined) continue;
			const name = draft.trim().replace(/\s+/g, " ").slice(0, 24);
			if (name === "" || name === t(color)) delete next[color];
			else next[color] = name;
			changed = true;
		}
		if (changed) void action.overlap((ctx) => setNames(next, ctx));
	};
	return (
		<SheetFrame
			onClose={() => {
				rename(COLORS);
				close();
			}}
			title={t("sheetTitle")}
		>
			<RowNote>{t("sheetNote")}</RowNote>
			<RowList>
				{COLORS.map((color) => (
					<SwitchRow
						checked={carried.has(color)}
						data={{ "data-vantuh-tag": color }}
						disabled={marks.kind !== "ready"}
						key={color}
						label={<TagLabel color={color} name={nameOf(color)} />}
						onChange={(on) => toggle(color, on)}
					/>
				))}
			</RowList>
			<RowNote>{t("names")}</RowNote>
			<RowList>
				{COLORS.map((color) => (
					<InputRow
						key={color}
						label={<TagLabel color={color} name={t(color)} />}
						onChange={(value) => setDrafts((before) => ({ ...before, [color]: value }))}
						onSubmit={() => rename([color])}
						placeholder={t(color)}
						value={drafts[color] ?? names[color] ?? ""}
					/>
				))}
			</RowList>
			<ErrorLine text={action.error} />
		</SheetFrame>
	);
}

/** The rail's Tags section: a group per tag that carries sessions below the rail's root; nothing while none does. */
function TagsSection({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	return (
		<>
			{COLORS.map((color) => (
				<TagGroup color={color} key={color} model={model} root={root} />
			))}
		</>
	);
}

/** The coding app's screen: the rail's lists are the app's, held for its life. */
const APP_SCREEN = { screen: "pi.coding.app" } as const;

/** One tag's group: its dot and name, then its sessions, newest activity first; nothing while it carries none. */
function TagGroup({
	color,
	root,
	model,
}: {
	readonly color: Color;
	readonly root: WorkspaceId;
	readonly model: RailModel;
}) {
	const label = useId();
	const nameOf = useTagName();
	const { t } = useMessages(messages);
	const list = useSelection(TagSessions[color], { workspace: root, ...APP_SCREEN });
	const action = useAction();
	if (list.kind !== "ready" && list.kind !== "failed") return null;
	if (list.kind === "ready" && list.rows.length === 0) return null;
	return (
		<SideNavigation.Root aria-labelledby={label} className={styles.group} data-vantuh-tags={color}>
			<SideNavigation.Group aria-labelledby={label} role="group">
				<SideNavigation.GroupLabel id={label}>
					<TagLabel color={color} name={nameOf(color)} />
				</SideNavigation.GroupLabel>
				{list.kind === "failed" ? (
					<ErrorLine text={list.error} />
				) : (
					<SideNavigation.List>
						{list.rows.map((row) => (
							<TaggedItem key={row.row} model={model} row={row} />
						))}
						{list.moreAfter ? (
							<SideNavigation.Item>
								<button onClick={() => void action.run((ctx) => list.more(ctx))} type="button">
									{t("more")}
								</button>
							</SideNavigation.Item>
						) : null}
					</SideNavigation.List>
				)}
			</SideNavigation.Group>
		</SideNavigation.Root>
	);
}

type TaggedRow = Extract<ReturnType<typeof useSelection>, { readonly kind: "ready" }>["rows"][number];

/** A tagged session's item: its row, made again only when its Selection row changes. */
const TaggedItem = memo(function TaggedItem({ row, model }: { readonly row: TaggedRow; readonly model: RailModel }) {
	const railRow = useMemo(() => railRowOf(row), [row]);
	return (
		<SideNavigation.Item data-vantuh-tagged={row.row}>
			<RailRowView model={model} row={railRow} />
		</SideNavigation.Item>
	);
});

/** A tagged session's rail row, as Pinned makes one: present, its path its parent and itself. */
function railRowOf(row: TaggedRow): RailRow {
	const { touchedAt, attention, summary, marks } = row;
	return {
		kind: "workspace",
		workspace: row.row as WorkspaceId,
		workspaceKind: row.kind,
		name: row.name,
		path: [row.parent as WorkspaceId, row.row as WorkspaceId],
		presence: { kind: "present", touchedAt, attention, summary, marks },
		access: undefined,
	};
}
