// The memory's page: a line for each note. The text of one is only read when somebody unfolds or copies it.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { announce, Button } from "@earendil-works/elanor-react";
import { ConfirmPopover, ErrorLine, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { MemoryKind, NoteLine } from "./contract.ts";
import styles from "./memory.module.css";
import { messages } from "./messages.ts";
import { asMarkdown } from "./note-text.ts";
import page from "./page.module.css";

type Props = ThingViewProps<typeof MemoryKind, readonly ["notes", "keeper"]>;
/** The methods for reading. Whoever sees the page has them. */
type ReadRights = NonNullable<Props["held"]["can"]["read"]>;
/** The methods for people who may edit; `undefined` for everybody else. */
type EditRights = Props["held"]["can"]["edit"];

export function MemoryScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const { notes, keeper } = held.data;
	const read = held.can.read!;
	const none = notes === null || notes.length === 0;
	return (
		<div className={page.page} data-memory-screen="">
			<div className={page.column}>
				{none ? (
					<p className={styles.quiet}>{keeper === null ? t("empty") : t("emptyFor", keeper.name)}</p>
				) : (
					<>
						<div className={styles.head}>
							<CopyButton label={t("copyAll")} read={read} slugs={notes.map(({ slug }) => slug)} />
						</div>
						<ul className={styles.list}>
							{notes.map((line) => (
								<NoteItem edit={held.can.edit} key={line.slug} note={line} read={read} />
							))}
						</ul>
					</>
				)}
			</div>
		</div>
	);
}

/** One note: its line, and once that is pressed its text and what can be done with it. */
function NoteItem({
	note: { slug, kind, line, updated },
	read,
	edit,
}: {
	readonly note: NoteLine;
	readonly read: ReadRights;
	readonly edit: EditRights;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	return (
		<li className={styles.note} data-memory-note={slug}>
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
					<NoteText read={read} slug={slug} updated={updated} />
					<div className={styles.acts}>
						<span className={styles.quiet}>{t("changedAt", updated)}</span>
						<CopyButton label={t("copyNote")} read={read} slugs={[slug]} />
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
 * A note's text. It is read when it is unfolded, and again when an agent has changed it (`updated`); until the new one is
 * there, the old one stays.
 */
function NoteText({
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
		void overlap((ctx) => read.readNotes({ slugs: [slug] }, ctx)).then((result) => {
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

/** A button that copies whole notes as Markdown. */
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
				.readNotes({ slugs }, ctx)
				.then((notes) => new Blob([notes.map(asMarkdown).join("\n")], { type: "text/plain" }));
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
