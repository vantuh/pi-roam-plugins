// The context figure in the session composer's footer, in place of the built-in one (hidden while this one shows,
// `context.module.css`): a meter and "151K/1M", and a popover with what the context holds, as pi-durable-agent's
// context meter: the model, how full the window is, each system prompt section and tool with its size (an extension's
// two or more tools fold into one row). It reads `ContextBreakdown` on the session's worker again at each new entry of
// the conversation's view and as the popover opens. The window is the chosen model's, as the built-in figure's.
// Without Configure, or before the first request carries a system prompt, it shows nothing and the built-in one stays.

import { Meter } from "@earendil-works/elanor-react";
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	Popover,
	useAction,
	useHeld,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import styles from "./context.module.css";
import { messages } from "./messages.ts";
import { type Breakdown, ContextBreakdown, type Part } from "./own.ts";
import { contextPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "footer", part: contextPlugin.id("meter"), component: ContextPart });
	self.contribute(Translations, messages.translations);
});

const NO_READ = [] as const;
const VIEW = ["view"] as const;
const CHOICE = ["model"] as const;

/** The figure of the composer's conversation; nothing outside a session's composer. */
function ContextPart({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	if (session === undefined || conversation === undefined) return null;
	return <ContextFigure conversation={conversation} session={session} />;
}

function ContextFigure({ session, conversation }: { session: SessionId; conversation: ConversationKey }) {
	const { t } = useMessages(messages);
	const hold = useHeld(ContextBreakdown, { session }, NO_READ);
	const reader = hold.kind === "ready" ? hold.held.can.configure : undefined;
	const newest = useNewestEntry(session, conversation);
	const size = useContextWindow(session, conversation);
	const popup = usePopup();
	const focus = useRef<HTMLDivElement>(null);
	const { overlap } = useAction(reader);
	const [data, setData] = useState<Breakdown | null>(null);
	useEffect(() => {
		if (reader === undefined) return;
		let current = true;
		// The newest entry and the popover's opening read again: read so the effect depends on them.
		void newest;
		void popup.open;
		// Cast: `breakdown` answers a `Breakdown` or `null`, `unknown` on the wire.
		void overlap(async (ctx) => (await reader.breakdown({ conversation }, ctx)) as Breakdown | null).then(
			(answer) => {
				if (current && answer.kind === "done") setData(answer.value);
			},
		);
		return () => {
			current = false;
		};
	}, [reader, conversation, newest, popup.open, overlap]);
	if (data === null || size === undefined || size <= 0) return null;
	const share = Math.min(1, data.used / size);
	return (
		<span className={styles.part} data-vantuh-context="">
			<Popover.Root popup={popup}>
				<Popover.Trigger aria-label={t("figureName", data.used, size, data.estimate)} className={styles.trigger}>
					<ShareMeter share={share} />
					<span>
						{data.estimate ? "≈" : null}
						{t("figure", data.used, size)}
					</span>
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="center" side="top" sideOffset={4}>
						{/* The popup itself takes the focus as it opens: no fold row looks chosen before the reader chose one. */}
						<Popover.Popup className={styles.popup} initialFocus={focus} ref={focus}>
							<Detail data={data} share={share} size={size} />
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
		</span>
	);
}

/** The id of the newest entry of the conversation's view: a new one is a commit the breakdown may have changed with. */
function useNewestEntry(session: SessionId, conversation: ConversationKey): number | undefined {
	const hold = useHeld(AgentConversation, { session, conversation }, VIEW);
	const view = hold.kind === "ready" ? (hold.held.data.view as ConversationView | null) : null;
	return view?.entries.at(-1)?.id;
}

/** The context window of the conversation's chosen model, as the built-in figure finds it. */
function useContextWindow(session: SessionId, conversation: ConversationKey): number | undefined {
	const own = useHeld(ConversationChoice, { session, conversation }, CHOICE);
	const choice = own.kind === "ready" ? own.held.data.model : null;
	const offered = useSessionModels(session, "own");
	if (choice === null || offered.kind !== "ready") return undefined;
	const row = offered.rows.find(({ provider }) => provider === choice.provider);
	return row?.models.find((info) => info.model === choice.model)?.contextWindow ?? undefined;
}

/** A share as a meter: warning from 80%, negative from 95%, as the built-in figure's. `wide`: the popover's. */
function ShareMeter({ share, wide }: { share: number; wide?: boolean }) {
	const semantic = share < 0.8 ? "neutral" : share < 0.95 ? "warning" : "negative";
	return (
		<Meter.Root aria-hidden className={styles.meter} render={<span />} semantic={semantic} value={share * 100}>
			<Meter.Track className={wide === true ? styles.wideTrack : styles.track} render={<span />}>
				<Meter.Indicator className={semantic === "neutral" ? styles.neutral : undefined} render={<span />} />
			</Meter.Track>
		</Meter.Root>
	);
}

function Detail({ data, share, size }: { data: Breakdown; share: number; size: number }) {
	const { t } = useMessages(messages);
	const note = data.estimate ? t("noteEstimate") : data.calibrated ? t("noteCalibrated") : t("noteRaw");
	return (
		<div className={styles.detail}>
			<Popover.Title className={styles.srOnly}>{t("context")}</Popover.Title>
			<dl className={styles.head}>
				{data.model === null ? null : (
					<>
						<dt>{t("model")}</dt>
						<dd>{data.model}</dd>
					</>
				)}
				<dt>{t("context")}</dt>
				<dd className={styles.fill}>
					<span>{t("used", data.used, size, data.estimate)}</span>
					<ShareMeter share={share} wide />
					<span>{t("percent", share)}</span>
				</dd>
			</dl>
			<Group parts={data.sections} title={t("prompt")} unit={(count) => t("sections", count)} />
			<Group parts={data.tools} title={t("tools")} unit={(count) => t("toolCount", count)} />
			<p className={styles.note}>{note}</p>
		</div>
	);
}

function Group({ title, unit, parts }: { title: string; unit: (count: number) => string; parts: readonly Part[] }) {
	const { t } = useMessages(messages);
	const total = parts.reduce((sum, part) => sum + part.tokens, 0);
	const biggest = Math.max(1, ...parts.map((part) => part.tokens));
	const count = parts.reduce((sum, part) => sum + (part.parts?.length ?? 1), 0);
	return (
		<section className={styles.group}>
			<h3 className={styles.groupHead}>
				<span aria-hidden className={styles.swatch} />
				<span className={styles.groupTitle}>{title}</span>
				<span>{unit(count)}</span>
				<span className={styles.total}>{t("tokens", total)}</span>
			</h3>
			{parts.map((part) => (
				<Row biggest={biggest} key={part.name} part={part} />
			))}
		</section>
	);
}

/** A row; an extension's tools fold open under theirs. */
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
			<span className={styles.name}>{part.name}</span>
			<span className={styles.preview}>{part.preview}</span>
			<span aria-hidden className={styles.bar}>
				<span style={{ inlineSize: `${Math.min(100, (part.tokens / biggest) * 100)}%` }} />
			</span>
			<span className={styles.tokens}>{t("tokens", part.tokens)}</span>
		</>
	);
}
