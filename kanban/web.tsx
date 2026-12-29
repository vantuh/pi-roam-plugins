// The board on the page: its four columns of task cards (dragged between columns to move them), New task above them,
// and a task's details in a modal over it once one is picked (its title, column, description and attachments; Delete;
// task-sheet.tsx) or its link is opened (task-route.ts). On a phone the columns are scrolled one by one (phone.tsx) and
// the details take the whole screen. A description shows rendered until it is pressed to be written.
// Files are attached with a button, pasted into the details or dropped anywhere over them. The dictation
// plugin's mic stands under the description, where that plugin is on. Colours, type and spacing are Elanor's tokens alone,
// so a theme (ours: Catppuccin) restyles it as the rest of Pi.

import { Markdown, type MarkdownTasks } from "@earendil-works/elanor-markdown/react";
import { Button, Card, CopyButton, IconButton, Input, TextArea } from "@earendil-works/elanor-react";
import { type Context, defineFacet, ThingPlace, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	AddIcon,
	CloseIcon,
	ConfirmPopover,
	DraftIcon,
	EditIcon,
	ErrorLine,
	LinkIcon,
	MoreHorizIcon,
	OpenInNewIcon,
	PickRow,
	Recommended,
	RowList,
	type Target,
	type ThingViewProps,
	thingPage,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	usePublicHref,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useDrawingApp } from "@earendil-works/pi-roam/v1/web/kit";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { DictationMic } from "../dictation/contract.web.ts";
import { AttachButton, Attachments, filesTaken } from "./attached-files.tsx";
import styles from "./board.module.css";
import { type Attachment, BoardKind, BoardView, COLUMNS, type Column, type Task } from "./contract.ts";
import { insertAtCaret } from "./insert.ts";
import { messages } from "./messages.ts";
import { ColumnTabs, MoveSheet } from "./phone.tsx";
import { type TakerShown, TakerSlot } from "./takers.web.ts";
import { TaskRoute } from "./task-route.ts";
import { TaskSheet } from "./task-sheet.tsx";
import { attachFile, type Reads, shrunk } from "./transfer.ts";

export default defineFacet((_host, self) => {
	thingPage(self, BoardKind, {
		title: messages.message("kindTitle"),
		icon: ViewAgendaIcon,
		views: [
			{
				id: BoardView,
				title: messages.message("view"),
				area: "main",
				component: BoardScreen,
				route: TaskRoute,
				read: BOARD_READ,
				keepMounted: true,
			},
		],
	});
	thingMention(self, BoardKind, { title: messages.message("kindTitle"), icon: ViewAgendaIcon });
	// "+ New" in a project offers a board under Recommended here.
	self.contribute(Recommended, [{ place: Project, kinds: [BoardKind] }]);
	self.contribute(Translations, messages.translations);
});

const BOARD_READ = ["tasks", "attachments"] as const;
const PLACE_READ = ["workspace"] as const;

/** What a picked card shows over the board: a task by id, or a new one being written. */
type Picked = { readonly kind: "task"; readonly task: string } | { readonly kind: "new" } | undefined;

/** A new task being written. */
type Fresh = {
	readonly title: string;
	readonly column: Column;
	readonly description: string;
	readonly files: readonly File[];
};
const NOTHING: Fresh = { title: "", column: "todo", description: "", files: [] };

/** A task's description changed and not saved, and the version it started from. */
type Draft = { readonly text: string; readonly version: number };

/** The board's calls a write grant gives (`held.can.write`). */
type Write = NonNullable<ThingViewProps<typeof BoardKind, typeof BOARD_READ>["held"]["can"]["write"]>;

/** The board's call a dispatch grant gives (`held.can.dispatch`: people only). */
type Dispatch = NonNullable<ThingViewProps<typeof BoardKind, typeof BOARD_READ>["held"]["can"]["dispatch"]>;

