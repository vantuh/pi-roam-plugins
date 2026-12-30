// An edit's step: its Changes side by side, then its error. Durable's display diff once done (`+12 text`, `-12 text`,
// ` 12 text`, a gap as ` ...`: context and removed lines numbered on the old side, added on the new), else the
// replacements the edit asked for (no numbers). A run of removed lines and the added lines after it pair up row by row;
// each side is colored in the file's language as one text, so a string or comment opening on one side never colors the
// other.

import { Button, CopyButton, HighlightedCode } from "@earendil-works/elanor-react";
import { messages } from "@earendil-works/pi-roam/v1/tools";
import {
	type CodeColors,
	codeLanguage,
	ExpandLessIcon,
	ExpandMoreIcon,
	useCodeColors,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { FileLinks, useFileLink } from "@earendil-works/pi-roam/v1/web/files";
import type { CardCall, ToolCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { type CSSProperties, type ReactNode, useState } from "react";
import styles from "./side-diff.module.css";

/** The rows a closed block shows. */
const SHOWN = 12;

/**
 * One side of a row: its line number and that line's number in the file as the edit left it (none in a replacement),
 * its code, its index in its side's text, and its place where the two sides stand below each other.
 */
type Cell = {
	readonly at?: number;
	readonly now?: number;
	readonly code: string;
	readonly index: number;
	readonly place: number;
};

/** A row: a gap between hunks, or a line on either side (context on both, a change on one or both). */
/** `id`: its place among the diff's rows, which never move. */
type Row = { readonly id: number } & (
	| { readonly kind: "gap" }
	| { readonly kind: "same" | "change"; readonly old?: Cell; readonly new?: Cell }
);

type Diff = { readonly rows: readonly Row[]; readonly old: string; readonly new: string };

/** edit's step: its changes side by side, then its error. */
export function EditDetail({ call }: { readonly call: ToolCall }) {
	const { t } = useMessages(messages);
	const file = targetOf(call);
	const changes = changesOf(call);
	const error = errorText(call);
	return (
		<FileLinks session={call.session}>
			{changes === undefined ? null : (
				<SideBySide label={t("changes")} copy={changes.text} diff={changes.diff} file={file} />
			)}
			{error === undefined ? null : (
				<section className={styles.section}>
					<span className={styles.head}>
						<span className={styles.label} data-negative="">
							{t("error")}
						</span>
					</span>
					<pre className={styles.error}>{error}</pre>
				</section>
			)}
		</FileLinks>
	);
}

function SideBySide(props: {
	readonly label: string;
	readonly copy: string;
	readonly diff: Diff;
	readonly file: string | undefined;
}) {
	const { label, copy, diff, file } = props;
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const language = file === undefined ? undefined : codeLanguage(file);
	const old = useCodeColors(diff.old, language, everything(diff.old));
	const added = useCodeColors(diff.new, language, everything(diff.new));
	const cut = diff.rows.length > SHOWN;
	const rows = open || !cut ? diff.rows : diff.rows.slice(0, SHOWN);
	return (
		<section className={styles.section}>
			<span className={styles.head}>
				<span className={styles.label}>{label}</span>
				<CopyButton value={copy} aria-label={t("copy")} density="compact" />
			</span>
			<div className={styles.grid} data-cut={cut && !open ? "" : undefined}>
				{rows.flatMap((row) =>
					row.kind === "gap"
						? [
								<div
									key={`${row.id}g`}
									className={styles.gap}
									style={{ "--place": 2 * row.id } as CSSProperties}
								>
									⋯
								</div>,
							]
						: [
								<Side key={`${row.id}o`} cell={row.old} side="old" row={row.kind} colors={old} file={file} />,
								<Side key={`${row.id}n`} cell={row.new} side="new" row={row.kind} colors={added} file={file} />,
							],
				)}
			</div>
			{cut ? (
				<Button
					className={styles.toggle}
					hierarchy="tertiary"
					density="compact"
					iconEnd={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
					aria-expanded={open}
					onClick={() => setOpen(!open)}
				>
					{open ? t("showFirstLines", SHOWN) : t("showAllLines", diff.rows.length)}
				</Button>
			) : null}
		</section>
	);
}

/** One side of a row: its number and code, or an empty filler where the other side's change has no partner. */
function Side(props: {
	readonly cell: Cell | undefined;
	readonly side: "old" | "new";
	readonly row: "same" | "change";
	readonly colors: CodeColors;
	readonly file: string | undefined;
}) {
	const { cell, side, row, colors, file } = props;
	const state = cell === undefined ? "empty" : row === "same" ? "same" : side === "old" ? "remove" : "add";
	const tokens = cell === undefined ? undefined : colors.lines[cell.index - colors.from];
	const place = { "--place": cell?.place } as CSSProperties;
	return (
		<>
			<span className={styles.number} data-diff={state} data-side={side} style={place}>
				{cell?.at === undefined ? null : file === undefined ? (
					cell.at
				) : (
					<LineLink at={cell.at} file={file} now={cell.now ?? cell.at} />
				)}
			</span>
			<code className={styles.code} data-diff={state} data-side={side} style={place}>
				{cell === undefined ? null : tokens === undefined ? cell.code : <HighlightedCode lines={[tokens]} />}
			</code>
		</>
	);
}

/** Line `at` of its side, a link opening `file` where that line is `now`, once the file links. */
function LineLink(props: { readonly at: number; readonly now: number; readonly file: string }): ReactNode {
	const { at, now, file } = props;
	const open = useFileLink(file);
	if (open === undefined) return at;
	return (
		<button
			className={styles.lineLink}
			data-vantuh-line={at}
			type="button"
			onClick={(event) => open(now, event.currentTarget)}
		>
			{at}
		</button>
	);
}

/** Every line of `code`, as `useCodeColors` takes what to color. */
function everything(code: string) {
	return { from: 0, to: code.split("\n").length };
}

/**
 * An edit's changes: once done, Durable's display diff (`details.diff`); else the replacements it asked for; none
 * without either.
 */
function changesOf(call: ToolCall): { readonly text: string; readonly diff: Diff } | undefined {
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
function errorText(call: ToolCall): string | undefined {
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
