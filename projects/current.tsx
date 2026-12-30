// The project the sidebar keeps to, and the coding rail's model kept to it. The coding app draws its rail from Pi; ours
// hands its view a model whose root is the project, so the tree, Pinned, Archive and New keep to it. Nothing is written
// to any place (no Opens with), so with this plugin off the rail is Pi Roam's own again.

import { map, nullable, num, obj, type PathRow, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { plugin, slotOf, useHost, useLinks, useLocate, usePageSlot, usePageView } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { createContext, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLists } from "./lists.ts";
import { projectPath, type Visits } from "./search.ts";
import type { Around } from "./wrap.tsx";

const webPlugin = plugin("vantuh.projects");

/** The whole tree, in a project's place. */
export const ALL = "all";

/** The project the person is in, or All, per person on this device; `null` before the first. */
const Picked = webPlugin.pageSlot<string | null>("project", {
	initial: null,
	stored: { version: 1, schema: nullable(str({ max: 64 })) },
});

/** The person's last time in each project and the session they were last on there; under All, those of no project. */
const Visited = webPlugin.pageSlot<Visits>("visited", {
	initial: {},
	stored: { version: 1, schema: map(obj({ at: num(), session: nullable(str({ max: 64 })), seen: num() })) },
});

export const usePicked = () => usePageSlot(Picked);
export const useVisits = (): Visits => usePageSlot(Visited)[0];

/** The project the page is in, as its path from Pi; none on a page of no project. */
function usePageProject(): readonly PathRow[] | undefined {
	const page = usePageView();
	return useMemo(() => (page.kind === "app" ? projectPath(page.path) : undefined), [page]);
}

/** Called when the sidebar's title can't be drawn. */
export const TitleGone = createContext<() => void>(() => {});

/**
 * What draws around the coding app's rail: the same rail, kept to the project. Without its title nothing says which one
 * that is or leads out of it, so then the whole tree shows, as Pi Roam has it, for as long as this rail stands.
 */
export function ProjectRail({ model, BuiltIn }: Around<{ readonly model: RailModel }>) {
	useFollowPage();
	const kept = useProjectModel(model);
	const [whole, setWhole] = useState(false);
	return (
		<TitleGone value={useCallback(() => setWhole(true), [])}>
			<BuiltIn model={whole ? model : kept} />
		</TitleGone>
	);
}

/**
 * `model` kept to the project the page is in, else to the last one while it can still be opened; the whole tree for All.
 */
function useProjectModel(model: RailModel): RailModel {
	const [picked] = usePicked();
	const here = usePageProject();
	// Held also while the page is in it: leaving it for a page of no project then changes nothing.
	const located = useLocate(
		picked === null || picked === ALL ? undefined : { kind: "workspace", workspace: picked as WorkspaceId },
	);
	const pi = model.rootPath[0];
	const last = located.kind === "ready" ? projectPath(located.path) : undefined;
	const path = picked === ALL ? undefined : (here ?? last)?.map(({ workspace }) => workspace);
	// Not located yet: the project all the same, or the whole tree would show for a moment.
	const ids = path ?? (located.kind === "loading" && picked !== null && picked !== ALL ? [pi, picked] : [pi]);
	const key = useOnceRead(model, ids.join());
	return useMemo(() => {
		const rootPath = pathOf(key);
		const root = rootPath.at(-1)!;
		return pi === undefined || root === model.root ? model : { ...model, root, rootPath };
	}, [model, pi, key]);
}

const pathOf = (key: string) => key.split(",") as WorkspaceId[];

/** The last `key` (a root's path) whose level is read: the rail would be empty, and without New, while it is on its way. */
function useOnceRead(model: RailModel, key: string): string {
	const [shown, setShown] = useState(key);
	const path = useMemo(() => pathOf(key), [key]);
	const level = model.source.useLevel(path.at(-1), path);
	const facts = model.source.useFacts(path.at(-1));
	if (shown === key) return key;
	if (level.kind === "loading" || facts.kind === "loading") return shown;
	setShown(key);
	return key;
}

/** Keeps the project the page is in, and the session it shows, as the person's last; All stays All. */
function useFollowPage(): void {
	const host = useHost();
	const picked = slotOf(host, Picked);
	const visited = slotOf(host, Visited);
	// What was stored is read once the page knows its person: written before, it would be lost.
	const ready = useSyncExternalStore(picked.subscribe, picked.ready, picked.ready);
	const page = usePageView();
	const project = usePageProject()?.at(-1)?.workspace;
	const last = page.kind === "app" ? page.path.at(-1) : undefined;
	const session = last?.kind === SessionWorkspace.name ? last.workspace : undefined;
	useEffect(() => {
		if (!ready || project === undefined) return;
		picked.set((before) => (before === ALL ? ALL : project));
	}, [ready, project, picked]);
	useEffect(() => {
		if (!ready || (project ?? session) === undefined) return;
		const key = project ?? ALL;
		const at = Date.now();
		visited.set((before) => ({
			...before,
			[key]:
				session === undefined ? { ...(before[key] ?? { session: null, seen: 0 }), at } : { at, session, seen: at },
		}));
	}, [ready, project, session, visited]);
}

/**
 * What a pick of a project opens: the session the person was last on right in it, while it is still there, else the
 * project's own start. Also where a main session is named (`mains.ts`): a pick leads back to where one was. Pi itself is
 * the place of the sessions of no project, whose visits are under All (`visited`).
 */
export function useStartOf(): (project: WorkspaceId, visited?: string) => WorkspaceId {
	const visits = useVisits();
	const sessions = useLists().sessions;
	return (project, visited = project) => {
		const last = visits[visited]?.session as WorkspaceId | null | undefined;
		// Its place is asked of the list; while that isn't read, the memory is most likely right.
		return last && (sessions === undefined || sessions.get(last) === project) ? last : project;
	};
}

/** Goes to a project (`useStartOf`); the rail follows. All shows the whole tree and leaves the page where it is. */
export function useGoTo(): (project: WorkspaceId | typeof ALL) => void {
	const links = useLinks();
	const [, pick] = usePicked();
	const startOf = useStartOf();
	const here = usePageProject()?.at(-1)?.workspace;
	return (project) => {
		if (project !== ALL && project !== here)
			links.open({ kind: "workspace", workspace: startOf(project) }, { kind: "app", app: CodingApp });
		// After the move: the page is on its way then, so the rail goes from the old project to the new one at once.
		pick(project);
	};
}
