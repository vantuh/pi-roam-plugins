// The notes in Pi's store: their table, every query and every write. A write happens whole or not at all. No caller is
// checked here: that has to be done before (`server.ts`).

import {
	arr,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	method,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { MemoryId, Note, type NoteKind, NoteLine, NoteOps } from "./contract.ts";
import { applyNoteOps } from "./note-ops.ts";
import { memoryPlugin } from "./plugin.ts";

const Notes = memoryPlugin.table("notes", {
	version: 1,
	columns: { memory: MemoryId, slug: str(), kind: str<NoteKind>(), line: str(), body: str(), updated: EpochMs },
	key: ["memory", "slug"],
});

const OfMemory = obj({ memory: MemoryId });

export const MemoryStore = memoryPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		lines: queries(NoteLine, { ofMemory: OfMemory }),
		read: method(obj({ memory: MemoryId, slugs: arr(str()) }), arr(Note)),
		remember: method(obj({ memory: MemoryId, ops: NoteOps }), str()),
		/** Puts notes from elsewhere as they are, with their date. One that is here and as new stays. Safe to repeat. */
		take: method(obj({ memory: MemoryId, notes: arr(Note) })),
		clear: method(OfMemory),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(MemoryStore, (_params, self) => {
		const rows = self.table(Notes);
		// By the table's key, and so in the order of the slugs.
		const notesOf = (memory: MemoryId) =>
			query(Notes)
				.where((row) => eq(row.memory, memory))
				.orderBy((row) => row.slug);
		return {
			lines: self.queries(
				rows,
				{
					map: ({ slug, kind, line, updated }) => ({ slug, kind, line, updated }),
					reads: ["slug", "kind", "line", "updated"],
				},
				{ ofMemory: ({ memory }) => notesOf(memory) },
			),
			read: ({ memory, slugs }, ctx) =>
				self.tx(async (tx) => {
					const found: Note[] = [];
					for await (const { memory: _, ...note } of tx.rows(rows, notesOf(memory)))
						if (slugs.includes(note.slug)) found.push(note);
					return found;
				}, ctx),
			remember: ({ memory, ops }, ctx) =>
				self.tx(async (tx) => {
					const current = new Map<string, Note>();
					for await (const { memory: _, ...note } of tx.rows(rows, notesOf(memory))) current.set(note.slug, note);
					const { notes, said } = applyNoteOps(current, ops, epochNow());
					for (const slug of current.keys()) if (!notes.has(slug)) tx.delete(rows, { memory, slug });
					for (const [slug, note] of notes) if (current.get(slug) !== note) tx.put(rows, { memory, ...note });
					return said;
				}, ctx),
			take: ({ memory, notes }, ctx) =>
				self.tx(async (tx) => {
					for (const note of notes) {
						const here = await tx.get(rows, { memory, slug: note.slug });
						if (here === undefined || here.updated < note.updated) tx.put(rows, { memory, ...note });
					}
					return null;
				}, ctx),
			clear: ({ memory }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(rows, (row) => eq(row.memory, memory));
					return null;
				}, ctx),
		};
	});
}
