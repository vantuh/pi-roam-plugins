// The coding rail's model kept to the project. The coding app draws its rail from Pi; ours hands its view a model whose
// root is the project, so the tree, Pinned, Archive and New keep to it. Nothing is written to any place (no Opens with),
// so with this plugin off the rail is Pi Roam's own again.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLocate } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";
import type { Around } from "../wrap.tsx";
import { ALL, useFollowPage, usePageProject, usePicked } from "./current.ts";
import { projectPath } from "./search.ts";

/** Called when the sidebar's title can't be drawn. */
const TitleGone = createContext<() => void>(() => {});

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

/** What stands in for a switcher that threw: the whole tree (`ProjectRail`). */
export function NoSwitcher() {
	const gone = useContext(TitleGone);
	useLayoutEffect(() => gone(), [gone]);
	return null;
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
