// Which projects there are, in what order and which of them a query finds; and which one a page is in. Pure.

import type { PathRow, SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import type { Counts } from "./counts.ts";

type Row = Pick<SelectionRow, "row" | "parent" | "name">;

/** When the person was last in a project, and the session they were last on right in it, `seen` then. */
export type Visits = {
	readonly [project: string]: { readonly at: number; readonly session: string | null; readonly seen: number };
};

/** A project as the switcher lists it; `parent`: the name of the project it is in, if any. */
export type Listed = { readonly workspace: WorkspaceId; readonly name: string; readonly parent: string | undefined };

/** `path` (from Pi down) as far as the nearest project the person is in on it. */
export function projectPath<R extends Pick<PathRow, "kind" | "present">>(path: readonly R[]): readonly R[] | undefined {
	const at = path.findLastIndex(({ kind, present }) => kind === Project.name && present);
	return at === -1 ? undefined : path.slice(0, at + 1);
}

/** Every one of `projects`, the one the person was in last first; those never visited after them, in their order. */
export function listOf(projects: readonly Row[], visits: Visits): readonly Listed[] {
	const names = new Map(projects.map(({ row, name }) => [row, name]));
	return projects
		.map(({ row, name, parent }) => ({ workspace: row as WorkspaceId, name, parent: names.get(parent) }))
		.sort((a, b) => (visits[b.workspace]?.at ?? 0) - (visits[a.workspace]?.at ?? 0));
}

/** `rankLabel`'s score for a query that is in the label as typed; below it, only its letters are, in their order. */
const TYPED = 50;

/**
 * Those of `list` that `query` finds: by their own name best first, then by the name of the project they are in, last
 * where a name only has the query's letters in order. The list's order decides between equals.
 */
export function found<P extends { readonly name: string; readonly parent: string | undefined }>(
	list: readonly P[],
	query: string,
): readonly P[] {
	if (query.trim() === "") return list;
	const score = ({ name, parent }: P) => {
		const own = rankLabel(query, name);
		if (own >= TYPED || parent === undefined) return own;
		return rankLabel(query, `${parent} ${name}`) >= TYPED ? TYPED - 1 : own;
	};
	return list
		.map((project) => ({ project, rank: score(project) }))
		.filter(({ rank }) => rank > 0)
		.sort((a, b) => b.rank - a.rank)
		.map(({ project }) => project);
}

/** How many questions wait in projects outside `root` (each counts what is below it). */
export function waitingElsewhere(
	projects: readonly Row[],
	counts: ReadonlyMap<WorkspaceId, Counts>,
	root: WorkspaceId,
): number {
	const ids = new Set<string>(projects.map(({ row }) => row));
	if (!ids.has(root)) return 0;
	const waiting = (project: string) => counts.get(project as WorkspaceId)?.waiting ?? 0;
	const all = projects.filter(({ parent }) => !ids.has(parent)).reduce((sum, { row }) => sum + waiting(row), 0);
	return all - waiting(root);
}
