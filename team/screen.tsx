// The team's view: the way to Main, its tasks with what each does now, what Main remembers, and how work lands. Changes of
// how it lands are saved together, as the server checks them against the repository together.

import { Button, TextArea } from "@earendil-works/elanor-react";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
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
import { type ReactNode, useState } from "react";
import { type MemoryLine, OVER, type Settings, type Task, type TeamKind } from "./contract.ts";
import { indexLine } from "./memory.ts";
import { messages } from "./messages.ts";
import styles from "./team.module.css";

type Props = ThingViewProps<typeof TeamKind, readonly ["main", "settings", "tasks", "memory"]>;
type Edit = Props["held"]["can"]["edit"];

/** The most finished tasks shown. */
const RECENT = 20;

export function TeamScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const { use, edit } = held.can;
	const { settings, tasks, memory } = held.data;
	const open = async () => {
		const made = await action.run((ctx) => use!.open({}, ctx));
		if (made.kind === "done") links.open({ kind: "workspace", workspace: made.value.session });
	};
	const now = tasks.rows.filter(({ state }) => !OVER.includes(state));
	const over = tasks.rows.filter(({ state }) => OVER.includes(state)).slice(0, RECENT);
	return (
		<div className={styles.screen} data-team-screen="">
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
			<Memories edit={edit} memory={memory} />
			<Landing edit={edit} key={JSON.stringify(settings)} settings={settings} />
		</div>
	);
}

function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
	return (
		<section className={styles.part}>
			<RowHeading>{title}</RowHeading>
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

function Memories({ memory, edit }: { readonly memory: readonly MemoryLine[]; readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const asMarkdown = async (ctx: Context) => {
		const read = await edit!.readMemories({ slugs: memory.map(({ slug }) => slug) }, ctx);
		return read.map((each) => `## ${indexLine(each)}\n\n${each.body}\n`).join("\n");
	};
	// Handed over as a promise: a browser forgets the press while the text is on its way.
	const copy = (ctx: Context) => {
		const text = asMarkdown(ctx).then((markdown) => new Blob([markdown], { type: "text/plain" }));
		return navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
	};
	return (
		<Part title={t("memory")}>
			{memory.length === 0 ? <p className={styles.quiet}>{t("noMemory")}</p> : null}
			<ul className={styles.list}>
				{memory.map(({ slug, kind, line }) => (
					<li className={styles.item} key={slug}>
						<div className={styles.words}>
							<span>{line}</span>
							<span className={styles.quiet}>
								{kind} · {slug}
							</span>
						</div>
						{edit === undefined ? null : (
							<ConfirmPopover
								act={t("forget")}
								onConfirm={async (ctx) => void (await edit.forget({ slug }, ctx))}
								text={line}
								title={t("forget")}
								trigger={<Button hierarchy="tertiary">{t("forget")}</Button>}
							/>
						)}
					</li>
				))}
			</ul>
			<ErrorLine text={action.error} />
			{memory.length === 0 || edit === undefined ? null : (
				<div>
					<Button hierarchy="secondary" onClick={() => void action.run(copy)} pending={action.pending}>
						{t("copyMemory")}
					</Button>
				</div>
			)}
		</Part>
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