function BoardScreen({
	workspace,
	thing,
	held,
	route,
}: ThingViewProps<typeof BoardKind, typeof BOARD_READ, string | undefined>) {
	const { t } = useMessages(messages);
	const tasks = held.data.tasks.rows;
	const write = held.can.write;
	const dispatch = held.can.dispatch;
	const attachments = held.data.attachments.rows;
	// Who takes the cards is asked of where the board lives, not of where it is opened.
	const place = useHeld(ThingPlace, { thing }, PLACE_READ);
	const [taker] = usePageSlot(TakerSlot, place.kind === "ready" ? place.held.data.workspace : "");
	const action = useAction(held);
	// The uploads are the board's: one goes on when its task's details close.
	const uploads = useAction(held);
	const attach =
		write === undefined
			? undefined
			: (task: string, files: readonly File[]) => {
					for (const file of files)
						void uploads.overlap(async (ctx) => attachFile(write, task, await shrunk(file), ctx));
				};
	const [picked, setPicked] = useState<Picked>(undefined);
	const [dragged, setDragged] = useState<string | undefined>(undefined);
	const [over, setOver] = useState<Column | undefined>(undefined);
	// What is being written is the board's: closing the details (a press outside or Back does) or turning the phone
	// loses none of it. Cancel does.
	const [fresh, setFresh] = useState(NOTHING);
	const [drafts, setDrafts] = useState<Readonly<Record<string, Draft | undefined>>>({});
	const narrow = useNarrowViewport();
	const columns = useRef<HTMLDivElement>(null);
	const [column, setColumn] = useState<Column>(COLUMNS[0]);
	const [moving, setMoving] = useState<string | undefined>(undefined);
	const moved = moving === undefined ? undefined : tasks.find((task) => task.task === moving);
	const shown = picked?.kind === "task" ? tasks.find((task) => task.task === picked.task) : undefined;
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
		void action.run((ctx) => write.update({ task, column }, ctx));
	};
	const close = () => setPicked(undefined);
	const writeNew = (column?: Column) => {
		if (column !== undefined) setFresh((now) => ({ ...now, column }));
		setPicked({ kind: "new" });
	};
	const onFiles =
		picked?.kind === "new"
			? (files: readonly File[]) => setFresh((now) => ({ ...now, files: [...now.files, ...files] }))
			: shown === undefined || attach === undefined
				? undefined
				: (files: readonly File[]) => attach(shown.task, files);
	const details =
		picked === undefined ? null : picked.kind === "new" ? (
			write === undefined ? null : (
				<NewTask
					fresh={fresh}
					onChange={setFresh}
					onClose={close}
					onFiles={onFiles}
					onMade={(task, files) => {
						attach?.(task, files);
						setFresh(NOTHING);
						setPicked({ kind: "task", task });
					}}
					write={write}
				/>
			)
		) : shown === undefined ? null : (
			<TaskDetails
				attachments={attachments.filter((file) => file.task === shown.task)}
				board={held.can.read}
				dispatch={dispatch}
				draft={drafts[shown.task]}
				key={shown.task}
				onClose={close}
				onFiles={onFiles}
				onDraft={(next) => setDrafts((now) => ({ ...now, [shown.task]: next(now[shown.task]) }))}
				onLeave={(title) => {
					if (write !== undefined) void action.overlap((ctx) => write.update({ task: shown.task, title }, ctx));
				}}
				taker={taker}
				task={shown}
				target={{ kind: "thing", workspace, thing }}
				write={write}
			/>
		);
	return (
		<div className={styles.screen} data-kanban-board="">
			<div className={styles.main}>
				{narrow ? (
					<ColumnTabs
						counts={countsOf(tasks)}
						onNew={write === undefined ? undefined : () => writeNew()}
						onShow={(to) => {
							const list = columns.current;
							if (list !== null) list.scrollTo({ left: COLUMNS.indexOf(to) * strideOf(list) });
						}}
						shown={column}
					/>
				) : write === undefined ? null : (
					<div className={styles.bar}>
						<Button hierarchy="primary" iconStart={<AddIcon />} onClick={() => writeNew()}>
							{t("newTask")}
						</Button>
					</div>
				)}
				<ErrorLine text={action.error} />
				<ErrorLine text={uploads.error} />
				<div
					className={styles.columns}
					onScroll={(event) => {
						const list = event.currentTarget;
						const at = Math.round(Math.abs(list.scrollLeft) / strideOf(list));
						setColumn(COLUMNS[at] ?? COLUMNS[0]);
					}}
					ref={columns}
				>
					{COLUMNS.map((column) => {
						const cards = tasks.filter((task) => task.column === column);
						return (
							<section
								aria-label={t(column)}
								className={styles.column}
								data-kanban-column={column}
								data-over={over === column ? "" : undefined}
								key={column}
								onDragLeave={() => setOver((now) => (now === column ? undefined : now))}
								onDragOver={(event) => {
									if (dragged === undefined || write === undefined) return;
									event.preventDefault();
									setOver(column);
								}}
								onDrop={(event) => {
									event.preventDefault();
									setOver(undefined);
									if (dragged !== undefined) move(dragged, column);
									setDragged(undefined);
								}}
							>
								<header className={styles.head}>
									<span className={styles.dot} data-column={column} />
									<span className={styles.name}>{t(column)}</span>
									<span className={styles.count}>{cards.length}</span>
									{write === undefined ? null : (
										<IconButton aria-label={t("newTaskIn", t(column))} onClick={() => writeNew(column)}>
											<AddIcon />
										</IconButton>
									)}
								</header>
								<ol className={styles.cards}>
									{cards.length === 0 ? <li className={styles.empty}>{t("empty")}</li> : null}
									{cards.map((task) => (
										<li className={styles.item} key={task.task}>
											<Card
												aria-current={
													picked?.kind === "task" && picked.task === task.task ? "true" : undefined
												}
												className={styles.card}
												data-kanban-task={task.task}
												draggable={write !== undefined}
												onClick={() => setPicked({ kind: "task", task: task.task })}
												onDragEnd={() => setDragged(undefined)}
												onDragStart={(event) => {
													event.dataTransfer.effectAllowed = "move";
													setDragged(task.task);
												}}
												onKeyDown={(event) => {
													if (event.key === "Enter" || event.key === " ") {
														event.preventDefault();
														setPicked({ kind: "task", task: task.task });
													}
												}}
												role="button"
												tabIndex={0}
											>
												<span className={styles.title}>{task.title}</span>
												{task.description === "" ? null : (
													<span className={styles.preview}>{firstLine(task.description)}</span>
												)}
												<FileCount count={attachments.filter((file) => file.task === task.task).length} />
												{isFree(task, taker) ? null : (
													<span className={styles.linked}>
														{isWith(task, taker) ? t("withTaker", taker.name) : t("inSession")}
													</span>
												)}
												{drafts[task.task] === undefined ? null : (
													<span className={styles.unsaved}>{t("unsaved")}</span>
												)}
											</Card>
											{narrow && write !== undefined ? (
												<IconButton
													aria-label={t("moveTask", task.title)}
													className={styles.more}
													density="default"
													onClick={() => setMoving(task.task)}
												>
													<MoreHorizIcon />
												</IconButton>
											) : null}
										</li>
									))}
								</ol>
							</section>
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

/** How far a phone's columns scroll from one to the next. */
function strideOf(columns: HTMLElement): number {
	const [first, second] = columns.children;
	if (first === undefined || second === undefined) return 1;
	return Math.abs(second.getBoundingClientRect().left - first.getBoundingClientRect().left);
}

function countsOf(tasks: readonly Task[]): Record<Column, number> {
	const counts: Record<Column, number> = { todo: 0, doing: 0, review: 0, done: 0 };
	for (const task of tasks) counts[task.column] += 1;
	return counts;
}

function firstLine(markdown: string): string {
	const line = markdown.split("\n").find((text) => text.trim() !== "") ?? "";
	return line.replace(/^[#>*\-\s]+/, "").trim();
}

/** Whether `task` is with the one who takes the cards here. */
function isWith(task: Task, taker: TakerShown | null): taker is TakerShown {
	return task.session !== "" && task.session === taker?.session;
}

/** Whether `task` can be taken into work: nobody has it, or it came back to To do from the one who takes the cards. */
function isFree(task: Task, taker: TakerShown | null): boolean {
	return task.session === "" || (task.column === "todo" && isWith(task, taker));
}

/** Whether a key press saves what is written: Enter with Command or Ctrl. */
function saves(event: KeyboardEvent): boolean {
	return event.key === "Enter" && (event.metaKey || event.ctrlKey);
}

const COLUMN_OPTIONS = (t: (column: Column) => string) => COLUMNS.map((value) => ({ value, label: t(value) }));

/** A rendered description's task items show as written: a tick there would be the page's alone, saved nowhere. */
const AS_WRITTEN: MarkdownTasks = { ticked: new Map(), onChange: () => {} };

/** How many files a card's task has; nothing for none. */
function FileCount({ count }: { readonly count: number }) {
	const { t } = useMessages(messages);
	return count === 0 ? null : (
		<span className={styles.files}>
			<DraftIcon />
			{t("files", count)}
		</span>
	);
}

/** The dictation plugin's mic for `field`; nothing where that plugin is off or the person may not dictate. */
function FieldMic({ field }: { readonly field: RefObject<HTMLTextAreaElement | null> }) {
	// A field nobody clicked has its caret at the start: words said there go after what it holds.
	useEffect(() => {
		const end = field.current?.value.length ?? 0;
		field.current?.setSelectionRange(end, end);
	}, [field]);
	return (
		<DictationMic
			focus={() => field.current?.focus()}
			insert={(text) => {
				if (field.current !== null) insertAtCaret(field.current, text);
			}}
		/>
	);
}

/** A new task's title, column, description and files. The sheet around it has the head. */
function NewTask({
	write,
	fresh,
	onChange,
	onClose,
	onFiles,
	onMade,
}: {
	readonly write: Write;
	readonly fresh: Fresh;
	readonly onChange: (change: (now: Fresh) => Fresh) => void;
	readonly onClose: () => void;
	readonly onFiles: ((files: readonly File[]) => void) | undefined;
	readonly onMade: (task: string, files: readonly File[]) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { title, column, description, files } = fresh;
	const descriptionField = useRef<HTMLTextAreaElement>(null);
	const add = () => {
		if (title.trim() === "") return;
		void action
			.run((ctx) => write.add({ title: title.trim(), column, description }, ctx))
			.then((result) => {
				if (result.kind === "done") onMade(result.value.task, files);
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
					if (event.key === "Enter" && !saves(event)) add();
				}}
				placeholder={t("title")}
				value={title}
			/>
			<div className={styles.parts}>
				<div className={styles.facts}>
					<RowList>
						<PickRow<Column>
							label={t("status")}
							onPick={(column) => onChange((now) => ({ ...now, column }))}
							options={COLUMN_OPTIONS(t)}
							presentation="dropdown"
							value={column}
						/>
					</RowList>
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
				{files.length === 0 ? null : (
					<ul aria-label={t("attachments")} className={styles.attachments}>
						{files.map((file, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: two files may share a name, and a row holds no state.
							<li className={styles.attachment} key={index}>
								<DraftIcon />
								<span className={styles.fileName}>{file.name}</span>
								<span className={styles.fileSize}>{t("size", file.size)}</span>
								<IconButton
									aria-label={t("detach", file.name)}
									density="default"
									onClick={() =>
										onChange((now) => ({ ...now, files: now.files.filter((other) => other !== file) }))
									}
								>
									<CloseIcon />
								</IconButton>
							</li>
						))}
					</ul>
				)}
			</div>
			<ErrorLine text={action.error} />
			<div className={styles.foot}>
				<Button disabled={title.trim() === ""} hierarchy="primary" onClick={add} pending={action.pending}>
					{t("add")}
				</Button>
				<Button
					hierarchy="tertiary"
					onClick={() => {
						onChange(() => NOTHING);
						onClose();
					}}
				>
					{t("cancel")}
				</Button>
				<span className={styles.spacer} />
				{onFiles === undefined ? null : <AttachButton onFiles={onFiles} />}
				<FieldMic field={descriptionField} />
			</div>
		</aside>
	);
}

/**
 * A task's details: its title (saved on Enter or leaving the field), its column, its description (rendered,
 * written once pressed; saved with Save, against the version it was read at: an edit made meanwhile refuses it, the text
 * kept), its attachments, its link, Delete. The sheet around it has the head.
 */
function TaskDetails({
	task,
	attachments,
	board,
	target,
	write,
	dispatch,
	taker,
	draft,
	onDraft,
	onLeave,
	onFiles,
	onClose,
}: {
	readonly task: Task;
	readonly attachments: readonly Attachment[];
	readonly board: Reads | undefined;
	/** The board, for the task's link. */
	readonly target: Target;
	readonly write: Write | undefined;
	readonly dispatch: Dispatch | undefined;
	/** Who takes the cards here in place of a session of their own; `null`: nobody. */
	readonly taker: TakerShown | null;
	/** The description changed and not saved; `undefined`: as the task has it. */
	readonly draft: Draft | undefined;
	readonly onDraft: (next: (now: Draft | undefined) => Draft | undefined) => void;
	/** The details went with a title typed and not saved. */
	readonly onLeave: (title: string) => void;
	readonly onFiles: ((files: readonly File[]) => void) | undefined;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	// The title's own: leaving it by pressing Save saves both.
	const titling = useAction();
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
	const [title, setTitle] = useState(task.title);
	const descriptionField = useRef<HTMLTextAreaElement>(null);
	const [editing, setEditing] = useState(false);
	const writing = write !== undefined && (editing || draft !== undefined || task.description === "");
	// Another's change of the title shows unless one is being written.
	useEffect(() => setTitle(task.title), [task.title]);
	const saveTitle = () => {
		const next = title.trim();
		if (write === undefined || next === "" || next === task.title) return;
		saved.current = next;
		void titling.run((ctx) => write.update({ task: task.task, title: next }, ctx));
	};
	// A sheet closed by Escape, a swipe or Back takes the field away without leaving it first: its title is saved all the same.
	const saved = useRef(task.title);
	const leave = useRef(() => {});
	useEffect(() => {
		leave.current = () => {
			const next = title.trim();
			if (write !== undefined && next !== "" && next !== task.title && next !== saved.current) onLeave(next);
		};
	});
	useEffect(() => () => leave.current(), []);
	const saveDescription = () => {
		if (write === undefined) return;
		if (draft === undefined) {
			setEditing(false);
			return;
		}
		void action
			.run((ctx: Context) => write.describe({ task: task.task, markdown: draft.text, version: draft.version }, ctx))
			.then((result) => {
				if (result.kind === "done") {
					const { version } = result.value;
					// Words typed while it was saved stay, now against the version saved.
					onDraft((now) =>
						now === undefined || now.text === draft.text ? undefined : { text: now.text, version },
					);
					setEditing(false);
				}
				// Refused because it changed meanwhile: the text stays, now against the version shown, so Save replaces it.
				else if (result.kind === "failed")
					onDraft((now) => (now === undefined ? now : { text: now.text, version: task.version }));
			});
	};
	return (
		<aside
			aria-label={task.title}
			className={styles.details}
			data-kanban-details={task.task}
			onKeyDown={(event) => {
				if (saves(event)) saveDescription();
			}}
		>
			<Input
				aria-label={t("title")}
				disabled={write === undefined}
				onBlur={saveTitle}
				onChange={(event) => setTitle(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") saveTitle();
				}}
				value={title}
			/>
			<div className={styles.parts}>
				<div className={styles.facts}>
					<RowList>
						<PickRow<Column>
							label={t("status")}
							onPick={
								write === undefined
									? undefined
									: (column) => void action.run((ctx) => write.update({ task: task.task, column }, ctx))
							}
							options={COLUMN_OPTIONS(t)}
							pending={action.pending}
							presentation="dropdown"
							value={task.column}
						/>
					</RowList>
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
									await write.remove({ task: task.task }, ctx);
									onClose();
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
				{writing ? (
					<TextArea
						aria-label={t("description")}
						autoFocus={editing}
						className={styles.text}
						onChange={(event) => {
							const text = event.currentTarget.value;
							onDraft((now) =>
								text === task.description ? undefined : { text, version: now?.version ?? task.version },
							);
						}}
						placeholder={t("noDescription")}
						ref={descriptionField}
						value={draft?.text ?? task.description}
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
			<ErrorLine text={titling.error} />
			<ErrorLine text={action.error} />
			{write === undefined ? null : (
				<div className={styles.foot}>
					{writing ? (
						<Button
							disabled={draft === undefined}
							hierarchy="primary"
							onClick={saveDescription}
							pending={action.pending}
						>
							{t("save")}
						</Button>
					) : (
						<Button hierarchy="secondary" iconStart={<EditIcon />} onClick={() => setEditing(true)}>
							{t("edit")}
						</Button>
					)}
					{editing || draft !== undefined ? (
						<Button
							hierarchy="tertiary"
							onClick={() => {
								onDraft(() => undefined);
								setEditing(false);
							}}
						>
							{t("cancel")}
						</Button>
					) : null}
					<span className={styles.spacer} />
					{onFiles === undefined ? null : <AttachButton onFiles={onFiles} />}
					{writing ? <FieldMic field={descriptionField} /> : null}
				</div>
			)}
		</aside>
	);
}
