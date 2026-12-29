// The dashboard's cards: an area is a project right below Pi, with an icon by its name.

import type { ChildRow } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { FolderIcon, HomeIcon, NeurologyIcon } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType } from "react";

/** The area that goes last, whatever its name sorts as. */
const LAST = /obsidian/i;

/** The areas among Pi's `children`: the projects the person is let in on, in the level's order, Obsidian last. */
export function areasOf(children: readonly ChildRow[]): ChildRow[] {
	return children
		.filter((child) => child.kind === Project.name && child.presence.kind === "present")
		.sort((a, b) => Number(LAST.test(a.name)) - Number(LAST.test(b.name)));
}

/** An area's icon, by its name: work a briefcase, personal a home, Obsidian or research a brain, else a folder. */
export function iconOf(name: string): ComponentType {
	if (/work|робот|job/i.test(name)) return WorkIcon;
	if (/personal|персон|home|дім/i.test(name)) return HomeIcon;
	if (/obsidian|research|дослід|знан|notes/i.test(name)) return NeurologyIcon;
	return FolderIcon;
}

/*! @license Apache-2.0
 * Google Material Symbols' "work", as Elanor's icons draw it. Apache-2.0.
 */
function WorkIcon() {
	return (
		<svg
			aria-hidden="true"
			fill="currentColor"
			focusable="false"
			height={20}
			viewBox="0 -960 960 960"
			width={20}
			xmlns="http://www.w3.org/2000/svg"
		>
			<path d="M168-144q-29.7 0-50.85-21.15Q96-186.3 96-216v-432q0-29.7 21.15-50.85Q138.3-720 168-720h168v-72.21Q336-822 357.18-843q21.17-21 50.91-21h144.17Q582-864 603-842.85q21 21.15 21 50.85v72h168q29.7 0 50.85 21.15Q864-677.7 864-648v432q0 29.7-21.15 50.85Q821.7-144 792-144H168Zm0-72h624v-432H168v432Zm240-504h144v-72H408v72ZM168-216v-432 432Z" />
		</svg>
	);
}
