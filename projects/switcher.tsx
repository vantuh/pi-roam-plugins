// The sidebar's title: the project it keeps to (`current.tsx`). A press drops down every project below the one it lies in,
// with a field to search them; the command does the same, in the command menu where no sidebar shows.

import { SearchableDropdown } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AppsIcon,
	CheckIcon,
	type Command,
	FolderIcon,
	useCommand,
	useMessages,
	usePageView,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { type CSSProperties, type Ref, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WaitingNumber } from "./asking.tsx";
import { ALL, TitleGone, useGoTo, useVisits } from "./current.tsx";
import { useLists } from "./lists.ts";
import { messages } from "./messages.ts";
import { projectsPlugin } from "./plugin.ts";
import { ProjectCounts, Tile } from "./project-row.tsx";
import rowEnd from "./row-end.module.css";
import { type Branch, cursorOf, found, listOf, projectPath, treeOf, type Visits, waitingElsewhere } from "./search.ts";
import styles from "./switcher.module.css";
import { guarded, Stopped } from "./wrap.tsx";

/** Switch project…. */
export const SwitchProject: Command = {
	id: projectsPlugin.id("switch"),
	title: messages.message("switchProject"),
	icon: FolderIcon,
};

/** Opens or closes the sidebar's list; `false` where no sidebar shows. */
let toggle: (() => boolean) | undefined;

/** A choice of the list: a project, or the whole tree. */
type Choice = Omit<Branch, "workspace"> & { readonly workspace: WorkspaceId | typeof ALL };

