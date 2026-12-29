// The Team page's memory: a line for each thing Main remembers, whose text is read when it is unfolded or copied.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { announce, Button } from "@earendil-works/elanor-react";
import { ConfirmPopover, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { MemoryLine } from "../contract.ts";
import { asMarkdown } from "../memory-text.ts";
import { messages } from "../messages.ts";
import { type Edit, Part, type Props } from "./part.tsx";
import styles from "./team.module.css";

/** Whoever sees the page can read. */
type Reader = NonNullable<Props["held"]["can"]["read"]>;

export function Memories({
	memory,
	read,
	edit,
}: {
	readonly memory: readonly MemoryLine[];
	readonly read: Reader;
	readonly edit: Edit;
}) {
	const { t } = useMessages(messages);
	const slugs = memory.map(({ slug }) => slug);
	return (
		<Part
			end={memory.length === 0 ? null : <Copy label={t("copyAll")} read={read} slugs={slugs} />}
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

/** A memory's line; a press unfolds its text below it, and what can be done with it. */
function MemoryItem({
	memory: { slug, kind, line, updated },
	read,
	edit,
}: {
	readonly memory: MemoryLine;
	readonly read: Reader;
	readonly edit: Edit;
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
						<Copy label={t("copyMemory")} read={read} slugs={[slug]} />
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

/** The whole text, read when it shows and again when Main changes it (`updated`); until then the one before stays. */
function MemoryText({
	slug,
	updated,
	read,
}: {
	readonly slug: string;
	readonly updated: number;
	readonly read: Reader;
}) {
	const { overlap, error } = useAction();
	const [body, setBody] = useState("");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `updated` says that there is another text to read.
	useEffect(() => {
		let old = false;
		void overlap((ctx) => read.readMemories({ slugs: [slug] }, ctx)).then((result) => {
			if (!old && result.kind === "done") setBody(result.value[0]?.body ?? "");
		});
		return () => {
			old = true;
		};
	}, [overlap, read, slug, updated]);
	return (
		<div className={styles.text}>
			<Markdown components={imageLinks} text={body} />
			<ErrorLine text={error} />
		</div>
	);
}

/** How long a button says that it copied. */
const COPIED_MS = 2_000;

/** Copies the memories `slugs` as Markdown, whole. */
function Copy({ slugs, label, read }: { readonly slugs: string[]; readonly label: string; readonly read: Reader }) {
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
			// Handed over as a promise: a browser forgets the press while the text is on its way.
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
