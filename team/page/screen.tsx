// The team's view: the way to Main, its tasks with what each does now, what Main remembers, and how work lands. Changes of
// how it lands are saved together, as the server checks them against the repository together.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { announce, Button, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ConfirmPopover,
	ErrorLine,
	InputRow,
	PickRow,
	RowHeading,
	RowList,
	type ThingViewProps,
	useAction,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import { type MemoryLine, OVER, type Settings, type Task, type TeamKind } from "../contract.ts";
import { messages } from "../messages.ts";
import { asMarkdown } from "../store/memory.ts";
import styles from "./team.module.css";

type Props = ThingViewProps<typeof TeamKind, readonly ["main", "settings", "tasks", "memory"]>;
type Edit = Props["held"]["can"]["edit"];
/** Whoever sees the page can read. */
type Reader = NonNullable<Props["held"]["can"]["read"]>;

/** The most finished tasks shown. */
const RECENT = 20;

export function TeamScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const { read, use, edit } = held.can;
	const { settings, tasks, memory } = held.data;
	const open = async () => {
		const made = await action.run((ctx) => use!.open({}, ctx));
		if (made.kind === "done") links.open({ kind: "workspace", workspace: made.value.session });
	};
	const now = tasks.rows.filter(({ state }) => !OVER.includes(state));
	const over = tasks.rows.filter(({ state }) => OVER.includes(state)).slice(0, RECENT);
	return (
		<div className={styles.page} data-team-screen="">
			<div className={styles.column}>
				{use === undefined ? null : (
					<div>
						<Button hierarchy="primary" onClick={() => void open()} pending={action.pending}>
							{t("openMain")}
						</Button>
					</div>
				)}
				<ErrorLine text={action.error} />
				<Part title={t("tasks")}>
					{tasks.rows.length === 0 ? <p className={styles.quiet}>{t("noTasks")}</p> : null}
					<ul className={styles.list}>
						{[...now, ...over].map((task) => (
							<TaskItem edit={edit} key={task.task} task={task} />
						))}
					</ul>
				</Part>
				<Memories edit={edit} memory={memory} read={read!} />
				<Landing edit={edit} key={JSON.stringify(settings)} settings={settings} />
			</div>
		</div>
	);
}

