// The sidebar's title: the project it keeps to (`current.tsx`). A press drops down every project with a field to search
// them; the command does the same, in the command menu where no sidebar shows.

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
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { WaitingNumber } from "./asking.tsx";
import { ALL, useGoTo, useVisits } from "./current.tsx";
import { useLists } from "./lists.ts";
import { messages } from "./messages.ts";
import { projectsPlugin } from "./plugin.ts";
import { ProjectCounts, Tile } from "./project-row.tsx";
import rowEnd from "./row-end.module.css";
import { found, type Listed, listOf, projectPath, type Visits, waitingElsewhere } from "./search.ts";
import styles from "./switcher.module.css";

/** Switch project…. */
export const SwitchProject: Command = {
	id: projectsPlugin.id("switch"),
	title: messages.message("switchProject"),
	icon: FolderIcon,
};

/** Opens or closes the sidebar's list; `false` where no sidebar shows. */
let toggle: (() => boolean) | undefined;

/** A choice of the list: a project, or the whole tree. */
type Choice = Omit<Listed, "workspace"> & { readonly workspace: WorkspaceId | typeof ALL };

/** The rail's header section: the project's tile and name; nothing while there is no project. */
export function ProjectSwitcher({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const { projects, counts } = useLists();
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
	/** The list's order stays from before it opens until it has faded: the cursor's first row is found by it. */
	const [drawn, setDrawn] = useState(false);
	const [recent, setRecent] = useState(visits);
	if (!drawn && recent !== visits) setRecent(visits);
	const choices = useChoices(query, recent);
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
	const chosen: Choice = { workspace: all ? ALL : root, name, parent: undefined };
	return (
		<SearchableDropdown.Root<Choice>
			// Enter takes the first one found.
			autoHighlight
			filteredItems={choices}
			inputValue={query}
			isItemEqualToValue={(a, b) => a.workspace === b.workspace}
			itemToStringLabel={(choice) => choice.name}
			items={choices}
			onInputValueChange={setQuery}
			onOpenChange={open}
			onOpenChangeComplete={setDrawn}
			onValueChange={(choice) => {
				if (choice !== null) goTo(choice.workspace);
			}}
			open={popup.open}
			value={chosen}
		>
			<SearchableDropdown.Trigger
				className={`${rowEnd.row} ${styles.title}`}
				data-vantuh-project={chosen.workspace}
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
						<SearchableDropdown.Empty>{t("nothingFound")}</SearchableDropdown.Empty>
						<SearchableDropdown.List aria-label={t("app")} className={styles.list}>
							{(choice: Choice) => <ChoiceRow choice={choice} key={choice.workspace} />}
						</SearchableDropdown.List>
					</SearchableDropdown.Popup>
				</SearchableDropdown.Positioner>
			</SearchableDropdown.Portal>
		</SearchableDropdown.Root>
	);
}

function ChoiceRow({ choice }: { readonly choice: Choice }) {
	const { workspace, name, parent } = choice;
	return (
		<SearchableDropdown.Item className={styles.choice} data-vantuh-choice={workspace} value={choice}>
			<span className={styles.lead}>
				{workspace === ALL ? <AppsIcon /> : <Tile name={name} workspace={workspace} />}
			</span>
			<span className={styles.name} title={name}>
				{name}
			</span>
			{parent === undefined ? null : <span className={styles.parent}>{parent}</span>}
			{workspace === ALL ? null : <ProjectCounts row={{ workspace }} />}
			<SearchableDropdown.ItemIndicator />
		</SearchableDropdown.Item>
	);
}

/** What the list offers for `query`: All first, but last among those found. */
function useChoices(query: string, visits: Visits): readonly Choice[] {
	const { t } = useMessages(messages);
	const { projects } = useLists();
	const all = t("allProjects");
	return useMemo(() => {
		if (projects === undefined) return [];
		const whole: Choice = { workspace: ALL, name: all, parent: undefined };
		const listed = listOf(projects, visits);
		return query.trim() === "" ? [whole, ...listed] : [...found(listed, query), ...found([whole], query)];
	}, [projects, visits, query, all]);
}

/** The command's handler, for the page's life. */
export function SwitchProjectHold() {
	const { projects } = useLists();
	useCommand(
		SwitchProject,
		projects === undefined || projects.length === 0
			? undefined
			: () => (toggle?.() === true ? undefined : { page: <ProjectsPage /> }),
	);
	return null;
}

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
			{found(listOf(projects ?? [], visits), query).map(({ workspace, name, parent }) => (
				<CommandItem
					hint={parent}
					icon={workspace === here ? CheckIcon : FolderIcon}
					key={workspace}
					onPick={() => goTo(workspace)}
					title={name}
				/>
			))}
		</CommandGroup>
	);
}
