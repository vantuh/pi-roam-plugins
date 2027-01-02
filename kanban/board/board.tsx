// The board on the page: New task above its four columns of cards, and over it the picked task or the new one being
// written, in a sheet. On a phone the columns are scrolled one by one (`phone.tsx`). Here is what its parts share: which
// task is open, what is dragged, and the uploads. Colours, type and spacing are Elanor's tokens alone, so a theme (ours:
// Catppuccin) restyles it as the rest of Pi.

import { Button } from "@earendil-works/elanor-react";
import { ThingPlace } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ErrorLine,
	type ThingViewProps,
	useAction,
	useHeld,
	useMessages,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { type BoardKind, COLUMNS, type Column } from "../contract.ts";
import { messages } from "../messages.ts";
import { TakerSlot } from "../takers.web.ts";
import { filesTaken, useUploads } from "../task/attached-files.tsx";
import { NewTask } from "../task/new-task.tsx";
import { TaskDetails } from "../task/task-details.tsx";
import { TaskSheet } from "../task/task-sheet.tsx";
import { LostDrafts, useDrafts, useFresh } from "../task/unsaved.tsx";
import styles from "./board.module.css";
import { TaskCard } from "./card.tsx";
import { BoardColumn } from "./column.tsx";
import type { BOARD_READ } from "./held.ts";
import { ColumnTabs, columnInView, MoveSheet, scrollToColumn } from "./phone.tsx";

const PLACE_READ = ["workspace"] as const;

/** What a picked card shows over the board: a task by id, or a new one being written. */
type Picked = { readonly kind: "task"; readonly task: string } | { readonly kind: "new" } | undefined;

