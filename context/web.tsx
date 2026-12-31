// What the context holds, in the popover of Pi Roam's own context figure under the composer: below what Pi says there,
// the system prompt's sections, the tools and the messages, each with its size. The figure, its number and its popover
// stay Pi's. Session Info's source on the session's worker is asked only while the popover is open, and again at each
// new entry. Without an answer (no Configure, Session Info off, nothing sent yet) Pi's own popover stands alone.

import { Button } from "@earendil-works/elanor-react";
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	createPortal,
	PageConnection,
	useAction,
	useHeld,
	useMessages,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { SessionInfoPane } from "@earendil-works/pi-roam/v1/web/debug";
import { type ComposerButtonProps, composerPart, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { guarded } from "../projects/wrap.tsx";
import { breakdownOf, type Part, totalOf } from "./breakdown.ts";
import styles from "./context.module.css";
import { messages } from "./messages.ts";
import { contextPlugin } from "./plugin.ts";
import { type ConversationDetail, SessionDebug } from "./session-info.ts";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "footer",
		part: contextPlugin.id("breakdown"),
		component: guarded("context", ContextPart),
	});
	self.contribute(Translations, messages.translations);
});

const NO_READ = [] as const;
const VIEW = ["view"] as const;

function ContextPart({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	if (session === undefined || conversation === undefined) return null;
	return <InPopup conversation={conversation} key={conversation} session={session} />;
}

/** Draws nothing in the footer: it stands there to find Pi's figure beside it, and draws into that one's popover. */
function InPopup({ session, conversation }: { session: SessionId; conversation: ConversationKey }) {
	const mark = useRef<HTMLSpanElement>(null);
	const { popup, open } = usePiPopup(mark);
	const detail = useDetail(session, conversation, popup, open);
	return (
		<>
			<span hidden ref={mark} />
			{popup === null || detail === null
				? null
				: createPortal(<Detail conversation={conversation} detail={detail} mark={mark} />, popup)}
		</>
	);
}

/** Pi's context figure in the footer around `mark`: by Pi's marks, so without them there is none. */
const figureBeside = (mark: HTMLElement | null) =>
	mark?.closest("[data-composer-footer]")?.querySelector<HTMLElement>('[data-figure="context"]') ?? null;

/** That figure's popover, each opening a new element; the last one stays while it fades out, `open` no more. */
function usePiPopup(mark: RefObject<HTMLElement | null>): { popup: Element | null; open: boolean } {
	const [state, setState] = useState<{ popup: Element | null; open: boolean }>({ popup: null, open: false });
	useEffect(() => {
		const footer = mark.current?.closest("[data-composer-footer]");
		// A phone folds what doesn't fit into its More popover, outside the footer.
		if (footer === null || footer === undefined) return;
		const look = () => {
			const figure = figureBeside(mark.current);
			const id = figure?.getAttribute("aria-expanded") === "true" ? figure.getAttribute("aria-controls") : null;
			const found = id === null ? null : document.getElementById(id);
			// How far its stylesheet may move it to the right, to stand over the middle of the figure.
			if (figure !== null && found !== null)
				found.style.setProperty("--vantuh-room", `${innerWidth - figure.getBoundingClientRect().right}px`);
			setState((last) => {
				if (found === null) return last.open ? { ...last, open: false } : last;
				return last.open && last.popup === found ? last : { popup: found, open: true };
			});
		};
		look();
		const observer = new MutationObserver(look);
		observer.observe(footer, { attributeFilter: ["aria-expanded", "aria-controls"], subtree: true });
		return () => observer.disconnect();
	}, [mark]);
	return state;
}

/**
 * What Session Info reads of the conversation, asked while `popup` is `open`, at each new entry again. Another opening
 * starts with the last answer if nothing was said since. A question on its way when the connection ends is lost (a phone
 * that wakes has a dead one), so it is asked again once the page is connected. `null` where it can't be had: Pi's
 * popover needs no word about that.
 */
function useDetail(session: SessionId, conversation: ConversationKey, popup: Element | null, open: boolean) {
	const hold = useHeld(SessionDebug, open ? { session } : undefined, NO_READ);
	const view = useHeld(AgentConversation, open ? { session, conversation } : undefined, VIEW);
	const debug = hold.kind === "ready" ? hold.held.can.configure : undefined;
	const refused = hold.kind === "unavailable" || hold.kind === "failed" || (hold.kind === "ready" && !debug);
	const newest =
		view.kind === "ready" ? (view.held.data.view as ConversationView | null)?.entries.at(-1)?.id : undefined;
	const connected = useRegistry(PageConnection) === "connected";
	const { overlap } = useAction(debug);
	const [last, setLast] = useState<{ detail: ConversationDetail; popup: Element | null; newest: number } | null>(null);
	useEffect(() => {
		if (!connected || debug === undefined || newest === undefined) return;
		let current = true;
		// Cast: `conversation` answers a `ConversationDetail`, `unknown` on the wire.
		void overlap(async (ctx) => (await debug.conversation({ conversation }, ctx)) as ConversationDetail).then(
			(answer) => {
				if (current) setLast(answer.kind === "done" ? { detail: answer.value, popup, newest } : null);
			},
		);
		return () => {
			current = false;
		};
	}, [connected, debug, conversation, popup, newest, overlap]);
	return last === null || refused || (last.popup !== popup && last.newest !== newest) ? null : last.detail;
}

type DetailProps = {
	readonly detail: ConversationDetail;
	readonly conversation: ConversationKey;
	readonly mark: RefObject<HTMLElement | null>;
};

function Detail({ detail, conversation, mark }: DetailProps) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const found = useMemo(
		() =>
			breakdownOf(detail, {
				user: t("user"),
				assistant: t("assistant"),
				toolResult: t("toolResult"),
				messages: (count) => t("messageCount", count),
				results: (count) => t("resultCount", count),
			}),
		[detail, t],
	);
	if (found === undefined) return null;
	const { sections, tools, messages: said, messageCount } = found;
	return (
		<div className={styles.detail} data-vantuh-context="">
			<Group count={t("sections", sections.length)} parts={sections} title={t("prompt")} />
			<Group count={t("toolCount", detail.prompt.tools.length)} parts={tools} title={t("tools")} />
			<Group count={t("count", messageCount)} parts={said} title={t("messages")} />
			<p className={styles.note}>{t("note")}</p>
			{side === undefined ? null : (
				<Button
					className={styles.link}
					density="compact"
					hierarchy="tertiary"
					onClick={() => {
						// Closes the popover.
						figureBeside(mark.current)?.click();
						side.open(SessionInfoPane, { section: "context", conversation });
					}}
				>
					{t("sessionInfo")}
				</Button>
			)}
		</div>
	);
}

