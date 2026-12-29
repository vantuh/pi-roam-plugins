// The rules for changing the project's memory: a list of changes is made whole, or not at all when one of them is
// wrong. After `memory.ts` of Ultimate's core (MIT, https://github.com/HazAT/ultimate).

import { type EpochMs, invalid } from "@earendil-works/pi-roam/v1";
import { MEMORY_LIMIT, type Memory, type MemoryOp } from "../contract.ts";

/** A memory's short name, such as `how-we-release`. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;

const badOp = (index: number, why: string) => invalid("args", `team: op ${index + 1}: ${why}`);

/**
 * The memories after the changes `ops`, and in words what was changed. An error with the first change that is wrong,
 * and then nothing is changed.
 */
export function applyMemoryOps(
	current: ReadonlyMap<string, Memory>,
	ops: readonly MemoryOp[],
	now: EpochMs,
): { readonly memories: ReadonlyMap<string, Memory>; readonly said: string } {
	const memories = new Map(current);
	const changes: string[] = [];
	for (const [index, { op, slug, ...given }] of ops.entries()) {
		if (!SLUG.test(slug)) throw badOp(index, `slug must be kebab-case, got ${JSON.stringify(slug)}`);
		if (given.line !== undefined && /[\r\n]/.test(given.line.trim())) throw badOp(index, "line must be one line");
		const existing = memories.get(slug);
		if (op === "add") {
			if (existing !== undefined) throw badOp(index, `${slug} exists; update it instead`);
			const { kind, line, body } = given;
			if (kind === undefined || line === undefined || body === undefined)
				throw badOp(index, "add needs kind, line and body");
			memories.set(slug, { slug, kind, line: line.trim(), body: body.trim(), updated: now });
		} else if (existing === undefined) throw badOp(index, `no memory ${slug}`);
		else if (op === "delete") memories.delete(slug);
		else memories.set(slug, { ...existing, ...given, updated: now });
		changes.push(`${op === "add" ? "added" : `${op}d`} ${slug}`);
	}
	if (memories.size > MEMORY_LIMIT)
		throw invalid("args", `team: ${memories.size} memories are more than ${MEMORY_LIMIT}; merge or delete some`);
	return { memories, said: `Memory: ${changes.join(", ")}.` };
}