export function BoardScreen({
	workspace,
	thing,
	held,
	route,
}: ThingViewProps<typeof BoardKind, typeof BOARD_READ, string | undefined>) {
	const { t } = useMessages(messages);
	const tasks = held.data.tasks.rows;
	const write = held.can.write;
	// An agent's file shows once it is there whole: only a person watches it come.
	const attachments = held.data.attachments.rows.filter(
		({ byAgent, received, size }) => !byAgent || received === size,
	);
	// Who takes the cards is asked of where the board lives, not of where it is opened.
	const place = useHeld(ThingPlace, { thing }, PLACE_READ);
	const [taker] = usePageSlot(TakerSlot, place.kind === "ready" ? place.held.data.workspace : "");
	const action = useAction(held);
	const { attach, refused } = useUploads(held, write);
	const [picked, setPicked] = useState<Picked>(undefined);
	const [dragged, setDragged] = useState<string | undefined>(undefined);
	const [over, setOver] = useState<Column | undefined>(undefined);
	const writing = useFresh(thing);
	const drafts = useDrafts(thing);
	const narrow = useNarrowViewport();
	const columns = useRef<HTMLDivElement>(null);
	const [column, setColumn] = useState<Column>(COLUMNS[0]);
	const [moving, setMoving] = useState<string | undefined>(undefined);
	const moved = moving === undefined ? undefined : tasks.find((task) => task.task === moving);
	const shown = picked?.kind === "task" ? tasks.find((task) => task.task === picked.task) : undefined;
	const refusedFor = tasks.find((task) => task.task === refused?.task);
	// A task's link opens it over the board, whose own address stays after: a closed task's never opens it again.
	const { value: linked, replace } = route;
	useEffect(() => {
		if (linked === undefined) return;
		setPicked({ kind: "task", task: linked });
		replace(undefined);
	}, [linked, replace]);
	// A task deleted meanwhile (by an agent, on another page) closes its details.
	useEffect(() => {
		if (picked?.kind === "task" && shown === undefined) setPicked(undefined);
	}, [picked, shown]);
	const move = (task: string, column: Column) => {
		if (write === undefined) return;
		const now = tasks.find((row) => row.task === task);
		if (now === undefined || now.column === column) return;
		// Each move counts, also while another is being saved.
		void action.overlap((ctx) => write.update({ task, column }, ctx));
	};
	const close = () => setPicked(undefined);
	const writeNew = (column?: Column) => {
		if (column !== undefined) writing.setFresh((now) => ({ ...now, column }));
		setPicked({ kind: "new" });
	};
	const onFiles =
		picked?.kind === "new"
			? (files: readonly File[]) => writing.setFiles((now) => [...now, ...files])
			: shown === undefined || attach === undefined
				? undefined
				: (files: readonly File[]) => attach(shown.task, files);
	const details =
		picked === undefined ? null : picked.kind === "new" ? (
			write === undefined ? null : (
				<NewTask
					attach={attach}
					board={thing}
					drafts={drafts}
					onClose={close}
					onFiles={onFiles}
					// Unless the person closed it or opened another meanwhile.
					onMade={(task) => setPicked((now) => (now?.kind === "new" ? { kind: "task", task } : now))}
					write={write}
					writing={writing}
				/>
			)
		) : shown === undefined ? null : (
			<TaskDetails
				attachError={refusedFor === shown ? refused?.error : undefined}
				attachments={attachments.filter((file) => file.task === shown.task)}
				board={held.can.read}
				dispatch={held.can.dispatch}
				drafts={drafts}
				key={shown.task}
				onClose={close}
				onFiles={onFiles}
				taker={taker}
				target={{ kind: "thing", workspace, thing }}
				task={shown}
				write={write}
			/>
		);
	return (
		<div className={styles.screen} data-kanban-board="">
			<div className={styles.main}>
				{narrow ? (
					<ColumnTabs
						onNew={write === undefined ? undefined : () => writeNew()}
						onShow={(to) => scrollToColumn(columns.current, to)}
						shown={column}
						tasks={tasks}
					/>
				) : write === undefined ? null : (
					<div className={styles.bar}>
						<Button hierarchy="primary" iconStart={<AddIcon />} onClick={() => writeNew()}>
							{t("newTask")}
						</Button>
					</div>
				)}
				<ErrorLine text={action.error} />
				{refused === undefined || refusedFor === undefined || refusedFor === shown ? null : (
					<ErrorLine text={t("attachFailed", refusedFor.title, refused.error)} />
				)}
				<LostDrafts drafts={drafts} tasks={tasks} />
				<div
					className={styles.columns}
					onScroll={(event) => setColumn(columnInView(event.currentTarget))}
					ref={columns}
				>
					{COLUMNS.map((column) => {
						const cards = tasks.filter((task) => task.column === column);
						return (
							<BoardColumn
								column={column}
								count={cards.length}
								isOver={over === column}
								key={column}
								onDropped={() => {
									if (dragged !== undefined) move(dragged, column);
									setDragged(undefined);
								}}
								onNew={write === undefined ? undefined : () => writeNew(column)}
								setOver={setOver}
								takesCard={dragged !== undefined && write !== undefined}
							>
								{cards.map((task) => (
									<TaskCard
										fileCount={attachments.filter((file) => file.task === task.task).length}
										isOpen={picked?.kind === "task" && picked.task === task.task}
										isUnsaved={drafts.all[task.task] !== undefined}
										key={task.task}
										mayMove={write !== undefined}
										onDragged={(isDragged) => setDragged(isDragged ? task.task : undefined)}
										onMove={narrow && write !== undefined ? () => setMoving(task.task) : undefined}
										onOpen={() => setPicked({ kind: "task", task: task.task })}
										taker={taker}
										task={task}
									/>
								))}
							</BoardColumn>
						);
					})}
				</div>
			</div>
			{details === null ? null : (
				// What the sheet draws elsewhere on the page still tells its events here: a file dropped beside the fields
				// too, which the browser would open in place of the page.
				<div className={styles.over} {...filesTaken(onFiles)}>
					<TaskSheet onClose={close} title={t(picked?.kind === "new" ? "newTask" : "task")}>
						{details}
					</TaskSheet>
				</div>
			)}
			{moved === undefined ? null : (
				<MoveSheet onClose={() => setMoving(undefined)} onMove={(to) => move(moved.task, to)} task={moved} />
			)}
		</div>
	);
}
