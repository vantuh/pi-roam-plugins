// What a model is told of the memory, by what it has read already.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import { type Changes, ChangesEntry } from "../contract.ts";
import { untold } from "../section.ts";

const index = (...lines: string[]) => ["What was written down:", ...lines.map((line) => `- ${line}`)].join("\n");
const told = (changes: Partial<Changes>, kind = ChangesEntry.kind) =>
	({ kind, data: { changed: [], gone: [], ...changes } }) as unknown as EntryRecord;

it("tells of what changed since the instructions and the notes after them, once", () => {
	const text = index("a [fact]: A", "b [fact]: B");
	const now = index("a [fact]: A2", "c [fact]: C");
	const news = { changed: ["a [fact]: A2", "c [fact]: C"], gone: ["b"] };
	assert.deepEqual(untold({ entries: [] }, text, now), news);
	assert.deepEqual(untold({ entries: [told(news)] }, text, now), { changed: [], gone: [] });
	assert.deepEqual(untold({ entries: [] }, now, now), { changed: [], gone: [] });
});

it("corrects an older note that a new index stands before, after a compaction or an update, and nothing else", () => {
	const now = index("a [fact]: A2", "b [fact]: B", "d [fact]: D");
	const older = [told({ changed: ["a [fact]: A", "b [fact]: B"], gone: ["d"] }), told({ changed: ["x [fact]: X"] })];
	assert.deepEqual(untold({ entries: older }, now, now), { changed: ["a [fact]: A2", "d [fact]: D"], gone: ["x"] });
	// The team's notes from before the memory was a plugin of its own, and those that tell only how things stand.
	const team = [told({ gone: ["d"] }, "vantuh.team.note"), told({}, "vantuh.team.note")];
	assert.deepEqual(untold({ entries: team }, now, now), { changed: ["d [fact]: D"], gone: [] });
});
