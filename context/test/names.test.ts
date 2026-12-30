// Short names of tools and of what groups them.

import assert from "node:assert/strict";
import { it } from "node:test";
import { groupNames, shortNames, toolNames } from "../names.ts";

const tools = (...names: string[]) => [...shortNames(names.map((name) => [name, toolNames(name)])).values()];
const groups = (...names: string[]) => [...shortNames(names.map((name) => [name, groupNames(name)])).values()];

it("calls a tool by what is its own", () => {
	assert.deepEqual(tools("vantuh__team__team__remember", "vantuh__team__team__compact", "web_search"), [
		"remember",
		"compact",
		"web_search",
	]);
});

it("calls a group by its plugin", () => {
	assert.deepEqual(
		groups(
			"vantuh__team__team",
			"vantuh__web_search__tools",
			"pi__tools__coding",
			"mcp__github",
			"pi.handoff",
			"alone",
		),
		["team", "web_search", "coding", "github", "handoff", "alone"],
	);
});

it("says as much more as tells two apart", () => {
	assert.deepEqual(tools("pi__terminals__tools__open", "pi__things__workspace__open", "a__b__c__close"), [
		"terminals__open",
		"things__open",
		"close",
	]);
	assert.deepEqual(tools("open", "pi__things__workspace__open"), ["open", "things__open"]);
	assert.deepEqual(groups("pi__things__workspace", "pi__things__apps", "me__team__team", "you__team__team"), [
		"things__workspace",
		"things__apps",
		"me__team__team",
		"you__team__team",
	]);
});
