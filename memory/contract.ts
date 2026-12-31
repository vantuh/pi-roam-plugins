// A project's memory as everybody else sees it: the shapes of its notes, and `MemoryKind`, the list of what pages and
// agents can read and call. There is one memory per project (an `override` kind: one per place), made with + New.
// Server, worker and page all import this file, and `../team` does, so it holds only data.

import {
	arr,
	EpochMs,
	editor,
	type IdOf,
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
import { messages } from "./messages.ts";
import { memoryPlugin } from "./plugin.ts";

/** What a note is. Agents call one "a memory", as its tools do. */
export const NoteKind = oneOf("decision", "fact", "lesson");
export type NoteKind = Static<typeof NoteKind>;
const LINE_FIELDS = { slug: str(), kind: NoteKind, line: str(), updated: EpochMs };
/** A note without its text: this is all that lists carry, as every agent and page holds them. */
export const NoteLine = obj(LINE_FIELDS);
export type NoteLine = Static<typeof NoteLine>;
export const Note = obj({ ...LINE_FIELDS, body: str() });
export type Note = Static<typeof Note>;

/** The most notes a project can have. */
export const NOTE_LIMIT = 150;
/** The most that are read at once: a full memory can have been given as many again from elsewhere (`keepers.ts`). */
export const READ_LIMIT = 2 * NOTE_LIMIT;
/** The most characters of a note's short name, of its line, and of its text. */
export const SLUG_LIMIT = 48;
export const LINE_LIMIT = 160;
export const BODY_LIMIT = 2_500;
/** One change of the memory. */
export const NoteOp = obj({
	op: oneOf("add", "update", "delete"),
	slug: str({ min: 1, max: SLUG_LIMIT }),
	kind: opt(NoteKind),
	line: opt(str({ min: 1, max: LINE_LIMIT })),
	body: opt(str({ min: 1, max: BODY_LIMIT })),
});
export type NoteOp = Static<typeof NoteOp>;
export const NoteOps = arr(NoteOp, { min: 1, max: 50 });

/** The one session of a project whose agent writes its memory, and what people call it. */
export const Keeper = obj({ session: SessionId, name: str() });
export type Keeper = Static<typeof Keeper>;

/** What changed in the memory, as an agent is told of it: lines that are new or different, and the names of those gone. */
export type Changes = { readonly changed: string[]; readonly gone: string[] };
/** How that is kept in the conversation. It is for the model alone: the chat draws nothing for it (`hidden-note.tsx`). */
export const ChangesEntry = memoryPlugin.entry<Changes>("changes");

export const MemoryView = memoryPlugin.view("memory");

export const MemoryKind = memoryPlugin.thing("memory", {
	version: 1,
	make: { atLeast: editor, for: "people" },
	override: true,
	state: {
		/** `null` to the agents of places below the project: the memory comes down to them, but isn't theirs. */
		notes: union([arr(NoteLine), nul()]),
		/** `null`: the agent of every session of the project writes. */
		keeper: union([Keeper, nul()]),
	},
	methods: {
		readNotes: method(obj({ slugs: arr(str(), { max: READ_LIMIT }) }), arr(Note)),
		forget: method(obj({ slug: str() }), nul()),
		/** For the project's agents: the server knows which session calls, and refuses who may not write. */
		remember: method(obj({ ops: NoteOps }), obj({ said: str() })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["notes", "keeper", "readNotes"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), for: "people", gives: ["read", "forget"], atLeast: editor },
		work: { label: messages.message("tickWork"), for: "agents", gives: ["read", "remember"], atLeast: participant },
	},
	/** The notes it begins with, where the project had some before (`keepers.ts`). */
	input: obj({
		notes: opt(
			arr(
				obj({
					slug: str({ min: 1, max: SLUG_LIMIT }),
					kind: NoteKind,
					line: str({ max: LINE_LIMIT }),
					body: str({ max: BODY_LIMIT }),
					updated: EpochMs,
				}),
				{ max: NOTE_LIMIT },
			),
		),
	}),
});
export type MemoryId = IdOf<typeof MemoryKind>;
export const MemoryId = str<MemoryId>();
