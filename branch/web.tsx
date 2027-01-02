// The git branch where a conversation works, as a badge in the session composer's footer, and its menu: the repository's
// local branches to search and switch to, and Create branch "<query>" while the query names none. A branch another
// worktree has checked out moves the conversation there (Configure's `moveLocation`) instead of switching. The badge
// follows the conversation: it asks again whenever an entry is committed (the agent may switch branches itself).

import { SearchableDropdown } from "@earendil-works/elanor-react";
import { type Context, defineFacet, type SessionId, Translations, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	CallSplitIcon,
	type ConversationView,
	ErrorLine,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation, useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { guarded } from "../projects/wrap.tsx";
import styles from "./branch.module.css";
import { type Branch, Branches, type Checkout } from "./contract.ts";
import { messages } from "./messages.ts";
import { branchPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "footer", part: branchPlugin.id("badge"), component: guarded("branch", BranchPart) });
	self.contribute(Translations, messages.translations);
});

/** The badge of the composer's conversation; nothing outside a session's composer. */
function BranchPart({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	if (session === undefined || conversation === undefined) return null;
	return <BranchBadge conversation={conversation} session={session} />;
}

const NO_READ = [] as const;
const VIEW = ["view"] as const;

/** The badge of `session`'s `conversation`, once its location is known and is in a repository. */
function BranchBadge({
	session,
	conversation,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
}) {
	const { t } = useMessages(messages);
	const location = useConversationLocation(session, conversation);
	const at = location.kind === "ready" ? location.chosen : null;
	const hold = useHeld(Branches, { session }, NO_READ);
	const branches = hold.kind === "ready" ? hold.held.plain : undefined;
	const turn = useNewestEntry(session, conversation);
	const [asks, setAsks] = useState(0);
	const askAgain = useCallback(() => setAsks((count) => count + 1), []);
	const [checkout, setCheckout] = useState<Checkout>(null);
	const action = useAction();
	const ask = useEffectEvent((signal: AbortSignal) => {
		if (branches === undefined || at === null) return;
		void action
			.overlap((ctx) => branches.current({ at }, ctx))
			.then((result) => {
				if (!signal.aborted && result.kind === "done") setCheckout(result.value);
			});
	});
	const folder = at === null ? undefined : `${at.machine}\0${at.folder}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked again for a new folder, entry or `askAgain`.
	useEffect(() => {
		if (folder === undefined || branches === undefined) return;
		const aborted = new AbortController();
		ask(aborted.signal);
		return () => aborted.abort();
	}, [folder, branches, turn, asks]);
	// Somebody may have switched it elsewhere, in a terminal, while the page was behind.
	useEffect(() => {
		const back = () => {
			if (document.visibilityState === "visible") askAgain();
		};
		document.addEventListener("visibilitychange", back);
		window.addEventListener("focus", back);
		return () => {
			document.removeEventListener("visibilitychange", back);
			window.removeEventListener("focus", back);
		};
	}, [askAgain]);
	if (at === null || branches === undefined || checkout === null) return null;
	if (checkout === "unreachable")
		return (
			<span data-vantuh-branch="" title={t("unreachable")}>
				<span className={`${styles.away} ${styles.name}`}>
					<CallSplitIcon aria-hidden className={styles.icon} /> {t("away")}
				</span>
			</span>
		);
	return (
		<BranchMenu
			askAgain={askAgain}
			at={at}
			branches={branches}
			conversation={conversation}
			current={checkout.branch}
			session={session}
		/>
	);
}

/** The id of `conversation`'s newest committed entry: a new one asks for the branch again. */
function useNewestEntry(session: SessionId, conversation: ConversationKey): number | undefined {
	const hold = useHeld(AgentConversation, { session, conversation }, VIEW);
	const view = hold.kind === "ready" ? (hold.held.data.view as ConversationView | null) : null;
	return view?.entries.at(-1)?.id;
}

/** One row of the menu: a local branch, or the new one the query names. */
type Row =
	| { readonly kind: "branch"; readonly name: string; readonly worktree: string | null }
	| { readonly kind: "create"; readonly name: string };

type BranchesApi = NonNullable<
	Extract<ReturnType<typeof useHeld<typeof Branches>>, { readonly kind: "ready" }>["held"]["plain"]
>;

/** The badge's trigger and its searchable menu. */
function BranchMenu({
	session,
	conversation,
	at,
	branches,
	current,
	askAgain,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
	readonly at: Location;
	readonly branches: BranchesApi;
	readonly current: string;
	readonly askAgain: () => void;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [list, setList] = useState<readonly Branch[] | undefined>(undefined);
	const agent = useSessionAgent(session, NO_READ);
	const configure = agent.kind === "ready" ? agent.held.can.configure : undefined;
	const load = useAction(branches);
	const act = useAction();
	// `overlap` is one function per visit: the action's state changing (pending) asks nothing again.
	const { overlap } = load;
	useEffect(() => {
		if (!open) return;
		const aborted = new AbortController();
		setList(undefined);
		void overlap((ctx) => branches.list({ at }, withAbortSignal(aborted.signal, ctx))).then((result) => {
			if (!aborted.signal.aborted && result.kind === "done") setList(result.value);
		});
		return () => aborted.abort();
	}, [open, at, branches, overlap]);
	const rows = useMemo((): readonly Row[] => {
		if (list === undefined) return [];
		const named: Row[] = list.map((each) => ({ kind: "branch", name: each.name, worktree: each.worktree }));
		const wanted = query.trim();
		// Git's names are case-sensitive: `Main` is not `main`. Only once the list is in, so nothing is made by mistake.
		if (wanted !== "" && !list.some((each) => each.name === wanted)) named.push({ kind: "create", name: wanted });
		return named;
	}, [list, query]);
	const value = useMemo((): Row => ({ kind: "branch", name: current, worktree: null }), [current]);
	const pick = (row: Row | null) => {
		if (row === null || (row.kind === "branch" && row.name === current)) return;
		void act
			.run(async (ctx: Context) => {
				if (row.kind === "create")
					return { moved: false, ...(await branches.create({ at, branch: row.name }, ctx)) };
				const moved = await branches.checkout({ at, branch: row.name }, ctx);
				if (moved.worktree === null) return { moved: false, branch: moved.branch };
				if (configure === undefined) throw new Error(t("moved", moved.worktree, moved.branch));
				await configure.moveLocation(
					{ conversation, location: { machine: at.machine, folder: moved.worktree } },
					ctx,
				);
				return { moved: true, branch: moved.branch };
			})
			.then((result) => {
				if (result.kind !== "done") return;
				setOpen(false);
				setQuery("");
				askAgain();
			});
	};
	const label = current === "HEAD" ? t("detached") : current;
	return (
		<span data-vantuh-branch="">
			<SearchableDropdown.Root<Row>
				inputValue={query}
				isItemEqualToValue={(item, other) => item.kind === other.kind && item.name === other.name}
				itemToStringLabel={(row) => row.name}
				items={rows}
				onInputValueChange={setQuery}
				onOpenChange={(next) => {
					setOpen(next);
					if (next) askAgain();
					else setQuery("");
				}}
				onValueChange={pick}
				open={open}
				value={value}
			>
				<SearchableDropdown.Trigger
					className={styles.trigger}
					density="compact"
					title={t("badgeTitle", label)}
					variant="ghost"
				>
					<CallSplitIcon aria-hidden className={styles.icon} />
					<span className={styles.name}>{label}</span>
				</SearchableDropdown.Trigger>
				<SearchableDropdown.Portal>
					<SearchableDropdown.Positioner align="center">
						<SearchableDropdown.Popup
							aria-label={t("branches")}
							className={styles.popup}
							data-vantuh-branch-popup=""
						>
							<SearchableDropdown.InputGroup>
								<SearchableDropdown.Input aria-label={t("search")} placeholder={t("search")} />
							</SearchableDropdown.InputGroup>
							{list === undefined ? <div className={styles.note}>{t("loading")}</div> : null}
							{list === undefined ? null : <SearchableDropdown.Empty>{t("noneFound")}</SearchableDropdown.Empty>}
							<SearchableDropdown.List
								aria-label={t("branches")}
								className={styles.list}
								data-vantuh-branch-list=""
							>
								{(row: Row) => (
									<SearchableDropdown.Item key={`${row.kind}:${row.name}`} value={row}>
										<span className={styles.item}>
											<span className={styles.name}>
												{row.kind === "create" ? t("create", row.name) : row.name}
											</span>
											{row.kind === "branch" && row.worktree !== null ? (
												<span className={styles.where}>{t("inWorktree", baseName(row.worktree))}</span>
											) : null}
										</span>
										<SearchableDropdown.ItemIndicator />
									</SearchableDropdown.Item>
								)}
							</SearchableDropdown.List>
							<ErrorLine text={act.error ?? load.error} />
						</SearchableDropdown.Popup>
					</SearchableDropdown.Positioner>
				</SearchableDropdown.Portal>
			</SearchableDropdown.Root>
		</span>
	);
}

/** A folder's last name. */
function baseName(path: string): string {
	return (
		path
			.replace(/[\\/]+$/, "")
			.split(/[\\/]/)
			.at(-1) ?? path
	);
}
