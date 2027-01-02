// An open task: its title (saved on Enter or leaving the field), its description (rendered until it is pressed to be
// written, saved with Save) and its files; beside them `task-facts.tsx`. What is written and not saved yet waits in
// `unsaved.tsx`. The sheet around it has the head.

import { Markdown, type MarkdownTasks } from "@earendil-works/elanor-markdown/react";
import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { EditIcon, ErrorLine, type Target, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import type { Dispatch, Write } from "../board/held.ts";
import { WorkSign } from "../board/work.tsx";
import type { Attachment, Task } from "../contract.ts";
import { messages } from "../messages.ts";
import type { TakerShown } from "../takers.web.ts";
import type { Reads } from "../transfer.ts";
import { AttachButton, Attachments } from "./attached-files.tsx";
import { isEnter, saves, titled } from "./fields.tsx";
import { FieldMic } from "./mic.tsx";
import styles from "./task.module.css";
import { TaskFacts } from "./task-facts.tsx";
import { type Drafts, useSaving } from "./unsaved.tsx";

/** A rendered description's task items show as written: a tick there would be the page's alone, saved nowhere. */
const AS_WRITTEN: MarkdownTasks = { ticked: new Map(), onChange: () => {} };

export function TaskDetails({
	task,
	attachments,
	attachError,
	board,
	target,
	write,
	dispatch,
	taker,
	drafts,
	onFiles,
	onClose,
}: {
	readonly task: Task;
	readonly attachments: readonly Attachment[];
	/** Why the last file couldn't be attached. */
	readonly attachError: string | undefined;
	readonly board: Reads | undefined;
	/** The board, for the task's link. */
	readonly target: Target;
	readonly write: Write | undefined;
	readonly dispatch: Dispatch | undefined;
	/** Who takes the cards here in place of a session of their own; `null`: nobody. */
	readonly taker: TakerShown | null;
	readonly drafts: Drafts;
	readonly onFiles: ((files: readonly File[]) => void) | undefined;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const draft = drafts.of(task.task);
	const title = draft?.title ?? null;
	const description = draft?.description ?? null;
	const descriptionField = useRef<HTMLTextAreaElement>(null);
	const [editing, setEditing] = useState(false);
	const writing = write !== undefined && (editing || description !== null || task.description === "");
	// Each its own act, beside the task's others: leaving the title by pressing Save saves both.
	const titling = useSaving(
		write,
		{ read: () => drafts.of(task.task)?.title ?? null, put: (title) => drafts.put(task, { title }) },
		async (write, { text, from }, ctx) => {
			const next = titled(text);
			await write.update({ task: task.task, title: next, was: from }, ctx);
			return next;
		},
	);
	const saving = useSaving(
		write,
		{
			read: () => drafts.of(task.task)?.description ?? null,
			put: (description) => drafts.put(task, { description }),
		},
		async (write, { text, from }, ctx) =>
			(await write.describe({ task: task.task, markdown: text, version: from }, ctx)).version,
	);
	/** Leaving the title saves it, but never over another's: that takes Enter, once it was said. */
	const leaveTitle = () => {
		if (title?.told !== true) void titling.save();
	};
	// A sheet closed by Escape, a swipe or Back takes the field away without leaving it first: its title is saved all the
	// same. An empty one is none to keep.
	const leave = useRef(() => {});
	useEffect(() => {
		leave.current = () => {
			if (title?.text.trim() === "") drafts.put(task, { title: null });
			else leaveTitle();
		};
	});
	useEffect(() => () => leave.current(), []);
	const saveDescription = async () => {
		if (await saving.save()) setEditing(false);
	};
	return (
		<aside
			aria-label={task.title}
			className={styles.details}
			data-kanban-details={task.task}
			onKeyDown={(event) => {
				if (saves(event)) void saveDescription();
			}}
		>
			<div className={styles.heading}>
				<Input
					aria-label={t("title")}
					disabled={write === undefined}
					onBlur={leaveTitle}
					onChange={(event) => {
						const text = event.currentTarget.value;
						const { from = task.title, told = false } = drafts.of(task.task)?.title ?? {};
						drafts.put(task, {
							title: text === task.title && !titling.action.pending ? null : { text, from, told },
						});
					}}
					onKeyDown={(event) => {
						if (isEnter(event)) void titling.save();
					}}
					value={title?.text ?? task.title}
				/>
				<WorkSign task={task} taker={taker} />
			</div>
			<div className={styles.parts}>
				<TaskFacts
					action={action}
					dispatch={dispatch}
					drafts={drafts}
					onClose={onClose}
					taker={taker}
					target={target}
					task={task}
					write={write}
				/>
				{writing ? (
					<TextArea
						aria-label={t("description")}
						autoFocus={editing}
						className={styles.text}
						onChange={(event) => {
							const text = event.currentTarget.value;
							const { from = task.version, told = false } = drafts.of(task.task)?.description ?? {};
							drafts.put(task, {
								description: text === task.description && !saving.action.pending ? null : { text, from, told },
							});
						}}
						placeholder={t("noDescription")}
						ref={descriptionField}
						value={description?.text ?? task.description}
					/>
				) : (
					// biome-ignore lint/a11y/noStaticElementInteractions: Edit below does the same from the keyboard.
					// biome-ignore lint/a11y/useKeyWithClickEvents: as above.
					<div
						className={styles.rendered}
						data-kanban-description=""
						onClick={(event) => {
							if (write === undefined || (event.target as Element).closest("a, button, input, summary") !== null)
								return;
							// Words selected to be copied are no press.
							if (window.getSelection()?.isCollapsed === false) return;
							setEditing(true);
						}}
					>
						{task.description === "" ? (
							t("noDescription")
						) : (
							<Markdown tasks={AS_WRITTEN} text={task.description} />
						)}
					</div>
				)}
				{board === undefined || attachments.length === 0 ? null : (
					<Attachments board={board} files={attachments} write={write} />
				)}
			</div>
			<ErrorLine text={titling.action.error} />
			{title?.told && !titling.action.pending ? (
				<div className={styles.otherTitle}>
					<ErrorLine text={t("titleChanged", title.from)} />
					<Button hierarchy="tertiary" onClick={() => drafts.put(task, { title: null })}>
						{t("useTheirs")}
					</Button>
				</div>
			) : null}
			<ErrorLine
				text={
					saving.action.error ?? (description?.told && !saving.action.pending ? t("changedMeanwhile") : undefined)
				}
			/>
			<ErrorLine text={action.error} />
			<ErrorLine text={attachError} />
			{write === undefined ? null : (
				<div className={styles.foot}>
					{writing ? (
						<Button
							disabled={description === null}
							hierarchy="primary"
							onClick={() => void saveDescription()}
							pending={saving.action.pending}
						>
							{t("save")}
						</Button>
					) : (
						<Button hierarchy="secondary" iconStart={<EditIcon />} onClick={() => setEditing(true)}>
							{t("edit")}
						</Button>
					)}
					{editing || description !== null ? (
						<Button
							hierarchy="tertiary"
							onClick={() => {
								drafts.put(task, { description: null });
								setEditing(false);
							}}
						>
							{t("cancel")}
						</Button>
					) : null}
					<span className={styles.spacer} />
					{onFiles === undefined ? null : <AttachButton onFiles={onFiles} />}
					{writing ? <FieldMic field={descriptionField} task={task.task} /> : null}
				</div>
			)}
		</aside>
	);
}
