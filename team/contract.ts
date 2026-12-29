// The team kind (`vantuh.team.team`): one per project. It holds the project's lasting session (Main), its memory, how work
// lands, and its tasks: each a coordinator's session in a git worktree of its own. Data only: every facet imports it.

import {
	arr,
	type Brand,
	EpochMs,
	editor,
	type IdOf,
	int,
	listOf,
	method,
	nul,
	obj,
	oneOf,
	opt,
	participant,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { teamPlugin } from "./plugin.ts";

/** What Main's session is called. */
export const MAIN_NAME = "Main";

export type TaskId = Brand<string, "vantuh.team.task">;
export const TaskId = str<TaskId>();

/** Who can run on a model of their own. Left out: the project's default, a helper its starter's. */
export const MODEL_ROLES = ["main", "coordinator", "reviewer", "tester", "scout", "worker", "designer"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];
const Models = obj({
	main: opt(ModelChoice),
	coordinator: opt(ModelChoice),
	reviewer: opt(ModelChoice),
	tester: opt(ModelChoice),
	scout: opt(ModelChoice),
	worker: opt(ModelChoice),
	designer: opt(ModelChoice),
});

const Command = str({ min: 1, max: 4_000 });
const FIELDS = {
	/** The repository on this device. */
	folder: str({ max: 4_096 }),
	/** `main`: tasks land on `target`. `feature`: on a feature branch the plugin makes from `base`. */
	mode: oneOf("main", "feature"),
	target: str({ min: 1, max: 200 }),
	base: str({ min: 1, max: 200 }),
	/** What a feature branch is called; `{name}` is what Main gives. */
	pattern: str({ min: 1, max: 200 }),
	/** Where features start from and are pushed to; without it in the repository, everything is local. */
	remote: str({ max: 200 }),
	/** Run in each new worktree; `$TEAM_REPO` is `folder`. */
	setup: arr(Command, { max: 20 }),
	/** Must pass on the merged result. */
	checks: arr(Command, { max: 20 }),
	models: Models,
};
export const Settings = obj(FIELDS);
export type Settings = Static<typeof Settings>;
export const SettingsChange = obj({
	folder: opt(FIELDS.folder),
	mode: opt(FIELDS.mode),
	target: opt(FIELDS.target),
	base: opt(FIELDS.base),
	pattern: opt(FIELDS.pattern),
	remote: opt(FIELDS.remote),
	setup: opt(FIELDS.setup),
	checks: opt(FIELDS.checks),
	/** Only the roles named change; the others stay. */
	models: opt(Models),
});
export type SettingsChange = Static<typeof SettingsChange>;

export const DEFAULTS: Settings = {
	folder: "",
	mode: "main",
	target: "main",
	base: "develop",
	pattern: "feature/{name}",
	remote: "origin",
	setup: [],
	checks: [],
	models: {},
};

/**
 * `starting`: its worktree and session are made. `working`: its coordinator has the next step. `queued`, `checking`: the
 * lander's. `asking`: it passed, and a person is asked. `approved`: about to land. `landed`, `closed`, `failed`: over.
 */
export const TaskState = oneOf(
	"starting",
	"working",
	"queued",
	"checking",
	"asking",
	"approved",
	"landed",
	"closed",
	"failed",
);
export type TaskState = Static<typeof TaskState>;
export const OVER: readonly TaskState[] = ["landed", "closed", "failed"];

/** A task as everyone who sees the team gets it. */
export const Task = obj({
	task: TaskId,
	title: str(),
	state: TaskState,
	/** Its coordinator's session; empty before there is one. */
	session: str(),
	/** The git branch it lands on, and its own. */
	target: str(),
	gitBranch: str(),
	/** What the lander does now, why its coordinator stopped or why it failed. */
	detail: str(),
	/** Its coordinator ended its turn with nothing under way. */
	stopped: str(),
	/** The commit on the target, once landed. */
	landed: str(),
	/** Another task it waits for. */
	waitsFor: str(),
	startedAt: EpochMs,
	changedAt: EpochMs,
});
export type Task = Static<typeof Task>;

export const MemoryKind = oneOf("decision", "fact", "lesson");
export type MemoryKind = Static<typeof MemoryKind>;
const LINE = { slug: str(), kind: MemoryKind, line: str(), updated: EpochMs };
export const MemoryLine = obj(LINE);
export type MemoryLine = Static<typeof MemoryLine>;
export const Memory = obj({ ...LINE, body: str() });
export type Memory = Static<typeof Memory>;

/** The most memories a project keeps. */
export const MEMORY_LIMIT = 150;
export const MemoryOp = obj({
	op: oneOf("add", "update", "delete"),
	slug: str({ min: 1, max: 48 }),
	kind: opt(MemoryKind),
	line: opt(str({ min: 1, max: 160 })),
	body: opt(str({ min: 1, max: 2_500 })),
});
export type MemoryOp = Static<typeof MemoryOp>;

export const Finding = obj({
	file: str({ max: 1_000 }),
	line: int({ min: 0 }),
	severity: oneOf("P0", "P1", "P2", "P3"),
	why: str({ min: 1, max: 4_000 }),
});
export type Finding = Static<typeof Finding>;

/** What the session holding the team is in it. */
export const Mine = union([
	obj({ kind: oneOf("none", "main") }),
	obj({
		kind: oneOf("coordinator"),
		title: str(),
		state: TaskState,
		gitBranch: str(),
		target: str(),
		landsOn: oneOf("main", "feature"),
	}),
]);
export type Mine = Static<typeof Mine>;

export const START = {
	title: str({ min: 1, max: 60 }),
	prompt: str({ min: 1, max: 100_000 }),
	/** In feature mode, the feature it belongs to. */
	feature: opt(str({ min: 1, max: 80 })),
};
export const SubmitArgs = obj({
	/** The commit message on the target. */
	message: str({ min: 1, max: 4_000 }),
	/** What the person reads before they say yes. */
	summary: str({ min: 1, max: 6_000 }),
	/** What only Main should know; empty: nothing. */
	note: opt(str({ max: 6_000 })),
});
export const MrArgs = obj({
	feature: str({ min: 1, max: 200 }),
	title: str({ min: 1, max: 200 }),
	description: str({ max: 20_000 }),
});

/** What an agent's call answers, in words. */
const Said = obj({ said: str() });

/** What an agent was told as a run of its starts: the state of things, the memory's lines that changed, the slugs deleted. */
export type Note = { readonly now: string; readonly changed: string[]; readonly gone: string[] };
/** For the model alone: the chat draws nothing for it (`NoNote`). */
export const NoteEntry = teamPlugin.entry<Note>("note");

export const TeamView = teamPlugin.view("team");

export const TeamKind = teamPlugin.thing("team", {
	version: 1,
	make: { atLeast: editor, for: "people" },
	override: true,
	state: {
		main: union([SessionId, nul()]),
		settings: Settings,
		tasks: listOf(Task),
		memory: arr(MemoryLine),
		mine: Mine,
	},
	methods: {
		/** Main's session, made where there is none. */
		open: method(obj({}), obj({ session: SessionId })),
		change: method(obj({ change: SettingsChange }), Settings),
		readMemories: method(obj({ slugs: arr(str(), { max: 150 }) }), arr(Memory)),
		forget: method(obj({ slug: str() }), nul()),
		/** Ends a task that won't land. What isn't on its target stays: in its worktree, or on its git branch. */
		close: method(obj({ task: TaskId }), nul()),
		// For the team's own agents; the server looks up which of them asks.
		remember: method(obj({ ops: arr(MemoryOp, { min: 1, max: 50 }) }), Said),
		configure: method(obj({ change: SettingsChange }), Settings),
		now: method(obj({}), Said),
		start: method(obj({ ...START, call: str() }), obj({ task: TaskId, target: str() })),
		waitFor: method(obj({ task: opt(TaskId), other: TaskId }), Said),
		conclude: method(obj({ task: opt(TaskId), note: str({ min: 1, max: 10_000 }) }), Said),
		submit: method(SubmitArgs, Said),
		verdict: method(obj({ commit: str({ min: 4, max: 64 }), findings: arr(Finding, { max: 100 }) }), Said),
		proposeMr: method(MrArgs, Said),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["main", "settings", "tasks", "memory", "mine", "readMemories"],
			atLeast: viewer,
		},
		use: { label: messages.message("tickUse"), for: "people", gives: ["read", "open"], atLeast: participant },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["use", "change", "forget", "close"],
			atLeast: editor,
		},
		work: {
			label: messages.message("tickWork"),
			for: "agents",
			gives: [
				"read",
				"remember",
				"configure",
				"now",
				"start",
				"waitFor",
				"conclude",
				"submit",
				"verdict",
				"proposeMr",
			],
			atLeast: participant,
		},
	},
	input: obj({}),
});
export type TeamId = IdOf<typeof TeamKind>;
export const TeamId = str<TeamId>();

/** Every team anywhere below a workspace the person is present in: the sidebar asks each whose sessions are its own. */
export const AllTeams = teamPlugin.selection("all", {
	kinds: [TeamKind],
	depth: "below",
	sort: [{ by: "name", dir: "asc" }],
});