function Part({
	title,
	end,
	children,
}: {
	readonly title: string;
	/** What can be done with the whole part, beside its title. */
	readonly end?: ReactNode;
	readonly children: ReactNode;
}) {
	return (
		<section className={styles.part}>
			<div className={styles.head}>
				<RowHeading>{title}</RowHeading>
				{end}
			</div>
			{children}
		</section>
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

function Memories({
	memory,
	read,
	edit,
}: {
	readonly memory: readonly MemoryLine[];
	readonly read: Reader;
	readonly edit: Edit;
}) {
	const { t } = useMessages(messages);
	const slugs = memory.map(({ slug }) => slug);
	return (
		<Part
			end={memory.length === 0 ? null : <Copy label={t("copyAll")} read={read} slugs={slugs} />}
			title={t("memory")}
		>
			{memory.length === 0 ? <p className={styles.quiet}>{t("noMemory")}</p> : null}
			<ul className={styles.list}>
				{memory.map((line) => (
					<MemoryItem edit={edit} key={line.slug} memory={line} read={read} />
				))}
			</ul>
		</Part>
	);
}

/** A memory's line; a press unfolds its text below it, and what can be done with it. */
function MemoryItem({
	memory: { slug, kind, line, updated },
	read,
	edit,
}: {
	readonly memory: MemoryLine;
	readonly read: Reader;
	readonly edit: Edit;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	return (
		<li className={styles.memory} data-team-memory={slug}>
			<button aria-expanded={open} className={styles.unfold} onClick={() => setOpen(!open)} type="button">
				<span className={styles.words}>
					<span>{line}</span>
					<span className={styles.quiet}>
						{kind} · {slug}
					</span>
				</span>
			</button>
			{open ? (
				<div className={styles.unfolded}>
					<MemoryText read={read} slug={slug} updated={updated} />
					<div className={styles.acts}>
						<span className={styles.quiet}>{t("changedAt", updated)}</span>
						<Copy label={t("copyMemory")} read={read} slugs={[slug]} />
						{edit === undefined ? null : (
							<ConfirmPopover
								act={t("forget")}
								onConfirm={async (ctx) => void (await edit.forget({ slug }, ctx))}
								text={line}
								title={t("forget")}
								trigger={<Button hierarchy="tertiary">{t("forget")}</Button>}
							/>
						)}
					</div>
				</div>
			) : null}
		</li>
	);
}

/** The whole text, read when it shows and again when Main changes it (`updated`); until then the one before stays. */
function MemoryText({
	slug,
	updated,
	read,
}: {
	readonly slug: string;
	readonly updated: number;
	readonly read: Reader;
}) {
	const { overlap, error } = useAction();
	const [body, setBody] = useState("");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `updated` says that there is another text to read.
	useEffect(() => {
		let old = false;
		void overlap((ctx) => read.readMemories({ slugs: [slug] }, ctx)).then((result) => {
			if (!old && result.kind === "done") setBody(result.value[0]?.body ?? "");
		});
		return () => {
			old = true;
		};
	}, [overlap, read, slug, updated]);
	return (
		<div className={styles.text}>
			<Markdown components={imageLinks} text={body} />
			<ErrorLine text={error} />
		</div>
	);
}

/** How long a button says that it copied. */
const COPIED_MS = 2_000;

/** Copies the memories `slugs` as Markdown, whole. */
function Copy({ slugs, label, read }: { readonly slugs: string[]; readonly label: string; readonly read: Reader }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = async (button: Element) => {
		setCopied(false);
		const done = await action.run((ctx) => {
			const text = read
				.readMemories({ slugs }, ctx)
				.then((memories) => new Blob([memories.map(asMarkdown).join("\n")], { type: "text/plain" }));
			// Handed over as a promise: a browser forgets the press while the text is on its way.
			return navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
		});
		if (done.kind !== "done") return;
		setCopied(true);
		announce(t("copied"), button);
	};
	return (
		<>
			<Button hierarchy="tertiary" onClick={(event) => void copy(event.currentTarget)} pending={action.pending}>
				{copied ? t("copied") : label}
			</Button>
			<ErrorLine text={action.error} />
		</>
	);
}

const linesOf = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "");

function Landing({ settings, edit }: { readonly settings: Settings; readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [now, setNow] = useState({
		...settings,
		setup: settings.setup.join("\n"),
		checks: settings.checks.join("\n"),
	});
	const set = (change: Partial<typeof now>) => setNow((before) => ({ ...before, ...change }));
	const { folder, mode, target, base, pattern, remote, setup, checks } = now;
	const wanted = { folder, mode, target, base, pattern, remote, setup: linesOf(setup), checks: linesOf(checks) };
	const { models: _, ...stored } = settings;
	const changed = JSON.stringify(wanted) !== JSON.stringify({ ...wanted, ...stored });
	return (
		<Part title={t("landing")}>
			<RowList>
				<PickRow
					label={t("mode")}
					onPick={edit === undefined ? undefined : (mode) => set({ mode })}
					options={[
						{ value: "main", label: t("modeMain") },
						{ value: "feature", label: t("modeFeature") },
					]}
					value={mode}
				/>
				<InputRow label={t("folder")} onChange={(folder) => set({ folder })} value={folder} />
				{mode === "main" ? (
					<InputRow label={t("target")} onChange={(target) => set({ target })} value={target} />
				) : (
					<>
						<InputRow label={t("base")} onChange={(base) => set({ base })} value={base} />
						<InputRow
							description={t("patternHint")}
							label={t("pattern")}
							onChange={(pattern) => set({ pattern })}
							value={pattern}
						/>
						<InputRow label={t("remote")} onChange={(remote) => set({ remote })} value={remote} />
					</>
				)}
			</RowList>
			<Commands
				hint={t("checksHint")}
				label={t("checks")}
				onChange={(checks) => set({ checks })}
				value={checks}
				warning={wanted.checks.length === 0 ? t("noChecks") : undefined}
			/>
			<Commands hint={t("setupHint")} label={t("setup")} onChange={(setup) => set({ setup })} value={setup} />
			<ErrorLine text={action.error} />
			{edit === undefined ? null : (
				<div>
					<Button
						disabled={!changed}
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => edit.change({ change: wanted }, ctx))}
						pending={action.pending}
					>
						{t("save")}
					</Button>
				</div>
			)}
		</Part>
	);
}

function Commands({
	label,
	hint,
	warning,
	value,
	onChange,
}: {
	readonly label: string;
	readonly hint: string;
	readonly warning?: string | undefined;
	readonly value: string;
	readonly onChange: (value: string) => void;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: Elanor's TextArea is the control inside.
		<label className={styles.commands}>
			<span>{label}</span>
			<TextArea onChange={(event) => onChange(event.currentTarget.value)} spellCheck={false} value={value} />
			<span className={styles.quiet}>{warning ?? hint}</span>
		</label>
	);
}
