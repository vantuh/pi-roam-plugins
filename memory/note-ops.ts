// The rules for changing a project's memory: a list of changes is made whole, or not at all when one of them is wrong.
// After `memory.ts` of Ultimate's core (MIT, https://github.com/HazAT/ultimate).

import { type EpochMs, invalid } from "@earendil-works/pi-roam/v1";
import { NOTE_LIMIT, type Note, type NoteOp } from "./contract.ts";

/** A note's short name, such as `how-we-release`. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;

const badOp = (index: number, why: string) => invalid("args", `memory: op ${index + 1}: ${why}`);

/**
 * The notes after the changes `ops`, and in words what was changed. An error with the first change that is wrong, and
 * then nothing is changed.
 */
export function applyNoteOps(
	current: ReadonlyMap<string, Note>,
	ops: readonly NoteOp[],
	now: EpochMs,
): { readonly notes: ReadonlyMap<string, Note>; readonly said: string } {
	const notes = new Map(current);
	const changes: string[] = [];
	for (const [index, { op, slug, ...given }] of ops.entries()) {
		if (!SLUG.test(slug)) throw badOp(index, `slug must be kebab-case, got ${JSON.stringify(slug)}`);
		if (given.line !== undefined && /[\r\n]/.test(given.line.trim())) throw badOp(index, "line must be one line");
		const existing = notes.get(slug);
		if (op === "add") {
			if (existing !== undefined) throw badOp(index, `${slug} exists; update it instead`);
			const { kind, line, body } = given;
			if (kind === undefined || line === undefined || body === undefined)
				throw badOp(index, "add needs kind, line and body");
			notes.set(slug, { slug, kind, line: line.trim(), body: body.trim(), updated: now });
		} else if (existing === undefined) throw badOp(index, `no memory ${slug}`);
		else if (op === "delete") notes.delete(slug);
		else notes.set(slug, { ...existing, ...given, updated: now });
		changes.push(`${op === "add" ? "added" : `${op}d`} ${slug}`);
	}
	// Over the limit already, by notes from elsewhere (`take` in `store.ts`), it can still be changed and made smaller.
	if (notes.size > NOTE_LIMIT && notes.size > current.size)
		throw invalid("args", `memory: ${notes.size} memories are more than ${NOTE_LIMIT}; merge or delete some`);
	return { notes, said: `Memory: ${changes.join(", ")}.` };
}
