// The project memory as text: its limits for the `remember` tool, a memory's line for agents, a whole one for a person who
// copies it. Apart from `store/`, as worker and page use it. After `memory.ts` of Ultimate's core (MIT,
// https://github.com/HazAT/ultimate).

import { MEMORY_LIMIT, type Memory, type MemoryLine } from "./contract.ts";

/** The limits, as the `remember` tool says them. */
export const MEMORY_RULES = `slug kebab-case, at most 48 characters; line at most 120 characters; body at most 2,000; at most ${MEMORY_LIMIT} memories`;

/** A memory's index line. */
export const indexLine = ({ slug, kind, line, updated }: MemoryLine): string =>
	`${slug} [${kind}]: ${line} (updated ${new Date(updated).toISOString().slice(0, 10)})`;

/** A memory whole, as a person copies it; several, joined by a line break, are one text. */
export const asMarkdown = (memory: Memory): string => `## ${indexLine(memory)}\n\n${memory.body}\n`;
