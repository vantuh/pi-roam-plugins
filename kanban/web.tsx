// The board on the page: its four columns of task cards (dragged between columns to move them), New task above them,
// and a task's details beside the columns once one is picked (its title, column, description and attachments; Delete).
// On a phone the columns are scrolled one by one and the details take the whole screen (phone.tsx).
// Files are attached with a button, pasted into the description or dropped on the details. The dictation
// plugin's mic stands under the description, where that plugin is on. Colours, type and spacing are Elanor's tokens alone,
// so a theme (ours: Catppuccin) restyles it as the rest of Pi.

import { Button, Card, IconButton, Input, TextArea } from "@earendil-works/elanor-react";
import { type Context, defineFacet, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	AddIcon,
	CloseIcon,
	ConfirmPopover,
	DraftIcon,
	ErrorLine,
	MoreHorizIcon,
	OpenInNewIcon,
	PickRow,
	Recommended,
	RowList,
	type ThingViewProps,
	thingPage,
	useAction,
	useLinks,
	useMessages,
	useNarrowViewport,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { type RefObject, useEffect, useRef, useState } from "react";
import { DictationMic } from "../dictation/contract.web.ts";
import { AttachButton, Attachments, filesTaken } from "./attached-files.tsx";
import styles from "./board.module.css";
import { type Attachment, BoardKind, BoardView, COLUMNS, type Column, type Task } from "./contract.ts";
import { insertAtCaret } from "./insert.ts";
import { messages } from "./messages.ts";
import { ColumnTabs, MoveSheet, PhoneSheet } from "./phone.tsx";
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

/** What a picked card shows beside the columns: a task by id, or a new one being written. */
type Picked = { readonly kind: "task"; readonly task: string } | { readonly kind: "new" } | undefined;

/** A new task being written. */
type Fresh = { readonly title: string; readonly description: string; readonly files: readonly File[] };
const NOTHING: Fresh = { title: "", description: "", files: [] };

/** A task's description being written, and the version it started from. */
type Draft = { readonly text: string; readonly version: number };

/** The board's calls a write grant gives (`held.can.write`). */
type Write = NonNullable<ThingViewProps<typeof BoardKind, typeof BOARD_READ>["held"]["can"]["write"]>;

/** The board's call a dispatch grant gives (`held.can.dispatch`: people only). */
type Dispatch = NonNullable<ThingViewProps<typeof BoardKind, typeof BOARD_READ>["held"]["can"]["dispatch"]>;

function BoardScreen({ held }: ThingViewProps<typeof BoardKind, typeof BOARD_READ>) {
	const { t } = useMessages(messages);
	const tasks = held.data.tasks.rows;
	const write = held.can.write;
	const dispatch = held.can.dispatch;
	const attachments = held.data.attachments.rows;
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
	// What is being written is the board's: closing the details (on a phone a swipe or Back does) or turning the phone
	// loses none of it. Cancel does.
	const [fresh, setFresh] = useState(NOTHING);
	const [drafts, setDrafts] = useState<Readonly<Record<string, Draft | undefined>>>({});
	const narrow = useNarrowViewport();
	const columns = useRef<HTMLDivElement>(null);
	const [column, setColumn] = useState<Column>(COLUMNS[0]);
	const [moving, setMoving] = useState<string | undefined>(undefined);
	const moved = moving === undefined ? undefined : tasks.find((task) => task.task === moving);
	const shown = picked?.kind === "task" ? tasks.find((task) => task.task === picked.task) : undefined;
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
	const details =
		picked === undefined ? null : picked.kind === "new" ? (
			write === undefined ? null : (
				<NewTask
					fresh={fresh}
					narrow={narrow}
					onChange={setFresh}
					onClose={close}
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
				attach={attach}
				attachments={attachments.filter((file) => file.task === shown.task)}
				board={held.can.read}
				dispatch={dispatch}
				draft={drafts[shown.task]}
				key={shown.task}
				narrow={narrow}
				onClose={close}
				onDraft={(next) => setDrafts((now) => ({ ...now, [shown.task]: next(now[shown.task]) }))}
				onLeave={(title) => {
					if (write !== undefined) void action.overlap((ctx) => write.update({ task: shown.task, title }, ctx));
				}}
				task={shown}
				write={write}
			/>
		);
	return (
		<div className={styles.screen} data-kanban-board="">
			<div className={styles.main}>
				{narrow ? (
					<ColumnTabs
						counts={countsOf(tasks)}
						onNew={write === undefined ? undefined : () => setPicked({ kind: "new" })}
						onShow={(to) => {
							const list = columns.current;
							if (list !== null) list.scrollTo({ left: COLUMNS.indexOf(to) * strideOf(list) });
						}}
						shown={column}
					/>
				) : write === undefined ? null : (
					<div className={styles.bar}>
						<Button hierarchy="primary" iconStart={<AddIcon />} onClick={() => setPicked({ kind: "new" })}>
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
												{task.session === "" ? null : (
													<span className={styles.linked}>{t("inSession")}</span>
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
			{narrow && details !== null ? (
				<PhoneSheet onClose={close} title={t(picked?.kind === "new" ? "newTask" : "task")}>
					{details}
				</PhoneSheet>
			) : (
				details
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

/** A new task's title, description and files, added to To do. On a phone the sheet around it has the head. */
function NewTask({
	write,
	fresh,
	narrow,
	onChange,
	onClose,
	onMade,
}: {
	readonly write: Write;
	readonly fresh: Fresh;
	readonly narrow: boolean;
	readonly onChange: (change: (now: Fresh) => Fresh) => void;
	readonly onClose: () => void;
	readonly onMade: (task: string, files: readonly File[]) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { title, description, files } = fresh;
	const addFiles = (more: readonly File[]) => onChange((now) => ({ ...now, files: [...now.files, ...more] }));
	const descriptionField = useRef<HTMLTextAreaElement>(null);
	const add = () => {
		if (title.trim() === "") return;
		void action
			.run((ctx) => write.add({ title: title.trim(), description }, ctx))
			.then((result) => {
				if (result.kind === "done") onMade(result.value.task, files);
			});
	};
	return (
		<aside aria-label={t("newTask")} className={styles.details} {...filesTaken(addFiles)}>
			{narrow ? null : (
				<header className={styles.detailsHead}>
					<span className={styles.name}>{t("newTask")}</span>
					<span className={styles.spacer} />
					<IconButton aria-label={t("close")} density="default" onClick={onClose}>
						<CloseIcon />
					</IconButton>
				</header>
			)}
			<Input
				aria-label={t("title")}
				autoFocus
				onChange={(event) => {
					const next = event.currentTarget.value;
					onChange((now) => ({ ...now, title: next }));
				}}
				onKeyDown={(event) => {
					if (event.key === "Enter") add();
				}}
				placeholder={t("title")}
				value={title}
			/>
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
				<AttachButton onFiles={addFiles} />
				<FieldMic field={descriptionField} />
			</div>
		</aside>
	);
}

/**
 * A task's details: its title (saved on Enter or leaving the field), its column, its description (saved with Save,
 * against the version it was read at: an edit made meanwhile refuses it, the text kept), its attachments, Delete. On a
 * phone the sheet around it has the head.
 */
function TaskDetails({
	task,
	attachments,
	board,
	attach,
	write,
	dispatch,
	draft,
	narrow,
	onDraft,
	onLeave,
	onClose,
}: {
	readonly task: Task;
	readonly attachments: readonly Attachment[];
	readonly board: Reads | undefined;
	readonly attach: ((task: string, files: readonly File[]) => void) | undefined;
	readonly write: Write | undefined;
	readonly dispatch: Dispatch | undefined;
	/** The description being written; `undefined`: not being written. */
	readonly draft: Draft | undefined;
	readonly narrow: boolean;
	readonly onDraft: (next: (now: Draft | undefined) => Draft | undefined) => void;
	/** The details went with a title typed and not saved. */
	readonly onLeave: (title: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const links = useLinks();
	const openSession = (session: string) => links.open({ kind: "workspace", workspace: session as WorkspaceId });
	const [title, setTitle] = useState(task.title);
	const descriptionField = useRef<HTMLTextAreaElement>(null);
	// Another's change of the title shows unless one is being written.
	useEffect(() => setTitle(task.title), [task.title]);
	const saveTitle = () => {
		const next = title.trim();
		if (write === undefined || next === "" || next === task.title) return;
		saved.current = next;
		void action.run((ctx) => write.update({ task: task.task, title: next }, ctx));
	};
	// A sheet closed by a swipe or Back takes the field away without leaving it first: its title is saved all the same.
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
		if (write === undefined || draft === undefined) return;
		void action
			.run((ctx: Context) => write.describe({ task: task.task, markdown: draft.text, version: draft.version }, ctx))
			.then((result) => {
				if (result.kind === "done") onDraft(() => undefined);
				// Refused because it changed meanwhile: the text stays, now against the version shown, so Save replaces it.
				else if (result.kind === "failed")
					onDraft((now) => (now === undefined ? now : { text: now.text, version: task.version }));
			});
	};
	const addFiles = attach === undefined ? undefined : (files: readonly File[]) => attach(task.task, files);
	const options = COLUMNS.map((value) => ({ value, label: t(value) }));
	return (
		<aside
			aria-label={task.title}
			className={styles.details}
			data-kanban-details={task.task}
			{...filesTaken(addFiles)}
		>
			<header className={styles.detailsHead}>
				<Input
					aria-label={t("title")}
					className={styles.titleInput}
					disabled={write === undefined}
					onBlur={saveTitle}
					onChange={(event) => setTitle(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") saveTitle();
					}}
					value={title}
				/>
				{narrow ? null : (
					<IconButton aria-label={t("close")} density="default" onClick={onClose}>
						<CloseIcon />
					</IconButton>
				)}
			</header>
			<RowList>
				<PickRow<Column>
					label={t("status")}
					onPick={
						write === undefined
							? undefined
							: (column) => void action.run((ctx) => write.update({ task: task.task, column }, ctx))
					}
					options={options}
					pending={action.pending}
					presentation="dropdown"
					value={task.column}
				/>
			</RowList>
			<div className={styles.actions}>
				{task.session !== "" ? (
					<Button hierarchy="secondary" iconStart={<OpenInNewIcon />} onClick={() => openSession(task.session)}>
						{t("openSession")}
					</Button>
				) : dispatch === undefined ? null : (
					<Button
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => dispatch.takeIntoWork({ task: task.task }, ctx))}
						pending={action.pending}
					>
						{t("takeIntoWork")}
					</Button>
				)}
				<span className={styles.spacer} />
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
			<TextArea
				aria-label={t("description")}
				className={styles.text}
				disabled={write === undefined}
				onChange={(event) => {
					const text = event.currentTarget.value;
					onDraft((now) => ({ text, version: now?.version ?? task.version }));
				}}
				placeholder={t("noDescription")}
				ref={descriptionField}
				value={draft?.text ?? task.description}
			/>
			{board === undefined || attachments.length === 0 ? null : (
				<Attachments board={board} files={attachments} write={write} />
			)}
			<ErrorLine text={action.error} />
			{write === undefined ? null : (
				<div className={styles.foot}>
					<Button
						disabled={draft === undefined}
						hierarchy="primary"
						onClick={saveDescription}
						pending={action.pending}
					>
						{t("save")}
					</Button>
					{draft === undefined ? null : (
						<Button hierarchy="tertiary" onClick={() => onDraft(() => undefined)}>
							{t("cancel")}
						</Button>
					)}
					<span className={styles.spacer} />
					{addFiles === undefined ? null : <AttachButton onFiles={addFiles} />}
					<FieldMic field={descriptionField} />
				</div>
			)}
		</aside>
	);
}
