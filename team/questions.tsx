// The two questions as a person reads them, the same in the chat and in the Inbox, below Pi Roam's line that asks: the
// agent's words, what changes, and Merge or Not yet with a word on why.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, TextArea } from "@earendil-works/elanor-react";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { messages } from "./messages.ts";
import type { Answer, LandInput, MrInput } from "./requests.ts";
import styles from "./team.module.css";

type Props<I> = RequestFormProps<I, Answer>;

export function LandForm(form: Props<LandInput>) {
	const { t } = useMessages(messages);
	const { summary, message, files, count, added, removed, checks, diff } = form.input;
	return (
		<Question form={form} yes={t("merge")}>
			<Markdown text={summary} />
			<details className={styles.fold}>
				<summary>
					{t("files", count)} <span className={styles.added}>+{added}</span>{" "}
					<span className={styles.removed}>−{removed}</span>
				</summary>
				<ul className={styles.files}>
					{files.map((file) => (
						<li key={file.path}>
							<code>{file.path}</code> <span className={styles.added}>+{file.added}</span>{" "}
							<span className={styles.removed}>−{file.removed}</span>
						</li>
					))}
					{count > files.length ? <li>{t("moreFiles", count - files.length)}</li> : null}
				</ul>
				<p className={styles.quiet}>{t("commitMessage")}</p>
				<pre className={styles.pre}>{message}</pre>
				<p className={styles.quiet}>{t("diff")}</p>
				<pre className={styles.pre}>{diff}</pre>
			</details>
			<p className={styles.quiet}>{checks.length === 0 ? t("untested") : `${t("passed")}: ${checks.join("; ")}`}</p>
		</Question>
	);
}

export function MrForm(form: Props<MrInput>) {
	const { t } = useMessages(messages);
	const { title, description, commits } = form.input;
	return (
		<Question form={form} yes={t("mrMake")}>
			<strong>{title}</strong>
			<Markdown text={description} />
			<ul className={styles.files}>
				{commits.map((subject, at) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: two commits may have one subject, and a row holds no state.
					<li key={at}>{subject}</li>
				))}
			</ul>
		</Question>
	);
}

/** The frame of both: what it is about, and the two answers with a note that goes along with either. */
function Question<I>({
	form,
	yes,
	children,
}: {
	readonly form: Props<I>;
	readonly yes: string;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { canAnswer, pending, refreshing, draft, setDraft, answer, status, mine } = form;
	const note = draft?.note ?? "";
	const give = (yes: boolean) => void answer({ yes, note: note.trim() });
	return (
		<div className={styles.question} data-team-question="">
			{children}
			{status === "open" && (canAnswer || refreshing) ? (
				<>
					<TextArea
						aria-label={t("notYetWhy")}
						className={styles.note}
						onChange={(event) => setDraft({ yes: false, note: event.currentTarget.value })}
						placeholder={t("notYetWhy")}
						value={note}
					/>
					<div className={styles.keys}>
						<Button disabled={!canAnswer || pending} hierarchy="primary" onClick={() => give(true)}>
							{yes}
						</Button>
						<Button disabled={!canAnswer || pending} hierarchy="secondary" onClick={() => give(false)}>
							{t("notYet")}
						</Button>
					</div>
				</>
			) : mine ? (
				<p className={styles.quiet}>
					{mine.yes ? yes : t("notYet")}
					{mine.note === "" ? "" : `: ${mine.note}`}
				</p>
			) : null}
		</div>
	);
}
