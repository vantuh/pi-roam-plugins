// The project the sidebar keeps to: the one the page is in or was last in, what a pick of another opens, and the person's
// visits by which that is known.

import { map, nullable, num, obj, type PathRow, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { plugin, slotOf, useHost, useLinks, usePageSlot, usePageView } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useLists } from "../lists.ts";
import { projectPath, type Visits } from "./search.ts";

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
export function usePageProject(): readonly PathRow[] | undefined {
	const page = usePageView();
	return useMemo(() => (page.kind === "app" ? projectPath(page.path) : undefined), [page]);
}

/** Keeps the project the page is in, and the session it shows, as the person's last; All stays All. */
export function useFollowPage(): void {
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
