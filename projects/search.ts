// Which projects there are, what lies in what, which of them a query finds; and which one a page is in. Pure.

import type { PathRow, SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import type { Counts } from "./counts.ts";

type Row = Pick<SelectionRow, "row" | "parent" | "name">;

/** When the person was last in a project, and the session they were last on right in it, `seen` then. */
export type Visits = {
	readonly [project: string]: { readonly at: number; readonly session: string | null; readonly seen: number };
};

/** A project as a list has it; `path`: the names of those it lies in, "work / OPD", if any. */
export type Listed = { readonly workspace: WorkspaceId; readonly name: string; readonly path: string | undefined };

/** A row of the switcher's tree: how many projects it lies in, and whether it only shows for one inside it. */
export type Branch = Listed & { readonly depth: number; readonly quiet: boolean };

/** `path` (from Pi down) as far as the nearest project the person is in on it. */
export function projectPath<R extends Pick<PathRow, "kind" | "present">>(path: readonly R[]): readonly R[] | undefined {
	const at = path.findLastIndex(({ kind, present }) => kind === Project.name && present);
	return at === -1 ? undefined : path.slice(0, at + 1);
}

/** The path of each of `projects` that lies in another: "work / OPD". */
export function pathsOf(projects: readonly Row[]): ReadonlyMap<string, string> {
	const known = new Map<string, Row>(projects.map((project) => [project.row, project]));
	const paths = new Map<string, string>();
	for (const { row, parent } of projects) {
		const above: string[] = [];
		// The bound only guards against a loop.
		for (let at = known.get(parent); at !== undefined && above.length < 64; at = known.get(at.parent))
			above.unshift(at.name);
		if (above.length > 0) paths.set(row, above.join(" / "));
	}
	return paths;
}

/** Every one of `projects`, the one the person was in last first; those never visited after them, in their order. */
export function listOf(projects: readonly Row[], visits: Visits): readonly Listed[] {
	const paths = pathsOf(projects);
	return projects
		.map(({ row, name }) => ({ workspace: row as WorkspaceId, name, path: paths.get(row) }))
		.sort((a, b) => (visits[b.workspace]?.at ?? 0) - (visits[a.workspace]?.at ?? 0));
}

/** `rankLabel`'s score for a query that is in the label as typed; below it, only its letters are, in their order. */
const TYPED = 50;

/**
 * Those of `list` that `query` finds: by their own name best first, then by the names of those they lie in, last where a
 * name only has the query's letters in order. The list's order decides between equals.
 */
export function found<P extends { readonly name: string; readonly path: string | undefined }>(
	list: readonly P[],
	query: string,
): readonly P[] {
	if (query.trim() === "") return list;
	const score = ({ name, path }: P) => {
		const own = rankLabel(query, name);
		if (own >= TYPED || path === undefined) return own;
		return rankLabel(query, `${path} ${name}`) >= TYPED ? TYPED - 1 : own;
	};
	return list
		.map((project) => ({ project, rank: score(project) }))
		.filter(({ rank }) => rank > 0)
		.sort((a, b) => b.rank - a.rank)
		.map(({ project }) => project);
}

/**
 * The projects as a tree, each followed by those inside it, a level's in their order; with a query, those it finds, below
 * the ones they lie in.
 */
export function treeOf(projects: readonly Row[], query: string): readonly Branch[] {
	const ids = new Set<string>(projects.map(({ row }) => row));
	const paths = pathsOf(projects);
	const level = (rows: readonly Row[], depth: number): readonly Branch[] =>
		rows.flatMap(({ row, name }) => [
			{ workspace: row as WorkspaceId, name, path: paths.get(row), depth, quiet: false },
			...level(
				projects.filter(({ parent }) => parent === row),
				depth + 1,
			),
		]);
	const whole = level(
		projects.filter(({ parent }) => !ids.has(parent)),
		0,
	);
	const hits = new Set(found(whole, query));
	// From the end: what lies in what follows it, so once one is kept, the next one less deep is the one it lies in.
	let inside = 0;
	return whole
		.toReversed()
		.flatMap((branch) => {
			const hit = hits.has(branch);
			if (!hit && branch.depth >= inside) return [];
			inside = branch.depth;
			return [{ ...branch, quiet: !hit }];
		})
		.reverse();
}

/**
 * Where the list's cursor starts: with a query on what it finds best, among equals the one last used; without, on the
 * project the person was in before `current` (no project's id under All), if any.
 */
export function cursorOf(
	projects: readonly Row[],
	visits: Visits,
	current: string,
	query: string,
): WorkspaceId | undefined {
	const list = listOf(projects, visits);
	if (query.trim() !== "") return found(list, query)[0]?.workspace;
	return list.find(({ workspace }) => workspace !== current && visits[workspace] !== undefined)?.workspace;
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
