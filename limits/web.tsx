// The five-hour limit of a conversation's provider as a meter in the session composer's footer (the provider of its
// newest answer), and every provider's windows in a popover above it: each window's share and when it resets, and a
// link saying how many limit resets Anthropic grants, opening them in a sheet (Use asks again: a spend can't be undone).
// Owners only: anyone else sees nothing.
// The page reads every five minutes and when the popover opens; the server keeps a reading four minutes.

import { Button, IconButton, Meter } from "@earendil-works/elanor-react";
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	ConfirmSheet,
	type ConversationView,
	ErrorLine,
	MonitoringIcon,
	Popover,
	RefreshIcon,
	RowList,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	usePopup,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	type Bucket,
	Limits,
	LimitsLook,
	type Look,
	type ProviderUsage,
	type ResetGrant,
	readerFor,
	type UsageResult,
} from "./contract.ts";
import { keep, kept } from "./kept.ts";
import styles from "./limits.module.css";
import { messages, SHORT } from "./messages.ts";
import { limitsPlugin } from "./plugin.ts";
import { Rings } from "./rings.tsx";

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "footer", part: limitsPlugin.id("meter"), component: LimitsPart });
	// The rings: a rail section drawing nothing in place, only into the rail's foot (`rings.tsx`).
	self.contribute(CodingRailSections, [
		{ slot: "body", part: limitsPlugin.id("rings"), order: 1001, component: Rings },
	]);
	preferenceView(self, {
		preference: LimitsLook,
		title: messages.message("look"),
		group: messages.message("group"),
		description: messages.message("lookLine"),
		component: LookRow,
	});
	self.contribute(Translations, messages.translations);
});

const LOOKS: readonly Look[] = ["rail", "composer"];

function LookRow(named: PreferenceControlProps) {
	const [look, set] = usePreference(LimitsLook);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": LimitsLook.name }}
			onPick={set}
			options={LOOKS.map((value) => ({ value, label: t(value) }))}
			value={look}
			{...named}
		/>
	);
}

const REFRESH_MS = 5 * 60_000;
const NO_READ = [] as const;
const VIEW = ["view"] as const;

/** The meter of the composer's conversation; nothing outside a session's composer, or with the rings picked. */
function LimitsPart({ where }: ComposerButtonProps) {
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
	const hold = useHeld(Limits, {}, NO_READ);
	const limits = hold.kind === "ready" ? hold.held.plain : undefined;
	const newest = useNewestProvider(session, conversation);
	useEffect(() => {
		if (newest !== undefined) keep({ provider: newest });
	}, [newest]);
	const provider = newest ?? kept().provider;
	const [result, setResult] = useState<UsageResult | undefined>(() => kept().result);
	const reading = useAction(limits);
	const { overlap } = reading;
	const read = useCallback(
		(fresh: boolean) => {
			if (limits === undefined) return;
			void overlap((ctx) => limits.read(fresh ? { fresh } : {}, ctx)).then((answer) => {
				if (answer.kind !== "done") return;
				setResult(answer.value);
				keep({ result: answer.value });
			});
		},
		[limits, overlap],
	);
	useEffect(() => {
		read(false);
		const timer = setInterval(() => read(false), REFRESH_MS);
		return () => clearInterval(timer);
	}, [read]);
	const popup = usePopup();
	const sheet = useSheet();
	const { open, onOpenChange } = popup;
	const shown = useMemo(
		() => ({
			...popup,
			onOpenChange: (next: boolean) => {
				// Opening asks the providers again, and only opening.
				if (next && !open) read(true);
				onOpenChange(next);
			},
		}),
		[popup, open, onOpenChange, read],
	);
	if (limits === undefined) return null;
	const granting = result?.providers.find((each) => each.resets !== undefined);
	const reader = readerFor(provider);
	const usage = result?.providers.find((each) => each.id === reader);
	const bucket = usage?.buckets.find((each) => each.session);
	const now = result?.at ?? 0;
	const name =
		usage === undefined || bucket === undefined
			? t("meterNameNone")
			: t("meterName", usage.name, bucket.label, bucket.pct, until(bucket.resetsAt, now));
	return (
		<span className={styles.part} data-vantuh-limits="">
			<Popover.Root popup={shown}>
				<Popover.Trigger aria-label={name} className={styles.trigger} title={name}>
					{bucket === undefined ? (
						<MonitoringIcon aria-hidden className={styles.icon} />
					) : (
						<>
							<span>{SHORT[bucket.label] ?? bucket.label}</span>
							<BucketMeter pct={bucket.pct} />
							<span>{t("percent", bucket.pct)}</span>
						</>
					)}
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="end" side="top" sideOffset={4}>
						<Popover.Popup>
							<Panel
								current={reader}
								error={reading.error}
								onRefresh={() => read(true)}
								onResets={() => {
									onOpenChange(false);
									sheet.open(RESETS);
								}}
								pending={reading.pending}
								result={result}
							/>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			{sheet.isOpen(RESETS) ? (
				<ResetsSheet
					grants={granting?.resets ?? []}
					login={granting?.login}
					now={result?.at ?? 0}
					onClose={sheet.close}
					onSpent={() => read(true)}
				/>
			) : null}
		</span>
	);
}

