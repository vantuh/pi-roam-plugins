// Opening a tab beside a session's chat, as wide as that. Left to itself, Pi Roam opens one in a split.

import type { StoredSlotValue } from "@earendil-works/pi-roam/v1/web";
import { applyPaneEdit, groupOf, type PaneId, type PaneNode, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { type Area, TRANSCRIPT } from "../panes-as-tabs/area.ts";

/**
 * The layout of a session's page (`area`) with the tab `opened` in the chat's group, showing `view`. A tab that is open
 * already stays where it is, unless `moves` says that it goes along.
 */
export function withTabBesideChat(
	area: Area,
	opened: PaneId,
	view: { readonly [key: string]: StoredSlotValue },
	moves: (pane: PaneId) => boolean = () => false,
): Area {
	const tree = area.tree as unknown as PaneNode;
	const chat = groupOf(tree, TRANSCRIPT)?.paneGroup;
	if (chat === undefined) return area;
	let next = groupOf(tree, opened) === undefined ? addTab(tree, chat, opened) : tree;
	for (const pane of panesOf(next))
		if (moves(pane) && groupOf(next, pane)?.paneGroup !== chat)
			next = applyPaneEdit(next, { kind: "move", pane, paneGroup: chat, before: null });
	const views = { ...(area.views as Record<string, StoredSlotValue>), [opened]: view };
	return { ...area, tree: next as unknown as StoredSlotValue, views };
}

/** The layout with one more tab in the group `group`; a split holds groups or further splits. */
function addTab(node: PaneNode, group: string, pane: PaneId): PaneNode {
	if (node.kind === "split") return { ...node, children: node.children.map((child) => addTab(child, group, pane)) };
	return node.paneGroup === group ? { ...node, tabs: [...node.tabs, pane] } : node;
}
