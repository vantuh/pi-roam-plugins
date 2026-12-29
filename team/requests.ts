// What a person is asked: may this task land, and may this feature be pushed with a merge request. Data only, for the
// server and the page. An answer reaches the agent in the plugin's own words, so no notice of Pi Roam's comes beside it.

import { arr, bool, int, obj, participant, type Static, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { teamPlugin } from "./plugin.ts";

const Answer = obj({ yes: bool(), note: str({ max: 4_000 }) });
export type Answer = Static<typeof Answer>;

/** The most files a question names. */
export const FILES = 60;

export const LandInput = obj({
	title: str(),
	target: str(),
	/** The coordinator's words for the person, Markdown. */
	summary: str(),
	message: str(),
	/** The first of `count` changed files. */
	files: arr(obj({ path: str(), added: int(), removed: int() })),
	count: int(),
	added: int(),
	removed: int(),
	/** The checks that passed on the merged result. */
	checks: arr(str()),
	/** A command that shows the whole change. */
	diff: str(),
});
export type LandInput = Static<typeof LandInput>;

export const LandRequest = teamPlugin.request("land", {
	version: 1,
	input: LandInput,
	answer: Answer,
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("landTitle"),
	describe: ({ title, target }) => `Merge “${title}” into ${target}?`,
	waiting: "Waits for a yes",
});

export const MrInput = obj({
	branch: str(),
	base: str(),
	title: str(),
	description: str(),
	/** The subjects of the commits it brings, the newest first. */
	commits: arr(str()),
});
export type MrInput = Static<typeof MrInput>;

export const MrRequest = teamPlugin.request("mr", {
	version: 1,
	input: MrInput,
	answer: Answer,
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("mrTitle"),
	describe: ({ branch, base }) => `Push ${branch} and open a merge request into ${base}?`,
	waiting: "Waits for a yes",
});
