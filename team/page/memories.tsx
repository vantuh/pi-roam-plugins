// The Team page's memory: a line for each thing Main remembers. The text of a memory is only read when somebody unfolds
// or copies it.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { announce, Button } from "@earendil-works/elanor-react";
import { ConfirmPopover, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { MemoryLine } from "../contract.ts";
import { asMarkdown } from "../memory-text.ts";
import { messages } from "../messages.ts";
import { type EditRights, Part, type TeamViewProps } from "./part.tsx";
import styles from "./team.module.css";

/** The methods for reading. Whoever sees the page has them. */
type ReadRights = NonNullable<TeamViewProps["held"]["can"]["read"]>;

export function Memories({
	memory,
	read,
	edit,
}: {
	readonly memory: readonly MemoryLine[];
	readonly read: ReadRights;
	readonly edit: EditRights;
}) {
	const { t } = useMessages(messages);
	const slugs = memory.map(({ slug }) => slug);
	return (
		<Part
			end={memory.length === 0 ? null : <CopyButton label={t("copyAll")} read={read} slugs={slugs} />}
			title={t("memory")}
		>
			{memory.length === 0 ? <p className={styles.quiet}>{t("noMemory")}</p> : null}
			<ul className={styles.list}>
				{memory.map((line) => (
					<MemoryItem edit={edit} key={line.slug} memory={line} read={read} />
				))}
			</ul>
		</Part>
	);
}

/** One memory: its line, and once that is pressed its text and what can be done with it. */
function MemoryItem({
	memory: { slug, kind, line, updated },
	read,
	edit,
}: {
	readonly memory: MemoryLine;
	readonly read: ReadRights;
	readonly edit: EditRights;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	return (
		<li className={styles.memory} data-team-memory={slug}>
			<button aria-expanded={open} className={styles.unfold} onClick={() => setOpen(!open)} type="button">
				<span className={styles.words}>
					<span>{line}</span>
					<span className={styles.quiet}>
						{kind} · {slug}
					</span>
				</span>
			</button>
			{open ? (
				<div className={styles.unfolded}>
					<MemoryText read={read} slug={slug} updated={updated} />
					<div className={styles.acts}>
						<span className={styles.quiet}>{t("changedAt", updated)}</span>
						<CopyButton label={t("copyMemory")} read={read} slugs={[slug]} />
						{edit === undefined ? null : (
							<ConfirmPopover
								act={t("forget")}
								onConfirm={async (ctx) => void (await edit.forget({ slug }, ctx))}
								text={line}
								title={t("forget")}
								trigger={<Button hierarchy="tertiary">{t("forget")}</Button>}
							/>
						)}
					</div>
				</div>
			) : null}
		</li>
	);
}

/**
 * A memory's text. It is read when it is unfolded, and again when Main has changed it (`updated`); until the new one is
 * there, the old one stays.
 */
function MemoryText({
	slug,
	updated,
	read,
}: {
	readonly slug: string;
	readonly updated: number;
	readonly read: ReadRights;
}) {
	const { overlap, error } = useAction();
	const [body, setBody] = useState("");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `updated` says that there is another text to read.
	useEffect(() => {
		let outdated = false;
		void overlap((ctx) => read.readMemories({ slugs: [slug] }, ctx)).then((result) => {
			if (!outdated && result.kind === "done") setBody(result.value[0]?.body ?? "");
		});
		return () => {
			outdated = true;
		};
	}, [overlap, read, slug, updated]);
	return (
		<div className={styles.text}>
			<Markdown components={imageLinks} text={body} />
			<ErrorLine text={error} />
		</div>
	);
}

/** How long a button says that it copied, in milliseconds. */
const COPIED_MS = 2_000;

/** A button that copies whole memories as Markdown. */
function CopyButton({
	slugs,
	label,
	read,
}: {
	readonly slugs: string[];
	readonly label: string;
	readonly read: ReadRights;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = async (button: Element) => {
		setCopied(false);
		const done = await action.run((ctx) => {
			const text = read
				.readMemories({ slugs }, ctx)
				.then((memories) => new Blob([memories.map(asMarkdown).join("\n")], { type: "text/plain" }));
			// A browser lets a page copy only right after a press. The text still has to be read from the server, so the
			// clipboard is given the promise of it at once.
			return navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
		});
		if (done.kind !== "done") return;
		setCopied(true);
		announce(t("copied"), button);
	};
	return (
		<>
			<Button hierarchy="tertiary" onClick={(event) => void copy(event.currentTarget)} pending={action.pending}>
				{copied ? t("copied") : label}
			</Button>
			<ErrorLine text={action.error} />
		</>
	);
}
