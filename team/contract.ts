// The team as everybody else sees it: the shapes of its data, and `TeamKind`, the list of what pages and agents can
// read and call. There is one team per project. It holds the project's lasting session (Main), its memory, how work
// lands, and its tasks.
// Server, worker and page all import this file, so it holds only data. A page or a worker of the version before can
// still be running while a new one is installed: names and shapes that travel between them must stay.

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

/** The name of Main's session. */
export const MAIN_NAME = "Main";

export type TaskId = Brand<string, "vantuh.team.task">;
export const TaskId = str<TaskId>();

/**
 * The parts of a team that can have a model of their own. Without one, Main and coordinators take the project's, and a
 * helper that of the agent that starts it.
 */
export const MODEL_ROLES = ["main", "coordinator", "reviewer", "tester", "scout", "worker", "designer"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];
const ModelsByRole = obj({
	main: opt(ModelChoice),
	coordinator: opt(ModelChoice),
	reviewer: opt(ModelChoice),
	tester: opt(ModelChoice),
	scout: opt(ModelChoice),
	worker: opt(ModelChoice),
	designer: opt(ModelChoice),
});
/** A role's new model; `null` takes away the one it had. */
const ModelOrNone = opt(union([ModelChoice, nul()]));

const Command = str({ min: 1, max: 4_000 });
const SETTINGS_FIELDS = {
	/** The repository on this device. */
	folder: str({ max: 4_096 }),
	/**
	 * `main`: all tasks land on the one branch `target`, whatever its name. `feature`: each lands on the branch of its
	 * feature, which the plugin makes from `base`.
	 */
	mode: oneOf("main", "feature"),
	target: str({ min: 1, max: 200 }),
	base: str({ min: 1, max: 200 }),
	/** The pattern for the names of feature branches: `{name}` becomes the name Main gives the feature. */
	pattern: str({ min: 1, max: 200 }),
	/**
	 * The remote that features start from and are pushed to. When the repository has no such remote, everything stays
	 * local.
	 */
	remote: str({ max: 200 }),
	/** Commands that run in each new worktree. They find `folder` in `$TEAM_REPO`. */
	setup: arr(Command, { max: 20 }),
	/** Commands that must succeed on the task merged with its target. */
	checks: arr(Command, { max: 20 }),
	models: ModelsByRole,
};
export const Settings = obj(SETTINGS_FIELDS);
export type Settings = Static<typeof Settings>;
const LANDING_CHANGE = {
	folder: opt(SETTINGS_FIELDS.folder),
	mode: opt(SETTINGS_FIELDS.mode),
	target: opt(SETTINGS_FIELDS.target),
	base: opt(SETTINGS_FIELDS.base),
	pattern: opt(SETTINGS_FIELDS.pattern),
	remote: opt(SETTINGS_FIELDS.remote),
	setup: opt(SETTINGS_FIELDS.setup),
	checks: opt(SETTINGS_FIELDS.checks),
};
const SettingsChangeV2 = obj({ ...LANDING_CHANGE, models: opt(ModelsByRole) });
export const SettingsChange = obj({
	...LANDING_CHANGE,
	/** Only the models of the roles named change. */
	models: opt(
		obj({
			main: ModelOrNone,
			coordinator: ModelOrNone,
			reviewer: ModelOrNone,
			tester: ModelOrNone,
			scout: ModelOrNone,
			worker: ModelOrNone,
			designer: ModelOrNone,
		}),
	),
});
export type SettingsChange = Static<typeof SettingsChange>;

