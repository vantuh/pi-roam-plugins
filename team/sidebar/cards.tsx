// Tells the kanban board how the tasks for each of its cards stand (`../../kanban/takers.web.ts`), for as long as the page
// is open. It draws nothing: what stands here is only read off the tasks, never kept.

import { useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo } from "react";
import { type CardWork, WorkSlot } from "../../kanban/takers.web.ts";
import { useWaiting } from "../../projects/waiting.ts";
import { FINAL_STATES, type Task } from "../contract.ts";
import { messages } from "../messages.ts";
import type { SidebarTask } from "./teams.ts";

/** The tasks of all projects that are for a card. One place for all of them, as it reads the Inbox. */
export function CardsAnnounced({ tasks }: { readonly tasks: readonly SidebarTask[] }) {
	const waiting = useWaiting();
	const byCard = useMemo(() => Map.groupBy(tasks, ({ card }) => card), [tasks]);
	const questions = useMemo(() => Map.groupBy(waiting, ({ session }) => session as string | undefined), [waiting]);
	return [...byCard].map(([card, ofCard]) => (
		<CardAnnounced card={card} key={card} questions={questions} tasks={ofCard} />
	));
}

function CardAnnounced({
	card,
	tasks,
	questions,
}: {
	readonly card: string;
	readonly tasks: readonly SidebarTask[];
	readonly questions: ReadonlyMap<string | undefined, readonly unknown[]>;
}) {
	const { t } = useMessages(messages);
	const [, setWork] = usePageSlot(WorkSlot, card);
	const work = useMemo(
		() =>
			tasks
				.map((task) => ({ task, asks: task.session === "" ? 0 : (questions.get(task.session)?.length ?? 0) }))
				.sort((a, b) => urgencyOf(a.task, a.asks) - urgencyOf(b.task, b.asks))
				.map(({ task, asks }): CardWork => {
					const over = FINAL_STATES.includes(task.state);
					const stopped = !over && task.stopped !== "";
					return {
						id: task.task,
						title: task.title,
						session: task.session || null,
						status: t(stopped ? "stopped" : task.state),
						tone: task.state === "asking" ? "waits" : stopped || task.state === "failed" ? "wrong" : "quiet",
						questions: asks,
						over,
					};
				}),
		[tasks, questions, t],
	);
	useEffect(() => setWork(work), [setWork, work]);
	useEffect(() => () => setWork([]), [setWork]);
	return null;
}

/** The states of tasks that go on by themselves, and after them those that are over, in the order in which they matter. */
const BY_URGENCY: readonly Task["state"][] = [
	"starting",
	"working",
	"queued",
	"checking",
	"approved",
	"landed",
	"failed",
	"closed",
];

/** The less, the more it matters to people: what waits for them, then what stopped, then all else. */
function urgencyOf({ state, stopped }: SidebarTask, asks: number): number {
	if (asks > 0 || state === "asking") return -2;
	return stopped !== "" && !FINAL_STATES.includes(state) ? -1 : BY_URGENCY.indexOf(state);
}
