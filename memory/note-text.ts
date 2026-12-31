// Notes as text: the limits as the tool `remember` names them, a note's line for agents, and a whole one for a person who
// copies it. After `memory.ts` of Ultimate's core (MIT, https://github.com/HazAT/ultimate).

import { BODY_LIMIT, LINE_LIMIT, NOTE_LIMIT, type Note, type NoteLine, SLUG_LIMIT } from "./contract.ts";

/** The limits in the words of the tool `remember`. The server refuses what is over them (`NoteOp` in `contract.ts`). */
export const NOTE_RULES = `slug kebab-case, at most ${SLUG_LIMIT} characters; line at most ${LINE_LIMIT} characters; body at most ${BODY_LIMIT}; at most ${NOTE_LIMIT} memories`;

/** A note as one line, without its text. This is how it stands in the instructions of every agent (the index). */
export const indexLine = ({ slug, kind, line, updated }: NoteLine): string =>
	`${slug} [${kind}]: ${line} (updated ${new Date(updated).toISOString().slice(0, 10)})`;

/** The notes' lines by slug, read back from a text that has them as `- ${indexLine(…)}`. */
export function indexFrom(text: string): Map<string, string> {
	const lines = new Map<string, string>();
	for (const line of text.split("\n")) {
		const [, slug] = /^- ([a-z0-9-]+) \[/.exec(line) ?? [];
		if (slug !== undefined) lines.set(slug, line.slice(2));
	}
	return lines;
}

/** A whole note as a person copies it. Several, joined by a line break, make one text. */
export const asMarkdown = (note: Note): string => `## ${indexLine(note)}\n\n${note.body}\n`;
