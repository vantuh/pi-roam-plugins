// The form of a new task: its title, column, description and files. What is written in it waits in `unsaved.tsx` until it
// is added or thrown away. The sheet around it has the head.

import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import type { Write } from "../board/held.ts";
import { messages } from "../messages.ts";
import { AttachButton, ChosenFiles } from "./attached-files.tsx";
import { isEnter, StatusRow, saves, titled } from "./fields.tsx";
import { endMic, FieldMic } from "./mic.tsx";
import styles from "./task.module.css";
import type { Drafts, Fresh, useFresh } from "./unsaved.tsx";

export function NewTask({
	board,
	write,
	writing,
	drafts,
	attach,
	onFiles,
	onMade,
	onClose,
}: {
	readonly board: string;
	readonly write: Write;
	readonly writing: ReturnType<typeof useFresh>;
	/** The board's, for what is written while the task is being added. */
	readonly drafts: Drafts;
	readonly attach: ((task: string, files: readonly File[]) => void) | undefined;
	readonly onFiles: ((files: readonly File[]) => void) | undefined;
	readonly onMade: (task: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(write);
	const { fresh, files, setFresh: onChange } = writing;
	const { title, column, description } = fresh;
	const descriptionField = useRef<HTMLTextAreaElement>(null);
	/** What stands for the task's id while it has none. */
	const newTask = `new in ${board}`;
	const made = (task: string, sent: Fresh) => {
		const now = writing.now();
		attach?.(task, now.files);
		// Words typed while it was added aren't in it: they are its own draft.
		const since = (text: string, before: string) => text.trim() !== "" && text.trim() !== before.trim();
		drafts.put(
			{ task, title: sent.title },
			{
				title: since(now.title, sent.title) ? { text: now.title, from: sent.title, told: false } : null,
				description: since(now.description, sent.description)
					? { text: now.description, from: 0, told: false }
					: null,
			},
		);
		endMic(newTask, task);
		writing.clear();
		onMade(task);
	};
	const add = () => {
		const sent = { title: title.trim(), column, description };
		void action
			.run((ctx) => write.add({ ...sent, title: titled(title) }, ctx))
			.then((result) => {
				if (result.kind === "done") made(result.value.task, sent);
			});
	};
	return (
		<aside
			aria-label={t("newTask")}
			className={styles.details}
			onKeyDown={(event) => {
				if (saves(event)) add();
			}}
		>
			<Input
				aria-label={t("title")}
				autoFocus
				onChange={(event) => {
					const next = event.currentTarget.value;
					onChange((now) => ({ ...now, title: next }));
				}}
				onKeyDown={(event) => {
					if (isEnter(event) && !saves(event)) add();
				}}
				placeholder={t("title")}
				value={title}
			/>
			<div className={styles.parts}>
				<div className={styles.facts}>
					<StatusRow column={column} onPick={(column) => onChange((now) => ({ ...now, column }))} />
				</div>
				<TextArea
					aria-label={t("description")}
					className={styles.text}
					onChange={(event) => {
						const next = event.currentTarget.value;
						onChange((now) => ({ ...now, description: next }));
					}}
					placeholder={t("description")}
					ref={descriptionField}
					value={description}
				/>
				<ChosenFiles
					files={files}
					onRemove={(file) => writing.setFiles((now) => now.filter((other) => other !== file))}
				/>
			</div>
			<ErrorLine text={action.error} />
			<div className={styles.foot}>
				<Button disabled={title.trim() === ""} hierarchy="primary" onClick={add} pending={action.pending}>
					{t("add")}
				</Button>
				<Button
					hierarchy="tertiary"
					onClick={() => {
						writing.clear();
						endMic(newTask);
						onClose();
					}}
				>
					{t("cancel")}
				</Button>
				<span className={styles.spacer} />
				{onFiles === undefined ? null : <AttachButton onFiles={onFiles} />}
				<FieldMic field={descriptionField} task={newTask} />
			</div>
		</aside>
	);
}
