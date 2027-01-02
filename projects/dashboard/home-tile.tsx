// The dashboard's tile on Home.

import { homePath, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { HomeTileProps, PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";
import { messages } from "../messages.ts";
import { ProjectsApp } from "../plugin.ts";

/** Four project squares in the logo's colours. */
const PROJECTS_GLYPH: PixelGlyph = {
	columns: 5,
	cells: [
		[0, 0, "coral"],
		[0, 1, "coral"],
		[1, 0, "coral"],
		[1, 1, "coral"],
		[0, 3, "yellow"],
		[0, 4, "yellow"],
		[1, 3, "yellow"],
		[1, 4, "yellow"],
		[3, 0, "blue"],
		[3, 1, "blue"],
		[4, 0, "blue"],
		[4, 1, "blue"],
		[3, 3, "cyan"],
		[3, 4, "cyan"],
		[4, 3, "cyan"],
		[4, 4, "cyan"],
	],
};

/** Tells Home its tile before the page paints, so the tile is there with the page. */
export function ProjectsTile({ onTile }: HomeTileProps) {
	const { t } = useMessages(messages);
	const title = t("app");
	useLayoutEffect(() => {
		onTile({ title, glyph: PROJECTS_GLYPH, path: homePath([], ProjectsApp) });
	}, [onTile, title]);
	return null;
}
