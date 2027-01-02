// What an edit's call says it changed, as rows of two sides, and its file and its error. The changes are Durable's display
// diff once done (`+12 text`, `-12 text`, ` 12 text`, a gap as ` ...`: context and removed lines numbered on the old side,
// added on the new), else the replacements the edit asked for (no numbers). A run of removed lines and the added lines
// after it pair up row by row.

import type { CardCall, ToolCall } from "@earendil-works/pi-roam/v1/web/transcript";

/**
 * One side of a row: its line number and that line's number in the file as the edit left it (none in a replacement),
 * its code, its index in its side's text, and its place where the two sides stand below each other.
 */
export type Cell = {
	readonly at?: number;
	readonly now?: number;
	readonly code: string;
	readonly index: number;
	readonly place: number;
};

/**
 * A row: a gap between hunks, or a line on either side (context on both, a change on one or both). `id`: its place among
 * the diff's rows, which never move.
 */
type Row = { readonly id: number } & (
	| { readonly kind: "gap" }
	| { readonly kind: "same" | "change"; readonly old?: Cell; readonly new?: Cell }
);

export type Diff = { readonly rows: readonly Row[]; readonly old: string; readonly new: string };

/**
 * An edit's changes: once done, Durable's display diff (`details.diff`); else the replacements it asked for; none
 * without either.
 */
export function changesOf(call: ToolCall): { readonly text: string; readonly diff: Diff } | undefined {
	const { details } = call;
	if (call.status === "done" && typeof details === "object" && details !== null && !Array.isArray(details)) {
		const { diff } = details;
		if (typeof diff === "string" && diff !== "") return { text: diff, diff: numbered(diff.split("\n")) };
	}
	const edits = editsOf(call);
	if (edits.length === 0) return undefined;
	const text = edits.map((each) => [`-${each.oldText}`, `+${each.newText}`].join("\n")).join("\n");
	return { text, diff: replacements(edits) };
}

/** Durable's display diff's line: its sign, its number right-aligned, a space, the code. */
const NUMBERED = /^([+\- ])( *)(\d+) (.*)$/s;

/** Durable's display diff read into rows. */
function numbered(lines: readonly string[]): Diff {
	const diff = new Builder();
	// Lines added less lines removed so far: an old line's number plus it is its number on the new side.
	let moved = 0;
	for (const line of lines) {
		const parts = NUMBERED.exec(line);
		if (parts === null) {
			diff.gap();
			continue;
		}
		const [, sign, , number, code] = parts as unknown as [string, string, string, string, string];
		const at = Number(number);
		if (sign === "-") {
			diff.remove(code, at, at + moved);
			moved--;
		} else if (sign === "+") {
			diff.add(code, at, at);
			moved++;
		} else diff.same(code, at, at + moved);
	}
	return diff.done();
}

/** An edit's replacements as rows, a gap between two. */
function replacements(edits: readonly Replacement[]): Diff {
	const diff = new Builder();
	edits.forEach((edit, index) => {
		if (index > 0) diff.gap();
		for (const line of edit.oldText.split("\n")) diff.remove(line);
		for (const line of edit.newText.split("\n")) diff.add(line);
	});
	return diff.done();
}

/** Rows made line by line: removed and added lines wait to pair up until the next context line or gap. */
class Builder {
	readonly #rows: Row[] = [];
	readonly #old: string[] = [];
	readonly #new: string[] = [];
	#removed: Cell[] = [];
	#added: Cell[] = [];

	remove(code: string, at?: number, now?: number): void {
		// A removal after additions starts a change of its own.
		if (this.#added.length > 0) this.#flush();
		this.#removed.push(this.#cell(this.#old, code, at, now));
	}

	add(code: string, at?: number, now?: number): void {
		this.#added.push(this.#cell(this.#new, code, at, now));
	}

	same(code: string, oldAt: number, newAt: number): void {
		this.#flush();
		this.#rows.push({
			id: this.#rows.length,
			kind: "same",
			old: this.#cell(this.#old, code, oldAt, newAt),
			new: this.#cell(this.#new, code, newAt, newAt),
		});
	}

	gap(): void {
		this.#flush();
		if (this.#rows.length > 0 && this.#rows.at(-1)?.kind !== "gap")
			this.#rows.push({ id: this.#rows.length, kind: "gap" });
	}

	done(): Diff {
		this.#flush();
		if (this.#rows.at(-1)?.kind === "gap") this.#rows.pop();
		return { rows: this.#rows, old: this.#old.join("\n"), new: this.#new.join("\n") };
	}

	#cell(side: string[], code: string, at: number | undefined, now: number | undefined): Cell {
		const cell = { code, index: side.push(code) - 1, place: 2 * this.#rows.length };
		return at === undefined || now === undefined ? cell : { ...cell, at, now };
	}

	#flush(): void {
		const count = Math.max(this.#removed.length, this.#added.length);
		for (let index = 0; index < count; index++) {
			const old = this.#removed[index];
			const added = this.#added[index];
			this.#rows.push({
				id: this.#rows.length,
				kind: "change",
				// Below each other, every removed line comes before every added one.
				...(old === undefined ? {} : { old: { ...old, place: old.place + index } }),
				...(added === undefined ? {} : { new: { ...added, place: added.place + count + index } }),
			});
		}
		this.#removed = [];
		this.#added = [];
	}
}

/** One replacement of an edit. */
type Replacement = { readonly oldText: string; readonly newText: string };

/** An edit's replacements as Durable reads its arguments: `edits` a list, one, or either as JSON text; then a single pair. */
function editsOf(call: ToolCall): readonly Replacement[] {
	if (call.args.kind !== "object") return [];
	const { edits, oldText, newText } = call.args.value;
	const given = typeof edits === "string" ? parsed(edits) : edits;
	const listed: readonly unknown[] = Array.isArray(given) ? given : given === undefined ? [] : [given];
	return [...listed, { oldText, newText }].flatMap((edit) => {
		if (typeof edit !== "object" || edit === null || Array.isArray(edit)) return [];
		const { oldText: before, newText: after } = edit as { readonly oldText?: unknown; readonly newText?: unknown };
		return typeof before === "string" && typeof after === "string" ? [{ oldText: before, newText: after }] : [];
	});
}

function parsed(text: string): unknown {
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return undefined;
	}
}

/** A failed call's error: its own output, else Durable's error words; none for any other call. */
export function errorText(call: ToolCall): string | undefined {
	if (call.status !== "error" && call.status !== "interrupted") return undefined;
	if (call.output !== "") return call.output;
	const errors = call.diagnostics.filter((each) => each.severity === "error").map((each) => each.message);
	return errors.length === 0 ? undefined : errors.join("\n");
}

/** The file an edit acts on: a settled script's call's by its subject, any other's by its `path` argument. */
export function targetOf(call: CardCall): string | undefined {
	const path =
		call.subject === undefined
			? call.args.kind === "object"
				? call.args.value.path
				: undefined
			: call.subject?.path;
	return typeof path === "string" && path !== "" ? path : undefined;
}
