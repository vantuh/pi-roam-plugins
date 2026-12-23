// The plugin's texts people read: the menu item, the tags sheet, the rail's section and the colours' own names.

import { tagsPlugin } from "./plugin.ts";

export const messages = tagsPlugin.messages({
	en: {
		menuItem: "Tags…",
		sheetTitle: "Tags",
		sheetNote: "Your own tags: only you see them. Rename a tag below; its sessions keep it.",
		names: "Names",
		section: "Tags",
		more: "More",
		red: "Red",
		peach: "Orange",
		yellow: "Yellow",
		green: "Green",
		teal: "Teal",
		blue: "Blue",
		mauve: "Purple",
		pink: "Pink",
	},
});
