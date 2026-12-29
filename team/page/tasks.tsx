// The Team page's tasks: those under way first, then the last finished ones, each with what it does now.

import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ConfirmPopover, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { OVER, type Task } from "../contract.ts";
import { messages } from "../messages.ts";
import { type Edit, Part } from "./part.tsx";
import styles from "./team.module.css";

/** The most finished tasks shown. */
const RECENT = 20;

export function Tasks({ tasks, edit }: { readonly tasks: readonly Task[]; readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const now = tasks.filter(({ state }) => !OVER.includes(state));
	const over = tasks.filter(({ state }) => OVER.includes(state)).slice(0, RECENT);
	return (
		<Part title={t("tasks")}>
			{tasks.length === 0 ? <p className={styles.quiet}>{t("noTasks")}</p> : null}
			<ul className={styles.list}>
				{[...now, ...over].map((task) => (
					<TaskItem edit={edit} key={task.task} task={task} />
				))}
			</ul>
		</Part>
	);
}

function TaskItem({ task, edit }: { readonly task: Task; readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { state, stopped, detail, session, title, target } = task;
	const isOver = OVER.includes(state);
	const words = !isOver && stopped !== "" ? t("stopped") : t(state);
	const more = stopped !== "" && !isOver ? stopped : detail;
	const to = { kind: "workspace", workspace: session as WorkspaceId } as const;
	return (
		<li className={styles.item} data-over={isOver ? "" : undefined} data-team-task={state}>
			<div className={styles.words}>
				{session === "" ? <span>{title}</span> : <a href={links.href(to)}>{title}</a>}
				<span className={styles.quiet}>
					<span data-state={!isOver && stopped !== "" ? "stopped" : state}>{words}</span> · {target}
				</span>
				{more === "" ? null : <span className={styles.quiet}>{more}</span>}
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