function Group({ title, count, parts }: { title: string; count: string; parts: readonly Part[] }) {
	const { t } = useMessages(messages);
	if (parts.length === 0) return null;
	const biggest = Math.max(1, ...parts.map((part) => part.chars));
	return (
		<section className={styles.group}>
			<h3 className={styles.groupHead}>
				<span aria-hidden className={styles.swatch} />
				<span className={styles.groupTitle}>{title}</span>
				<span>{count}</span>
				<span className={styles.total}>{t("tokens", totalOf(parts))}</span>
			</h3>
			{parts.map((part) => (
				<Row biggest={biggest} key={part.name} part={part} />
			))}
		</section>
	);
}

/** A row; what it folds opens under it. */
function Row({ part, biggest }: { part: Part; biggest: number }) {
	if (part.parts === undefined)
		return (
			<div className={styles.row}>
				<Cells biggest={biggest} part={part} />
			</div>
		);
	return (
		<details className={styles.fold}>
			<summary className={styles.row}>
				<Cells biggest={biggest} part={part} />
			</summary>
			<div className={styles.children}>
				{part.parts.map((child) => (
					<div className={styles.row} key={child.name}>
						<Cells biggest={biggest} part={child} />
					</div>
				))}
			</div>
		</details>
	);
}

/** Its name, a preview of its text, its share of the biggest row (not of the window) and its tokens. */
function Cells({ part, biggest }: { part: Part; biggest: number }) {
	const { t } = useMessages(messages);
	return (
		<>
			<span className={styles.name}>
				<Name name={part.name} short={part.short ?? part.name} />
			</span>
			<span className={styles.preview}>{part.preview}</span>
			<span aria-hidden className={styles.bar}>
				<span style={{ inlineSize: `${Math.min(100, (part.chars / biggest) * 100)}%` }} />
			</span>
			<span className={styles.tokens}>{t("tokens", part.chars)}</span>
		</>
	);
}

/** `short` for the eye, the whole name for the pointer and for screen readers. */
function Name({ name, short }: { name: string; short: string }) {
	return (
		<>
			<span aria-hidden={short !== name} className={styles.short} title={name}>
				<bdi>{short}</bdi>
			</span>
			{short === name ? null : <span className={styles.srOnly}>{name}</span>}
		</>
	);
}