export const DEFAULT_SETTINGS: Settings = {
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
 * `starting`: its worktree and its session are being made. `working`: it is its coordinator's turn. `queued`,
 * `checking`: it is the lander's turn. `asking`: the checks passed and a person is asked. `approved`: they said yes,
 * and the target is about to be moved. The last three are final: `landed`, `closed` (ended without a landing) and
 * `failed` (it could not start).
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
/** The states a task never leaves again. */
export const FINAL_STATES: readonly TaskState[] = ["landed", "closed", "failed"];

const TASK_V1 = {
	task: TaskId,
	title: str(),
	state: TaskState,
	/** Its coordinator's session; empty before there is one. */
	session: str(),
	/** The branch it lands on (its target), and the branch its coordinator works on. */
	target: str(),
	gitBranch: str(),
	/** A few words on its state, such as what the lander is doing now, why it came back, or why it failed. */
	detail: str(),
	/** Why its coordinator stopped, while it stands still with nothing under way; else empty. */
	stopped: str(),
	/** Its commit on the target once it has landed; else empty. */
	landed: str(),
	/** The id of the task it waits for; else empty. */
	waitsFor: str(),
	startedAt: EpochMs,
	changedAt: EpochMs,
};
/** A task as people and agents get to see it. The server keeps more of it (`TASK_COLUMNS` in `store/tables.ts`). */
export const Task = obj({
	...TASK_V1,
	/** The id of the card on the project's kanban board it is for; else empty. */
	card: str(),
});
export type Task = Static<typeof Task>;

export const MemoryKind = oneOf("decision", "fact", "lesson");
export type MemoryKind = Static<typeof MemoryKind>;
const MEMORY_LINE_FIELDS = { slug: str(), kind: MemoryKind, line: str(), updated: EpochMs };
/** A memory without its text: this is all that lists carry, as every agent and page holds them. */
export const MemoryLine = obj(MEMORY_LINE_FIELDS);
export type MemoryLine = Static<typeof MemoryLine>;
export const Memory = obj({ ...MEMORY_LINE_FIELDS, body: str() });
export type Memory = Static<typeof Memory>;

/** The most memories a project can have. */
export const MEMORY_LIMIT = 150;
/** The most characters of a memory's line, and of its text. */
export const LINE_LIMIT = 160;
export const BODY_LIMIT = 2_500;
/** One change of the memory. */
export const MemoryOp = obj({
	op: oneOf("add", "update", "delete"),
	slug: str({ min: 1, max: 48 }),
	kind: opt(MemoryKind),
	line: opt(str({ min: 1, max: LINE_LIMIT })),
	body: opt(str({ min: 1, max: BODY_LIMIT })),
});
export type MemoryOp = Static<typeof MemoryOp>;

/** One thing a reviewer found. P0 is the gravest and P3 the least; P0 and P1 stop a landing. */
export const Finding = obj({
	file: str({ max: 1_000 }),
	line: int({ min: 0 }),
	severity: oneOf("P0", "P1", "P2", "P3"),
	why: str({ min: 1, max: 4_000 }),
});
export type Finding = Static<typeof Finding>;

/**
 * What a session is in the team: its Main, the coordinator of a task, or nothing (`none`), like any other session of
 * the project. `landsOn` says how its task lands, as `mode` does.
 */
export const SessionRole = union([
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
export type SessionRole = Static<typeof SessionRole>;

const START_ARGS_V1 = {
	title: str({ min: 1, max: 60 }),
	prompt: str({ min: 1, max: 100_000 }),
	/** The feature it belongs to, where tasks land on feature branches. */
	feature: opt(str({ min: 1, max: 80 })),
};
/** The card on the project's kanban board a task is for: its board, and its id there. */
export const CardOfTask = obj({ board: str({ min: 1, max: 200 }), task: str({ min: 1, max: 64 }) });
export type CardOfTask = Static<typeof CardOfTask>;
export const START_ARGS = {
	...START_ARGS_V1,
	card: opt(CardOfTask),
};
export const SubmitArgs = obj({
	/** The message of the commit on the target. */
	message: str({ min: 1, max: 4_000 }),
	/** What the person reads before they decide. */
	summary: str({ min: 1, max: 6_000 }),
	/** What only Main should know. Left out: nothing. */
	note: opt(str({ max: 6_000 })),
});
export const MergeRequestArgs = obj({
	feature: str({ min: 1, max: 200 }),
	title: str({ min: 1, max: 200 }),
	description: str({ max: 20_000 }),
});

/** The answer to an agent's call, as text for it to read. */
const TextAnswer = obj({ said: str() });

/**
 * A note: what an agent is told at the start of a run because it is new. `now` is the overview for Main, `changed` the
 * memory's lines that are new or different, `gone` the names of those deleted.
 */
export type Note = { readonly now: string; readonly changed: string[]; readonly gone: string[] };
/**
 * How a note is kept in the conversation. It is for the model alone: the chat draws nothing for it (`HiddenNote` in
 * `web.tsx`).
 */
export const NoteEntry = teamPlugin.entry<Note>("note");

export const TeamView = teamPlugin.view("team");

/** The team before a task could be for a card, for a page or a worker still running from then. */
const TeamKindV1 = teamPlugin.thing("team", {
	version: 1,
	make: { atLeast: editor, for: "people" },
	override: true,
	state: {
		main: union([SessionId, nul()]),
		settings: Settings,
		tasks: listOf(obj(TASK_V1)),
		memory: arr(MemoryLine),
		/** What the session that asks is in the team. */
		mine: SessionRole,
	},
	methods: {
		/** Answers Main's session, and makes it first when there is none. */
		open: method(obj({}), obj({ session: SessionId })),
		change: method(obj({ change: SettingsChangeV2 }), Settings),
		readMemories: method(obj({ slugs: arr(str(), { max: 150 }) }), arr(Memory)),
		forget: method(obj({ slug: str() }), nul()),
		/** Ends a task that won't land. Work that isn't on the target stays, in its worktree or on its git branch. */
		close: method(obj({ task: TaskId }), nul()),
		// From here on for the team's own agents. The server knows which of them calls, and refuses what isn't theirs to
		// do (`tasks/caller.ts`).
		remember: method(obj({ ops: arr(MemoryOp, { min: 1, max: 50 }) }), TextAnswer),
		configure: method(obj({ change: SettingsChangeV2 }), Settings),
		now: method(obj({}), TextAnswer),
		start: method(obj({ ...START_ARGS_V1, call: str() }), obj({ task: TaskId, target: str() })),
		waitFor: method(obj({ task: opt(TaskId), other: TaskId }), TextAnswer),
		conclude: method(obj({ task: opt(TaskId), note: str({ min: 1, max: 10_000 }) }), TextAnswer),
		submit: method(SubmitArgs, TextAnswer),
		verdict: method(obj({ commit: str({ min: 4, max: 64 }), findings: arr(Finding, { max: 100 }) }), TextAnswer),
		proposeMr: method(MergeRequestArgs, TextAnswer),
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

const TeamKindV2 = TeamKindV1.evolve((e) =>
	e.state("tasks", listOf(Task)).args("start", obj({ ...START_ARGS, call: str() })),
);
/**
 * The team as a kind of thing in Pi Roam: what can be read of it (`state`), what can be called (`methods`), and who may
 * do which (`ticks`, Pi Roam's word for rights that are given one by one). `server.ts` implements it.
 */
export const TeamKind = TeamKindV2.evolve((e) =>
	e.args("change", obj({ change: SettingsChange })).args("configure", obj({ change: SettingsChange })),
);
export type TeamId = IdOf<typeof TeamKind>;
export const TeamId = str<TeamId>();

/** All teams the person can see. The sidebar asks each which sessions are its own. */
export const AllTeams = teamPlugin.selection("all", {
	kinds: [TeamKind],
	depth: "below",
	sort: [{ by: "name", dir: "asc" }],
});
