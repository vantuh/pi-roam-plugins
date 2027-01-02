// Beside an open task's description: its column, the work for it, and what can be done with it: take it into work or open
// its session, copy its link, delete it.

import { Button, CopyButton } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	type Action,
	ConfirmPopover,
	LinkIcon,
	OpenInNewIcon,
	type Target,
	useLinks,
	useMessages,
	usePublicHref,
} from "@earendil-works/pi-roam/v1/web";
import { useDrawingApp } from "@earendil-works/pi-roam/v1/web/kit";
import type { Dispatch, Write } from "../board/held.ts";
import { isFree, isWith, WorkLines } from "../board/work.tsx";
import { BoardView, type Task } from "../contract.ts";
import { messages } from "../messages.ts";
import type { TakerShown } from "../takers.web.ts";
import { StatusRow } from "./fields.tsx";
import styles from "./task.module.css";
import { TaskRoute } from "./task-route.ts";
import type { Drafts } from "./unsaved.tsx";

export function TaskFacts({
	task,
	action,
	target,
	write,
	dispatch,
	taker,
	drafts,
	onClose,
}: {
	readonly task: Task;
	/** The details', which say why one failed. */
	readonly action: Action;
	/** The board, for the task's link. */
	readonly target: Target;
	readonly write: Write | undefined;
	readonly dispatch: Dispatch | undefined;
	/** Who takes the cards here in place of a session of their own; `null`: nobody. */
	readonly taker: TakerShown | null;
	readonly drafts: Drafts;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const publicHref = usePublicHref();
	const app = useDrawingApp();
	// In the app the board is open in (its rail beside the board), else the board alone.
	const linkOf = (task: string) => {
		const piece = TaskRoute.format(task);
		return links.href(
			target,
			app === undefined ? { kind: "view", view: BoardView, piece } : { kind: "piece", piece },
		);
	};
	const openSession = (session: string) => links.open({ kind: "workspace", workspace: session as WorkspaceId });
	// Asked for once more, the taker's session comes back from the archive.
	const openTaker = async (by: Dispatch) => {
		const taken = await action.run((ctx) => by.takeIntoWork({ task: task.task }, ctx));
		if (taken.kind === "done") openSession(taken.value.session);
	};
	return (
		<div className={styles.facts}>
			<StatusRow
				column={task.column}
				onPick={
					write === undefined
						? undefined
						: (column) => void action.run((ctx) => write.update({ task: task.task, column }, ctx))
				}
				pending={action.pending}
			/>
			<WorkLines task={task.task} />
			<div className={styles.actions}>
				{!isFree(task, taker) ? (
					<Button
						hierarchy="secondary"
						iconStart={<OpenInNewIcon />}
						onClick={() => {
							if (isWith(task, taker) && dispatch !== undefined) void openTaker(dispatch);
							else openSession(task.session);
						}}
					>
						{isWith(task, taker) ? t("openTaker", taker.name) : t("openSession")}
					</Button>
				) : dispatch === undefined ? null : (
					<Button
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => dispatch.takeIntoWork({ task: task.task }, ctx))}
						pending={action.pending}
					>
						{taker === null ? t("takeIntoWork") : t("giveTo", taker.name)}
					</Button>
				)}
				<span className={styles.spacer} />
				{publicHref === undefined ? null : (
					<CopyButton
						aria-label={t("copyLink")}
						density="default"
						icon={<LinkIcon />}
						value={() => publicHref(linkOf(task.task))}
					/>
				)}
				{write === undefined ? null : (
					<ConfirmPopover
						act={t("remove")}
						onConfirm={async (ctx) => {
							const next = besideCard(task.task);
							await write.remove({ task: task.task }, ctx);
							drafts.drop(task.task);
							onClose();
							// Once the sheet is gone, which gives the focus back to the card that is gone too.
							requestAnimationFrame(() => next?.focus());
						}}
						text={task.title}
						title={t("remove")}
						trigger={
							<Button hierarchy="tertiary" semantic="negative">
								{t("remove")}
							</Button>
						}
					/>
				)}
			</div>
		</div>
	);
}

/** What has the focus after `task` is deleted: the next card of its column, else the one before, else the board's start. */
function besideCard(task: string): HTMLElement | null | undefined {
	const item = document.querySelector(`[data-kanban-task="${task}"]`)?.closest("li");
	const beside = item?.nextElementSibling ?? item?.previousElementSibling;
	return (
		beside?.querySelector<HTMLElement>("[data-kanban-task]") ??
		item?.closest("[data-kanban-board]")?.querySelector("button")
	);
}
