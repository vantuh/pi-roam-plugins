// Where an agent's task goes on its session's path: the place asked when it is on the path, else the nearest project
// above the session, else the session; never a place off the path.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { PROJECT_KIND, placeFor } from "../making.ts";

const id = (name: string) => name as WorkspaceId;
const PATH = [
	{ workspace: id("root"), kind: "pi.things.pi" },
	{ workspace: id("area"), kind: PROJECT_KIND },
	{ workspace: id("project"), kind: PROJECT_KIND },
	{ workspace: id("session"), kind: "pi.sessions.session" },
];

describe("a task's place", () => {
	it("is the nearest project above the session when none is asked", () => {
		assert.equal(placeFor(PATH, id("session"), undefined), "project");
	});

	it("is the session when no project is above it", () => {
		assert.equal(placeFor([PATH[0]!, PATH[3]!], id("session"), undefined), "session");
	});

	it("is the place asked when it is on the path, the session included", () => {
		assert.equal(placeFor(PATH, id("session"), id("area")), "area");
		assert.equal(placeFor(PATH, id("session"), id("session")), "session");
	});

	it("is none for a place off the path", () => {
		assert.equal(placeFor(PATH, id("session"), id("elsewhere")), undefined);
	});
});
