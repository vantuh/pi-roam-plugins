// What a person wrote on a board and hasn't saved, kept per board, person and device in page slots: closing a task, going
// to another page, an apply and a reload lose none of it. It goes once it is saved or thrown away. A save names what it
// takes the place of, and the server refuses it when somebody else changed that meanwhile: the words stay, and only what
// the person was told of is replaced by the next save.

import { CopyButton, Notice } from "@earendil-works/elanor-react";
import {
	bool,
	type Context,
	int,
	isChordError,
	map,
	nullable,
	obj,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import {
	type Action,
	type Owned,
	plugin,
	type SlotValue,
	slotOf,
	useAction,
	useHost,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import { type ChangedTo, Column, type Task } from "../contract.ts";
import { messages } from "../messages.ts";

const web = plugin("vantuh.kanban");

/** Words not saved; `from`: what they take the place of; `told`: the person knows that it isn't what they began with. */
type Words<From> = { readonly text: string; readonly from: From; readonly told: boolean };

/** What is not saved of a task: its title, as it was; its description, by its version. */
const Draft = obj({
	/** The task's title, to name it by once it is gone. */
	of: str(),
	title: nullable(obj({ text: str(), from: str(), told: bool() })),
	description: nullable(obj({ text: str(), from: int(), told: bool() })),
});
type Draft = Static<typeof Draft>;

const DraftSlot = web.pageSlot<Readonly<Record<string, Draft>>>("drafts", {
	initial: {},
	stored: { version: 1, schema: map(Draft), evict: "last" },
});

/** A board's drafts by task; `of` answers what is there now, also from a call that began before. */
export type Drafts = {
	readonly all: Readonly<Record<string, Draft>>;
	readonly of: (task: string) => Draft | undefined;
	readonly put: (task: Pick<Task, "task" | "title">, words: Partial<Pick<Draft, "title" | "description">>) => void;
	readonly drop: (task: string) => void;
};

export function useDrafts(board: string): Drafts {
	const slot = slotOf(useHost(), DraftSlot, board);
	const [all] = usePageSlot(DraftSlot, board);
	const drop = (task: string) => void slot.set(({ [task]: _, ...others }) => others);
	return {
		all,
		of: (task) => slot.read()[task],
		put: ({ task, title: of }, words) => {
			const { title = null, description = null } = { ...slot.read()[task], ...words };
			const next = { of, title, description };
			if (title === null && description === null) drop(task);
			else slot.set((now) => ({ ...now, [task]: next }));
		},
		drop,
	};
}

/** A new task being written; its files are apart, as only the page can hold them. */
const Fresh = obj({ title: str(), column: Column, description: str() });
export type Fresh = Static<typeof Fresh>;
const NOTHING: Fresh = { title: "", column: "todo", description: "" };

const FreshSlot = web.pageSlot<Fresh>("new-task", {
	initial: NOTHING,
	stored: { version: 1, schema: Fresh, evict: "last" },
});
/** Its files (`File`): the browser's own objects and no code of ours, which is what a slot must not hold. */
const FilesSlot = web.pageSlot<SlotValue>("new-task-files", { initial: [] });

/** The new task being written on a board; `now` answers it also from a call that began before. */
export function useFresh(board: string) {
	const host = useHost();
	const files = slotOf(host, FilesSlot, board);
	const [fresh, setFresh] = usePageSlot(FreshSlot, board);
	const [held] = usePageSlot(FilesSlot, board);
	const filesOf = (value: SlotValue) => value as unknown as readonly File[];
	return {
		fresh,
		files: filesOf(held),
		setFresh,
		setFiles: (change: (now: readonly File[]) => readonly File[]) =>
			void files.set((now) => change(filesOf(now)) as unknown as SlotValue),
		now: () => ({ ...slotOf(host, FreshSlot, board).read(), files: filesOf(files.read()) }),
		clear: () => {
			setFresh(NOTHING);
			files.set([]);
		},
	};
}

/**
 * Saves words of a draft through `send`, which answers what is there after it. One save at a time: one asked for
 * meanwhile goes after it, with what is written by then, unless the first was refused. The board stays held for it, so it
 * ends also when its task or the whole board is closed.
 */
export function useSaving<Write extends Owned, From extends string | number>(
	write: Write | undefined,
	words: { readonly read: () => Words<From> | null; readonly put: (next: Words<From> | null) => void },
	send: (write: Write, words: Words<From>, ctx: Context) => Promise<From>,
): { readonly action: Action; readonly save: () => Promise<boolean> } {
	const action = useAction(write);
	const running = useRef<"no" | "yes" | "again">("no");
	const save = async (): Promise<boolean> => {
		const sent = words.read();
		if (sent === null) return true;
		if (write === undefined) return false;
		if (running.current !== "no") {
			running.current = "again";
			return false;
		}
		running.current = "yes";
		const result = await action.overlap(async (ctx) => {
			try {
				return { from: await send(write, sent, ctx), told: false };
			} catch (error) {
				const now = changedTo(error);
				if (now === undefined) throw error;
				return { from: now as From, told: true };
			}
		});
		const again = running.current === ("again" as string);
		running.current = "no";
		// Refused for another reason: they still take the place of what they did before.
		if (result.kind === "failed") return false;
		const { from, told } = result.value;
		const now = words.read();
		words.put(now === null || (!told && now.text === sent.text) ? null : { text: now.text, from, told });
		if (told) return false;
		return again ? save() : true;
	};
	return { action, save };
}

/** What is there now, where the server refused a save because somebody else changed it (`ChangedTo`). */
function changedTo(error: unknown): ChangedTo["now"] | undefined {
	const details = isChordError(error, "invalid") ? error.details : undefined;
	return (details as Partial<ChangedTo> | undefined)?.now;
}

/** Tells of the words written in tasks that are gone since, until they are thrown away. */
export function LostDrafts({ drafts, tasks }: { readonly drafts: Drafts; readonly tasks: readonly Task[] }) {
	const { t } = useMessages(messages);
	return Object.entries(drafts.all)
		.filter(([id]) => !tasks.some(({ task }) => task === id))
		.map(([task, { of, title, description }]) => (
			<Notice.Root data-kanban-lost={task} key={task} semantic="warning">
				<Notice.Icon />
				<Notice.Title>{t("taskDeleted", of)}</Notice.Title>
				<Notice.Actions>
					<CopyButton
						density="compact"
						value={[title?.text, description?.text].filter((text) => text).join("\n\n")}
					>
						{t("copyText")}
					</CopyButton>
					<Notice.Action onClick={() => drafts.drop(task)}>{t("discard")}</Notice.Action>
				</Notice.Actions>
			</Notice.Root>
		));
}
