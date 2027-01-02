// What the sidebar's list offers, and how a row of it looks.

import { SearchableDropdown } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AppsIcon, CheckIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, type Ref, useMemo } from "react";
import { useLists } from "../lists.ts";
import { messages } from "../messages.ts";
import { ProjectCounts, Tile } from "../row/project-row.tsx";
import { ALL } from "./current.ts";
import { type Branch, cursorOf, found, treeOf, type Visits } from "./search.ts";
import styles from "./switcher.module.css";

/** A choice of the list: a project, or the whole tree. */
export type Choice = Omit<Branch, "workspace"> & { readonly workspace: WorkspaceId | typeof ALL };

/**
 * What the list offers for `query`, All first: `choices` as they stand, the one the cursor starts on, and the `items` as
 * it goes through them, with a query round from that one.
 */
export function useChoices(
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

export function ChoiceRow({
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
