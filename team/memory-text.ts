// The project's memory as text: the limits as the tool `remember` names them, a memory's line for agents, and a whole
// one for a person who copies it. It isn't in `store/`, as worker and page need it too. After `memory.ts` of Ultimate's
// core (MIT, https://github.com/HazAT/ultimate).

import { BODY_LIMIT, LINE_LIMIT, MEMORY_LIMIT, type Memory, type MemoryLine } from "./contract.ts";

/** The limits in the words of the tool `remember`. The server refuses what is over them (`MemoryOp` in `contract.ts`). */
export const MEMORY_RULES = `slug kebab-case, at most 48 characters; line at most ${LINE_LIMIT} characters; body at most ${BODY_LIMIT}; at most ${MEMORY_LIMIT} memories`;

/** A memory as one line, without its text. This is how it stands in the instructions of every agent (the index). */
export const indexLine = ({ slug, kind, line, updated }: MemoryLine): string =>
	`${slug} [${kind}]: ${line} (updated ${new Date(updated).toISOString().slice(0, 10)})`;

/** A whole memory as a person copies it. Several, joined by a line break, make one text. */
export const asMarkdown = (memory: Memory): string => `## ${indexLine(memory)}\n\n${memory.body}\n`;
