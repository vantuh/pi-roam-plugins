// The composer's look: the tightest limit of a conversation's provider as a meter in the session composer's footer, and
// every provider's windows in a popover above it: each one's share and when it resets, and a link to Anthropic's limit
// resets. Owners only: anyone else sees nothing.

import { IconButton, Meter } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	ErrorLine,
	MonitoringIcon,
	Popover,
	RefreshIcon,
	useHeld,
	useMessages,
	usePopup,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo } from "react";
import { type Bucket, LimitsLook, type ProviderKey, type ProviderUsage } from "../contract.ts";
import { messages, SHORT } from "../messages.ts";
import { keep, kept } from "./kept.ts";
import styles from "./limits.module.css";
import { RESETS, ResetsSheet, resetsLeft } from "./resets.tsx";
import { useNow, useReadings } from "./use-readings.ts";
import { tightest, tone, usedNow } from "./windows.ts";

const VIEW = ["view"] as const;

/** Our id of a provider by pi's (an answer's `provider`). */
const OURS: Readonly<Record<string, ProviderKey>> = {
	anthropic: "anthropic",
	"opencode-go": "opencode-go",
	"kiro-acp": "kiro",
};

/** The meter of the composer's conversation; nothing outside a session's composer, or with the rings picked. */
export function ComposerMeter({ where }: ComposerButtonProps) {
	const [look] = usePreference(LimitsLook);
	const { session, conversation } = where;
	if (look !== "composer" || session === undefined || conversation === undefined) return null;
	return <LimitsMeter conversation={conversation} session={session} />;
}

function LimitsMeter({
	session,
	conversation,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
}) {
	const { t } = useMessages(messages);
	const until = useUntil();
	const now = useNow();
	const { limits, providers, refresh, pending, error } = useReadings();
	const newest = useNewestProvider(session, conversation);
	useEffect(() => {
		if (newest !== undefined) keep({ provider: newest });
	}, [newest]);
	const provider = newest ?? kept().provider;
	const popup = usePopup();
	const sheet = useSheet();
	if (limits === undefined) return null;
	const current = provider === undefined ? undefined : OURS[provider];
	const usage = providers?.find((each) => each.id === current);
	const bucket = tightest(usage?.buckets ?? [], now);
	const used = bucket === undefined ? 0 : usedNow(bucket, now);
	const name =
		usage === undefined || bucket === undefined
			? t("meterNameNone")
			: t("meterName", usage.name, bucket.label, used, until(bucket.resetsAt, now));
	return (
		<span className={styles.part} data-vantuh-limits="">
			<Popover.Root popup={popup}>
				<Popover.Trigger aria-label={name} className={styles.trigger} title={name}>
					{bucket === undefined ? (
						<MonitoringIcon aria-hidden className={styles.icon} />
					) : (
						<>
							<span>{SHORT[bucket.label] ?? bucket.label}</span>
							<BucketMeter used={used} />
							<span>{t("percent", used)}</span>
						</>
					)}
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="end" side="top" sideOffset={4}>
						<Popover.Popup>
							<Panel
								current={current}
								error={error}
								now={now}
								onRefresh={refresh}
								onResets={() => {
									popup.onOpenChange(false);
									sheet.open(RESETS);
								}}
								pending={pending}
								providers={providers}
							/>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			{sheet.isOpen(RESETS) ? (
				<ResetsSheet now={now} onClose={sheet.close} onSpent={refresh} providers={providers ?? []} />
			) : null}
		</span>
	);
}

/** The provider of `conversation`'s newest answer, by pi's id (`anthropic`, `openai-codex`, …). */
function useNewestProvider(session: SessionId, conversation: ConversationKey): string | undefined {
	const hold = useHeld(AgentConversation, { session, conversation }, VIEW);
	const view = hold.kind === "ready" ? (hold.held.data.view as ConversationView | null) : null;
	const entries = view?.entries;
	return useMemo(() => {
		if (entries === undefined) return undefined;
		for (let index = entries.length - 1; index >= 0; index--) {
			const messages = entries[index]?.model ?? [];
			for (let at = messages.length - 1; at >= 0; at--) {
				const message = messages[at];
				if (message?.role === "assistant") return message.provider;
			}
		}
		return undefined;
	}, [entries]);
}

