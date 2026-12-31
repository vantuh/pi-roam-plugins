// How a person sees the two questions, the same in the chat and in the Inbox: the agent's words, what would change, and
// the two answers with room for a few words. Once it is answered, it says what was answered. The line above, which
// asks, is Pi Roam's own.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, type RequestFormProps, useMessages, useRequest } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { Guard } from "../../projects/wrap.tsx";
import { messages } from "../messages.ts";
import type { Answer, LandInput, MergeRequestInput } from "../questions.ts";
import { OpenChanges } from "./open-changes.tsx";
import styles from "./team.module.css";

type FormProps<I> = RequestFormProps<I, Answer>;

/** The question whether a task may land. */
export function LandForm(form: FormProps<LandInput>) {
	const { t } = useMessages(messages);
	const { summary, message, files, count, added, removed, checks, diff } = form.input;
	return (
		<Question form={form} yes={t("merge")}>
			<Markdown text={summary} />
			<div className={styles.facts}>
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
				{checks.length === 0 ? (
					<p className={styles.quiet}>{t("untested")}</p>
				) : (
					<details className={styles.fold} data-team-checks="">
						<summary>
							<span className={styles.added}>
								<span aria-hidden="true">✓ </span>
								{t("passed")}
							</span>
						</summary>
						<pre className={styles.pre}>{checks.join("\n")}</pre>
					</details>
				)}
				{form.status === "open" && form.session !== undefined ? (
					<Guard fallback={null} what="team: Open changes">
						<OpenChanges session={form.session} />
					</Guard>
				) : null}
			</div>
		</Question>
	);
}

/** The question whether a feature may be pushed and its merge request opened. */
export function MergeRequestForm(form: FormProps<MergeRequestInput>) {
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

/** What both questions share: what it is about, then the two answers and a note that goes along with either. */
function Question<I>({
	form,
	yes,
	children,
}: {
	readonly form: FormProps<I>;
	readonly yes: string;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { canAnswer, pending, failed, refreshing, draft, setDraft, answer, status } = form;
	const note = draft?.note ?? "";
	const sendAnswer = (isYes: boolean) => void answer({ yes: isYes, note: note.trim() });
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
						rows={1}
						value={note}
					/>
					<div className={styles.keys} data-team-keys="">
						<Button disabled={!canAnswer || pending} hierarchy="primary" onClick={() => sendAnswer(true)}>
							{yes}
						</Button>
						<Button disabled={!canAnswer || pending} hierarchy="secondary" onClick={() => sendAnswer(false)}>
							{t("notYet")}
						</Button>
					</div>
					<ErrorLine text={failed && canAnswer ? t("notSent") : undefined} />
				</>
			) : status === "resolved" ? (
				<GivenAnswer form={form} yes={yes} />
			) : null}
		</div>
	);
}

/**
 * What was answered, by whom and when. Pi Roam gives the form only the reader's own answer, so the rest is read from
 * the question itself, as Pi Roam's card does. The card's own line "Answered by …" is hidden once this one has the name
 * (`team.module.css`), or the name would stand there twice.
 */
function GivenAnswer<I>({ form, yes }: { readonly form: FormProps<I>; readonly yes: string }) {
	const { t } = useMessages(messages);
	const { shown, settled } = useRequest(form.request);
	const outcome = shown?.outcome?.kind === "resolved" ? shown.outcome : undefined;
	const given = form.mine ?? (outcome?.result as Answer | undefined);
	if (!given) return null;
	return (
		<>
			<p className={styles.given} data-team-given={given.yes ? "yes" : "no"}>
				<strong>
					{given.yes ? <span aria-hidden="true">✓ </span> : null}
					{given.yes ? yes : t("notYet")}
				</strong>
				{outcome && settled?.by ? (
					<span className={styles.quiet} data-team-given-by="">
						{" · "}
						{t("givenBy", settled.by.name, outcome.at)}
					</span>
				) : null}
			</p>
			{given.note === "" ? null : <p className={styles.said}>{given.note}</p>}
		</>
	);
}