/** The resets sheet's id among this component's sheets. */
const RESETS = "resets";

/** The provider of `conversation`'s newest answer (pi's id: `anthropic`, `openai-codex`, …). */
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

/** "resets in 2h 3m" from `now`; "" when the provider says no time. */
function useUntil(): (resetsAt: number | null, now: number) => string {
	const { t } = useMessages(messages);
	return (resetsAt, now) => (resetsAt === null ? "" : t("resetsIn", resetsAt - now));
}

/**
 * A window's share as a meter: warning above 70%, negative above 90%, as the context meter's tones. `wide`: the
 * popover's full-width bar; else the footer's short one.
 */
function BucketMeter({ pct, wide }: { readonly pct: number; readonly wide?: boolean }) {
	const semantic = pct > 90 ? "negative" : pct > 70 ? "warning" : "neutral";
	return (
		<Meter.Root
			aria-hidden
			className={wide === true ? styles.wideMeter : styles.meter}
			render={<span />}
			semantic={semantic}
			value={Math.min(100, Math.max(0, pct))}
		>
			<Meter.Track className={wide === true ? styles.wideTrack : styles.track} render={<span />}>
				<Meter.Indicator className={semantic === "neutral" ? styles.neutral : undefined} render={<span />} />
			</Meter.Track>
		</Meter.Root>
	);
}

function Panel({
	result,
	current,
	pending,
	error,
	onRefresh,
	onResets,
}: {
	readonly result: UsageResult | undefined;
	readonly current: string | undefined;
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
			{result === undefined ? <div className={styles.quiet}>{t("loading")}</div> : null}
			{result?.providers.length === 0 ? <div className={styles.quiet}>{t("none")}</div> : null}
			{result?.providers.map((provider) => (
				<ProviderSection
					current={provider.id === current}
					key={provider.id}
					now={result.at}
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
	const left = provider.resets?.reduce((sum, each) => sum + each.left, 0) ?? 0;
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
	return (
		<div className={styles.window}>
			<div className={styles.line}>
				<span>{bucket.label}</span>
				<span className={styles.figure}>{t("percent", bucket.pct)}</span>
			</div>
			<BucketMeter pct={bucket.pct} wide />
			{resets === "" ? null : <div className={styles.quiet}>{resets}</div>}
		</div>
	);
}

const DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/**
 * Anthropic's limit-reset grants in a sheet, the unused first (the spent ones stay below, as a record); Use asks again
 * before it spends one.
 */
function ResetsSheet({
	grants,
	login,
	now,
	onClose,
	onSpent,
}: {
	readonly grants: readonly ResetGrant[];
	/** What the grants were read with (`ProviderUsage`'s): spent with the same. */
	readonly login: string | undefined;
	readonly now: number;
	readonly onClose: () => void;
	readonly onSpent: () => void;
}) {
	const { t } = useMessages(messages);
	const hold = useHeld(Limits, {}, NO_READ);
	const limits = hold.kind === "ready" ? hold.held.plain : undefined;
	const [asking, setAsking] = useState<ResetGrant | undefined>(undefined);
	const sorted = grants.toSorted((a, b) => Number(a.left === 0) - Number(b.left === 0));
	const describe = (grant: ResetGrant) =>
		[
			t("grantLine", grant.left, grant.total),
			...(grant.endsAt === null || grant.endsAt < now ? [] : [t("useBy", DATE.format(grant.endsAt))]),
			...(grant.left > 0 && !grant.usable ? [grant.reason ?? t("notUsable")] : []),
		].join(" · ");
	return (
		<SheetFrame onClose={onClose} title={t("resetsTitle")}>
			<div className={styles.quiet}>{t("resetsLine")}</div>
			<RowList data={{ "data-vantuh-limits-resets": "" }}>
				{sorted.map((grant) => (
					<ValueRow
						control={
							grant.left === 0 || limits === undefined ? undefined : (
								<Button
									density="compact"
									disabled={!grant.usable}
									hierarchy="secondary"
									onClick={() => setAsking(grant)}
								>
									{t("use")}
								</Button>
							)
						}
						description={describe(grant)}
						key={grant.id}
						label={grant.label}
					/>
				))}
			</RowList>
			{asking === undefined || limits === undefined ? null : (
				<ConfirmSheet
					act={t("confirm")}
					danger={false}
					onClose={() => setAsking(undefined)}
					onConfirm={async (ctx) => {
						try {
							await limits.spendReset({ grant: asking.id, ...(login === undefined ? {} : { login }) }, ctx);
						} finally {
							// A failed claim may still have gone through: read again either way.
							onSpent();
						}
					}}
					text={t("confirmText", asking.label)}
					title={t("confirmTitle")}
				/>
			)}
		</SheetFrame>
	);
}