/** "resets in 2h 3m" from `now`; "" when the provider says no time, or it started again since it was read. */
function useUntil(): (resetsAt: number | null, now: number) => string {
	const { t } = useMessages(messages);
	return (resetsAt, now) => (resetsAt === null || resetsAt <= now ? "" : t("resetsIn", resetsAt - now));
}

const SEMANTIC = { normal: "neutral", warning: "warning", danger: "negative" } as const;

/**
 * A window's share as a meter, in the rings' tones. `wide`: the popover's full-width bar; else the footer's short one.
 */
function BucketMeter({ used, wide }: { readonly used: number; readonly wide?: boolean }) {
	const semantic = SEMANTIC[tone(used)];
	return (
		<Meter.Root
			aria-hidden
			className={wide === true ? styles.wideMeter : styles.meter}
			render={<span />}
			semantic={semantic}
			value={Math.min(100, Math.max(0, used))}
		>
			<Meter.Track className={wide === true ? styles.wideTrack : styles.track} render={<span />}>
				<Meter.Indicator className={semantic === "neutral" ? styles.neutral : undefined} render={<span />} />
			</Meter.Track>
		</Meter.Root>
	);
}

function Panel({
	providers,
	current,
	now,
	pending,
	error,
	onRefresh,
	onResets,
}: {
	readonly providers: readonly ProviderUsage[] | undefined;
	readonly current: string | undefined;
	readonly now: number;
	readonly pending: boolean;
	readonly error: string | undefined;
	readonly onRefresh: () => void;
	readonly onResets: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.panel} data-vantuh-limits-panel="">
			<div className={styles.head}>
				<Popover.Title className={styles.title}>{t("title")}</Popover.Title>
				<IconButton aria-label={t("refresh")} disabled={pending} hierarchy="tertiary" onClick={onRefresh}>
					<RefreshIcon />
				</IconButton>
			</div>
			<ErrorLine text={error} />
			{providers === undefined ? <div className={styles.quiet}>{t("loading")}</div> : null}
			{providers?.length === 0 ? <div className={styles.quiet}>{t("none")}</div> : null}
			{providers?.map((provider) => (
				<ProviderSection
					current={provider.id === current}
					key={provider.id}
					now={now}
					onResets={onResets}
					provider={provider}
				/>
			))}
		</div>
	);
}

function ProviderSection({
	provider,
	current,
	now,
	onResets,
}: {
	readonly provider: ProviderUsage;
	readonly current: boolean;
	readonly now: number;
	readonly onResets: () => void;
}) {
	const { t } = useMessages(messages);
	const left = resetsLeft(provider);
	return (
		<section
			className={`${styles.provider} ${current ? styles.current : ""}`}
			data-vantuh-limits-provider={provider.id}
		>
			<div className={styles.name}>{provider.name}</div>
			{provider.at === undefined ? null : <div className={styles.quiet}>{t("updated", now - provider.at)}</div>}
			{provider.error === undefined ? null : <ErrorLine text={provider.error} />}
			{provider.buckets.map((bucket) => (
				<Window bucket={bucket} key={bucket.label} now={now} />
			))}
			{provider.resets === undefined ? null : (
				<button className={styles.link} disabled={left === 0} onClick={onResets} type="button">
					{t("resets", left)}
				</button>
			)}
		</section>
	);
}

function Window({ bucket, now }: { readonly bucket: Bucket; readonly now: number }) {
	const { t } = useMessages(messages);
	const resets = useUntil()(bucket.resetsAt, now);
	const used = usedNow(bucket, now);
	return (
		<div className={styles.window}>
			<div className={styles.line}>
				<span>{bucket.label}</span>
				<span className={styles.figure}>{t("percent", used)}</span>
			</div>
			<BucketMeter used={used} wide />
			{resets === "" ? null : <div className={styles.quiet}>{resets}</div>}
		</div>
	);
}
