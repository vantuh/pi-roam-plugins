// The Team page's tasks: those under way first, then the ones that finished last, each with how it stands.

import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ConfirmPopover, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { FINAL_STATES, type Task } from "../contract.ts";
import { messages } from "../messages.ts";
import { type EditRights, Part } from "./part.tsx";
import styles from "./team.module.css";

/** How many finished tasks are shown. */
const FINISHED_SHOWN = 20;

export function Tasks({ tasks, edit }: { readonly tasks: readonly Task[]; readonly edit: EditRights }) {
	const { t } = useMessages(messages);
	const unfinished = tasks.filter(({ state }) => !FINAL_STATES.includes(state));
	const finished = tasks.filter(({ state }) => FINAL_STATES.includes(state)).slice(0, FINISHED_SHOWN);
	return (
		<Part title={t("tasks")}>
			{tasks.length === 0 ? <p className={styles.quiet}>{t("noTasks")}</p> : null}
			<ul className={styles.list}>
				{[...unfinished, ...finished].map((task) => (
					<TaskItem edit={edit} key={task.task} task={task} />
				))}
			</ul>
		</Part>
	);
}

function TaskItem({ task, edit }: { readonly task: Task; readonly edit: EditRights }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { state, stopped, detail, session, title, target } = task;
	const isOver = FINAL_STATES.includes(state);
	const status = !isOver && stopped !== "" ? t("stopped") : t(state);
	const explanation = stopped !== "" && !isOver ? stopped : detail;
	const sessionPlace = { kind: "workspace", workspace: session as WorkspaceId } as const;
	return (
		<li className={styles.item} data-over={isOver ? "" : undefined} data-team-task={state}>
			<div className={styles.words}>
				{session === "" ? <span>{title}</span> : <a href={links.href(sessionPlace)}>{title}</a>}
				<span className={styles.quiet}>
					<span data-state={!isOver && stopped !== "" ? "stopped" : state}>{status}</span> · {target}
				</span>
				{explanation === "" ? null : <span className={styles.quiet}>{explanation}</span>}
			</div>
			{isOver || state === "approved" || edit === undefined ? null : (
				<ConfirmPopover
					act={t("closeTask")}
					onConfirm={async (ctx) => void (await edit.close({ task: task.task }, ctx))}
					text={t("closeTaskWhy")}
					title={title}
					trigger={<Button hierarchy="tertiary">{t("closeTask")}</Button>}
				/>
			)}
		</li>
	);
}
