// The project memory's rules: a batch that applies whole or not at all, and the texts agents read. After `memory.ts` of
// Ultimate's core (MIT, https://github.com/HazAT/ultimate).

import { type EpochMs, invalid } from "@earendil-works/pi-roam/v1";
import type { Memory, MemoryLine, MemoryOp } from "../contract.ts";

export const MEMORY_LIMIT = 150;
const SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** The limits, as the `remember` tool says them. */
export const MEMORY_RULES = `slug kebab-case, at most 48 characters; line at most 120 characters; body at most 2,000; at most ${MEMORY_LIMIT} memories`;

const refused = (index: number, why: string) => invalid("args", `team: op ${index + 1}: ${why}`);

/** `current` after `ops`, and what they did in words; any bad op throws, changing nothing. */
export function applied(
	current: ReadonlyMap<string, Memory>,
	ops: readonly MemoryOp[],
	now: EpochMs,
): { readonly memories: ReadonlyMap<string, Memory>; readonly said: string } {
	const memories = new Map(current);
	const said: string[] = [];
	for (const [index, { op, slug, ...given }] of ops.entries()) {
		if (!SLUG.test(slug)) throw refused(index, `slug must be kebab-case, got ${JSON.stringify(slug)}`);
		if (given.line !== undefined && /[\r\n]/.test(given.line.trim())) throw refused(index, "line must be one line");
		const before = memories.get(slug);
		if (op === "add") {
			if (before !== undefined) throw refused(index, `${slug} exists; update it instead`);
			const { kind, line, body } = given;
			if (kind === undefined || line === undefined || body === undefined)
				throw refused(index, "add needs kind, line and body");
			memories.set(slug, { slug, kind, line: line.trim(), body: body.trim(), updated: now });
		} else if (before === undefined) throw refused(index, `no memory ${slug}`);
		else if (op === "delete") memories.delete(slug);
		else memories.set(slug, { ...before, ...given, updated: now });
		said.push(`${op === "add" ? "added" : `${op}d`} ${slug}`);
	}
	if (memories.size > MEMORY_LIMIT)
		throw invalid("args", `team: ${memories.size} memories are more than ${MEMORY_LIMIT}; merge or delete some`);
	return { memories, said: `Memory: ${said.join(", ")}.` };
}

/** A memory's index line. */
export const indexLine = ({ slug, kind, line, updated }: MemoryLine): string =>
	`${slug} [${kind}]: ${line} (updated ${new Date(updated).toISOString().slice(0, 10)})`;

/** A memory whole, as a person copies it; several, joined by a line break, are one text. */
export const asMarkdown = (memory: Memory): string => `## ${indexLine(memory)}\n\n${memory.body}\n`;
