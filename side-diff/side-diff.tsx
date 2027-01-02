// An edit's step as it is drawn: its Changes side by side (`changes.ts`), then its error. Each side is colored in the
// file's language as one text, so a string or comment opening on one side never colors the other.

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
import type { ToolCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { type CSSProperties, type ReactNode, useState } from "react";
import { type Cell, changesOf, type Diff, errorText, targetOf } from "./changes.ts";
import styles from "./side-diff.module.css";

/** The rows a closed block shows. */
const SHOWN = 12;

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
