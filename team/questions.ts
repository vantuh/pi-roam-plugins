// The two questions a person is asked: may this task land, and may this feature be pushed with a merge request. Here is
// what each question and its answer carry; `page/questions.tsx` draws them. Pi Roam calls a question a request.
// `notice: false`: Pi Roam sends the agent no message about the answer, as the plugin tells it in its own words.

import { arr, bool, int, obj, participant, type Static, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { teamPlugin } from "./plugin.ts";

/** A person's answer: yes or no, and what they wrote along with it. */
const Answer = obj({ yes: bool(), note: str({ max: 4_000 }) });
export type Answer = Static<typeof Answer>;

/** How many files or commits a question lists at most. */
export const MOST_LISTED = 60;

/**
 * What the Changes pane's answer names as its source while it shows just the commit a person is asked about
 * (`tasks/asked-change.ts`). The card offers the pane only then.
 */
export const ASKED_CHANGE = teamPlugin.id("asked-change");

export const LandInput = obj({
	title: str(),
	target: str(),
	/** What the coordinator wrote for the person, in Markdown. */
	summary: str(),
	message: str(),
	/** The changed files, but only the first ones when there are many: `count` is how many there are in all. */
	files: arr(obj({ path: str(), added: int(), removed: int() })),
	count: int(),
	added: int(),
	removed: int(),
	/** The commands that passed on the merged result. */
	checks: arr(str()),
	/** A command that shows the whole change in a terminal. */
	diff: str(),
});
export type LandInput = Static<typeof LandInput>;

export const LandQuestion = teamPlugin.request("land", {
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

export const MergeRequestInput = obj({
	branch: str(),
	base: str(),
	title: str(),
	description: str(),
	/** The first lines of the messages of its commits, the newest first. */
	commits: arr(str()),
});
export type MergeRequestInput = Static<typeof MergeRequestInput>;

export const MergeRequestQuestion = teamPlugin.request("mr", {
	version: 1,
	input: MergeRequestInput,
	answer: Answer,
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("mrTitle"),
	describe: ({ branch, base }) => `Push ${branch} and open a merge request into ${base}?`,
	waiting: "Waits for a yes",
});