/** The rail's header section: the project's tile and name; nothing while there is no project. */
export function ProjectSwitcher({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const { projects, counts, error } = useLists();
	const page = usePageView();
	const all = root === model.rootPath[0];
	const elsewhere = useMemo(() => waitingElsewhere(projects ?? [], counts, root), [projects, counts, root]);
	const popup = usePopup();
	const [query, setQuery] = useState("");
	const trigger = useRef<HTMLButtonElement>(null);
	const field = useRef<HTMLInputElement>(null);
	/** The field typed in as the command opened the list: the focus goes back there, else to the row. */
	const typedIn = useRef<HTMLElement>(null);
	const goTo = useGoTo();
	const visits = useVisits();
	const current = all ? ALL : root;
	/** Where the person is and was stays from before the list opens until it has faded, and with it the cursor's start. */
	const [drawn, setDrawn] = useState(false);
	const [was, setWas] = useState({ visits, current });
	if (!drawn && (was.visits !== visits || was.current !== current)) setWas({ visits, current });
	const { choices, items, start } = useChoices(query, was.visits, was.current);
	const startRow = useRef<HTMLDivElement>(null);
	// Elanor shows the cursor's row as the list opens; from there on a query changes which one it is.
	// biome-ignore lint/correctness/useExhaustiveDependencies: with each letter, not as the person scrolls
	useLayoutEffect(() => {
		startRow.current?.scrollIntoView({ block: "nearest" });
	}, [query]);
	const open = (next: boolean, details?: { readonly event: Event }) => {
		if (next) {
			setQuery("");
			setDrawn(true);
			const focused = details === undefined ? document.activeElement : null;
			const typing = focused instanceof HTMLElement && focused.matches("input, textarea, [contenteditable]");
			typedIn.current = typing ? focused : null;
		}
		popup.onOpenChange(next, details);
	};
	useLayoutEffect(() => {
		toggle = () => {
			if (trigger.current?.checkVisibility({ visibilityProperty: true }) !== true) return false;
			// Picked in the command menu, it runs as that menu's history entry goes, which would close the list again.
			setTimeout(() => open(!popup.open));
			return true;
		};
		return () => {
			toggle = undefined;
		};
	});
	if (projects === undefined ? all : projects.length === 0) return null;
	const name = all
		? t("allProjects")
		: (projects?.find(({ row }) => row === root)?.name ??
			(page.kind === "app" ? page.path.find(({ workspace }) => workspace === root)?.name : undefined) ??
			"");
	return (
		<SearchableDropdown.Root<Choice>
			// The cursor goes to the first of the items with each letter, and to the value as the list opens: both are the row
			// it is to start on, and the row itself says which one the person is in.
			autoHighlight
			filteredItems={items}
			inputValue={query}
			isItemEqualToValue={(a, b) => a.workspace === b.workspace}
			itemToStringLabel={(choice) => choice.name}
			items={items}
			onInputValueChange={setQuery}
			onOpenChange={open}
			onOpenChangeComplete={setDrawn}
			onValueChange={(choice) => {
				if (choice !== null) goTo(choice.workspace);
			}}
			open={popup.open}
			value={start ?? null}
		>
			<SearchableDropdown.Trigger
				className={`${rowEnd.row} ${styles.title}`}
				data-vantuh-project={current}
				ref={trigger}
				title={name}
				variant="ghost"
			>
				<span className={styles.lead}>{all ? <AppsIcon /> : <Tile name={name} workspace={root} />}</span>
				<span className={styles.name}>{name}</span>
				{elsewhere > 0 ? <WaitingNumber count={elsewhere} words={t("waitingElsewhere", elsewhere)} /> : null}
				<SearchableDropdown.Icon className={rowEnd.arrow} />
			</SearchableDropdown.Trigger>
			<SearchableDropdown.Portal>
				<SearchableDropdown.Positioner>
					<SearchableDropdown.Popup
						aria-label={t("switchProject")}
						className={styles.popup}
						data-vantuh-projects=""
						finalFocus={() => (typedIn.current?.isConnected ? typedIn.current : trigger.current)}
						// After a tap too, where Elanor would leave a touch screen's keyboard down.
						initialFocus={field}
					>
						<SearchableDropdown.InputGroup>
							<SearchableDropdown.Input aria-label={t("search")} placeholder={t("search")} ref={field} />
						</SearchableDropdown.InputGroup>
						<SearchableDropdown.Empty>
							{projects === undefined ? (error ?? t("loading")) : t("nothingFound")}
						</SearchableDropdown.Empty>
						<SearchableDropdown.List aria-label={t("app")} className={styles.list}>
							{choices.map((choice) => (
								<ChoiceRow
									choice={choice}
									current={choice.workspace === current}
									index={items.indexOf(choice)}
									key={choice.workspace}
									ref={choice === start ? startRow : undefined}
								/>
							))}
						</SearchableDropdown.List>
					</SearchableDropdown.Popup>
				</SearchableDropdown.Positioner>
			</SearchableDropdown.Portal>
		</SearchableDropdown.Root>
	);
}

/** What stands in for a switcher that threw: the whole tree (`ProjectRail`). */
export function NoSwitcher() {
	const gone = useContext(TitleGone);
	useLayoutEffect(() => gone(), [gone]);
	return null;
}

function ChoiceRow({
	choice,
	index,
	current,
	ref,
}: {
	readonly choice: Choice;
	readonly index: number;
	readonly current: boolean;
	readonly ref: Ref<HTMLDivElement> | undefined;
}) {
	const { t } = useMessages(messages);
	const { workspace, name, path, depth, quiet } = choice;
	return (
		<SearchableDropdown.Item
			aria-selected={current}
			className={styles.choice}
			data-inside={depth > 0 ? "" : undefined}
			data-quiet={quiet ? "" : undefined}
			data-vantuh-choice={workspace}
			index={index}
			ref={ref}
			style={{ "--depth": depth } as CSSProperties}
			value={choice}
		>
			<span className={styles.lead}>
				{workspace === ALL ? <AppsIcon /> : <Tile name={name} quiet={quiet} workspace={workspace} />}
			</span>
			<span className={styles.name} title={name}>
				{name}
			</span>
			{path === undefined ? null : <span className={styles.spoken}>{t("inside", path)}</span>}
			{workspace === ALL ? null : <ProjectCounts own row={{ workspace }} />}
			<span className={styles.check}>{current ? <CheckIcon /> : null}</span>
		</SearchableDropdown.Item>
	);
}

/**
 * What the list offers for `query`, All first: `choices` as they stand, the one the cursor starts on, and the `items` as
 * it goes through them, with a query round from that one.
 */
function useChoices(
	query: string,
	visits: Visits,
	current: string,
): { readonly choices: readonly Choice[]; readonly items: readonly Choice[]; readonly start: Choice | undefined } {
	const { t } = useMessages(messages);
	const { projects } = useLists();
	const all = t("allProjects");
	return useMemo(() => {
		if (projects === undefined) return { choices: [], items: [], start: undefined };
		const whole: Choice = { workspace: ALL, name: all, path: undefined, depth: 0, quiet: false };
		const choices = [...found([whole], query), ...treeOf(projects, query)];
		const searches = query.trim() !== "";
		const first = cursorOf(projects, visits, current, query) ?? (searches ? ALL : current);
		const start = choices.find(({ workspace }) => workspace === first);
		const at = searches && start !== undefined ? choices.indexOf(start) : 0;
		return { choices, items: [...choices.slice(at), ...choices.slice(0, at)], start };
	}, [projects, visits, current, query, all]);
}

/** The command's handler, for the page's life. */
export function SwitchProjectHold() {
	const { projects } = useLists();
	useCommand(
		SwitchProject,
		projects === undefined || projects.length === 0
			? undefined
			: () => (toggle?.() === true ? undefined : { page: <CommandPage /> }),
	);
	return null;
}

/** Guarded: the command menu itself would go with it. */
const CommandPage = guarded("projects: list in the command menu", ProjectsPage, Stopped);

/** The projects in the command menu, where no sidebar shows: so without All, which is the sidebar's alone. */
function ProjectsPage() {
	const { projects } = useLists();
	const visits = useVisits();
	const query = useCommandMenuQuery();
	const goTo = useGoTo();
	const page = usePageView();
	const here = page.kind === "app" ? projectPath(page.path)?.at(-1)?.workspace : undefined;
	return (
		<CommandGroup title={messages.message("app")}>
			{found(listOf(projects ?? [], visits), query).map(({ workspace, name, path }) => (
				<CommandItem
					hint={path}
					icon={workspace === here ? CheckIcon : FolderIcon}
					key={workspace}
					onPick={() => goTo(workspace)}
					title={name}
				/>
			))}
		</CommandGroup>
	);
}
