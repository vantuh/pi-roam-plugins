// The sidebar's title: the project it keeps to (`current.ts`). A press drops down every project below the one it lies in,
// with a field to search them; the command does the same (`command.tsx`).

import { SearchableDropdown } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AppsIcon, useMessages, usePageView, usePopup } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { WaitingNumber } from "../asking.tsx";
import { useLists } from "../lists.ts";
import { messages } from "../messages.ts";
import { waitingElsewhere } from "../row/counts.ts";
import { Tile } from "../row/project-row.tsx";
import rowEnd from "../row-end.module.css";
import { type Choice, ChoiceRow, useChoices } from "./choices.tsx";
import { ALL, useGoTo, useVisits } from "./current.ts";
import styles from "./switcher.module.css";

let toggle: (() => boolean) | undefined;

/** Opens or closes the sidebar's list; `false` where no sidebar shows. */
export const toggleList = () => toggle?.() === true;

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
