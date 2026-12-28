// The rail's project rows without a page: their letters and their colours.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { colorsOf } from "../colors.ts";
import { lettersOf } from "../letters.ts";

const id = (name: string) => name as WorkspaceId;

it("takes the letters of the first two words, else a word's first two", () => {
	const names = ["pi-roam-plugins", "glabscope", "Personal Trader 2", "Нотатки", "3d_print", "x", ""];
	assert.deepEqual(names.map(lettersOf), ["PR", "GL", "PT", "НО", "3P", "X", ""]);
});

it("gives six projects six colours, and a newer one changes nobody's", () => {
	const ids = ["01a", "01b", "01c", "01d", "01e", "01f"].map(id);
	const six = colorsOf(ids.toReversed());
	assert.equal(new Set(six.values()).size, 6);
	const seven = colorsOf([id("01g"), ...ids]);
	assert.deepEqual(
		ids.map((project) => seven.get(project)),
		ids.map((project) => six.get(project)),
	);
	assert.ok(seven.has(id("01g")));
});
