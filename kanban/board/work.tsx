// How the work for a task stands, where somebody took the task and started some (`takers.web.ts`): one sign beside its
// title, and in its details a line for each piece, which opens the session it is done in.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { WaitingNumber } from "../../projects/asking.tsx";
import type { Task } from "../contract.ts";
import { messages } from "../messages.ts";
import { type CardWork, type TakerShown, WorkSlot } from "../takers.web.ts";
import styles from "./work.module.css";

/** Whether `task` is with the one who takes the cards here. */
export function isWith(task: Task, taker: TakerShown | null): taker is TakerShown {
	return task.session !== "" && task.session === taker?.session;
}

/** Whether `task` can be taken into work: nobody has it, or it came back to To do from the one who takes the cards. */
export function isFree(task: Task, taker: TakerShown | null): boolean {
	return task.session === "" || (task.column === "todo" && isWith(task, taker));
}

/**
 * The work for `task` that its sign tells of; none while there is none, or while it is all over and the task still in
 * progress: what comes next is then up to the one it is with.
 */
function useWorkShown(task: Task, taker: TakerShown | null): readonly CardWork[] {
	const [work] = usePageSlot(WorkSlot, task.task);
	return task.column === "doing" && isWith(task, taker) && work.every(({ over }) => over) ? NONE : work;
}

const NONE: readonly CardWork[] = [];

/** The one sign beside a task's title: how the work for it stands. */
export function WorkSign({ task, taker }: { readonly task: Task; readonly taker: TakerShown | null }) {
	const work = useWorkShown(task, taker);
	const [first] = work;
	if (first === undefined) return null;
	return (
		<span className={styles.sign} data-kanban-sign="">
			<Standing questions={work.reduce((sum, { questions }) => sum + questions, 0)} work={first} />
		</span>
	);
}

/** Whom a task is with, where no sign says more. */
export function WithWhom({ task, taker }: { readonly task: Task; readonly taker: TakerShown | null }) {
	const { t } = useMessages(messages);
	const work = useWorkShown(task, taker);
	if (isFree(task, taker) || work.length > 0) return null;
	return <span className={styles.linked}>{isWith(task, taker) ? t("withTaker", taker.name) : t("inSession")}</span>;
}

/** A task's pieces of work, a line each. */
export function WorkLines({ task }: { readonly task: string }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const [work] = usePageSlot(WorkSlot, task);
	if (work.length === 0) return null;
	return (
		<ul aria-label={t("work")} className={styles.work}>
			{work.map((each) => {
				const words = (
					<>
						<span className={styles.workTitle}>{each.title}</span>
						<span className={styles.sign}>
							<Standing questions={each.questions} work={each} />
						</span>
					</>
				);
				return (
					<li data-kanban-work={each.id} key={each.id}>
						{each.session === null ? (
							<span className={styles.workLine}>{words}</span>
						) : (
							<a
								className={styles.workLine}
								href={links.href({ kind: "workspace", workspace: each.session as WorkspaceId })}
							>
								{words}
							</a>
						)}
					</li>
				);
			})}
		</ul>
	);
}

/** The amber number of what waits for the person, as in the sidebar; else a word. */
function Standing({ work, questions }: { readonly work: CardWork; readonly questions: number }) {
	return questions > 0 ? <WaitingNumber count={questions} /> : <span data-tone={work.tone}>{work.status}</span>;
}
