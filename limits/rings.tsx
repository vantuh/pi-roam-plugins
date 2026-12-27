// A ring per provider at the rail's foot, between what stands at its start and its end: its tightest window's share
// (a single model's windows aside), and a card with every window on hover. A section of the rail draws it, so it comes
// and goes with the rail; the foot has no slot, so it goes in by a portal, after what Pi draws there.
// Copied, look and all, from Mayhopar's i-need-to-pi `limits` plugin; the readings are this plugin's (`Limits`).

import { Popover } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useHeld, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { type Bucket, Limits, LimitsLook, type ProviderUsage, type UsageResult } from "./contract.ts";
import { keep, kept } from "./kept.ts";
import link from "./limits.module.css";
import { MARKS, type Mark } from "./marks.ts";
import { messages } from "./messages.ts";
import { RESETS, ResetsSheet, resetsLeft } from "./resets.tsx";
import styles from "./rings.module.css";

const REFRESH_MS = 5 * 60_000;
const NO_READ = [] as const;

/** The rings, while the person picked them (`LimitsLook`); else nothing, and no reading. */
export function Rings() {
	const [look] = usePreference(LimitsLook);
	return look === "rail" ? <RingsShown /> : null;
}

function RingsShown() {
	const hold = useHeld(Limits, {}, NO_READ);
	const limits = hold.kind === "ready" ? hold.held.plain : undefined;
	const [result, setResult] = useState<UsageResult | undefined>(() => kept().result);
	const { overlap } = useAction(limits);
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
	const now = useNow();
	const sheet = useSheet();
	const [foot, setFoot] = useState<Element | null>(null);
	// The foot is drawn beside the rail, in the same commit; looked for again in case Pi drew another since.
	useLayoutEffect(() => {
		if (foot?.isConnected !== true) setFoot(document.querySelector("[data-coding-rail-foot]"));
	});
	const providers = result?.providers.filter((each) => MARKS[each.id] !== undefined) ?? [];
	if (limits === undefined || foot === null || providers.length === 0) return null;
	const granting = providers.find((each) => each.resets !== undefined);
	const rings = createPortal(
		<div className={styles.rings} data-vantuh-limits-rings="">
			{providers.map((provider) => (
				<Ring
					at={provider.at ?? result?.at ?? now}
					key={provider.id}
					now={now}
					onOpen={() => read(true)}
					onResets={() => sheet.open(RESETS)}
					provider={provider}
				/>
			))}
		</div>,
		foot,
	);
	return (
		<>
			{rings}
			{sheet.isOpen(RESETS) ? (
				<ResetsSheet
					grants={granting?.resets ?? []}
					login={granting?.login}
					now={now}
					onClose={sheet.close}
					onSpent={() => read(true)}
				/>
			) : null}
		</>
	);
}

/** The time, a step a minute. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

/** What of `bucket` is used at `now`: nothing once it started again after it was read. */
const usedNow = (bucket: Bucket, now: number) =>
	bucket.resetsAt !== null && bucket.resetsAt <= now ? 0 : Math.round(bucket.pct);

/** A single model's window ("7 days Opus"): left out of the ring while the provider has others. */
const ONE_MODEL = /opus|sonnet/i;

/** What a provider's ring shows: its tightest window. */
function ringOf(buckets: readonly Bucket[], now: number): number {
	const wide = buckets.filter(({ label }) => !ONE_MODEL.test(label));
	return Math.max(0, ...(wide.length > 0 ? wide : buckets).map((bucket) => usedNow(bucket, now)));
}

const tone = (used: number) => (used >= 90 ? "danger" : used >= 70 ? "warning" : "normal");

function Ring({
	provider,
	now,
	at,
	onOpen,
	onResets,
}: {
	readonly provider: ProviderUsage;
	readonly now: number;
	readonly at: number;
	readonly onOpen: () => void;
	readonly onResets: () => void;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const resets = resetsLeft(provider);
	const mark = MARKS[provider.id] as Mark;
	const tightest = ringOf(provider.buckets, now);
	const summary = provider.buckets.map((bucket) => `${bucket.label} ${usedNow(bucket, now)}%`).join(", ");
	return (
		<Popover.Root
			onOpenChange={(next) => {
				setOpen(next);
				if (next) onOpen();
			}}
			open={open}
		>
			<Popover.Trigger
				aria-label={t("ringName", provider.name, summary)}
				className={styles.ring}
				closeDelay={80}
				data-tone={tone(tightest)}
				data-vantuh-limits-ring={provider.id}
				delay={0}
				openOnHover
			>
				<svg aria-hidden="true" className={styles.track} fill="none" viewBox="0 0 28 28">
					<circle cx={14} cy={14} r={12.75} />
					{tightest === 0 ? null : (
						<circle
							cx={14}
							cy={14}
							pathLength={100}
							r={12.75}
							strokeDasharray={`${Math.min(100, tightest)} 100`}
						/>
					)}
				</svg>
				<MarkIcon mark={mark} />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="top" sideOffset={8}>
					<Popover.Popup className={styles.card} data-vantuh-limits-card="" initialFocus={false}>
						<div className={styles.head}>
							<MarkIcon mark={mark} />
							<Popover.Title className={styles.name}>{provider.name}</Popover.Title>
						</div>
						{provider.error === undefined ? null : <ErrorLine text={provider.error} />}
						<div className={styles.rows}>
							{provider.buckets.map((bucket) => (
								<Row bucket={bucket} key={bucket.label} now={now} />
							))}
						</div>
						<div className={styles.foot}>
							<span>{t("updated", now - at)}</span>
							{resets === 0 ? null : (
								<button
									className={link.link}
									onClick={() => {
										setOpen(false);
										onResets();
									}}
									type="button"
								>
									{t("resets", resets)}
								</button>
							)}
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function Row({ bucket, now }: { readonly bucket: Bucket; readonly now: number }) {
	const { t } = useMessages(messages);
	const used = usedNow(bucket, now);
	return (
		<div className={styles.row} data-tone={tone(used)}>
			<span className={styles.label}>{bucket.label}</span>
			<span className={styles.meter}>
				<span style={{ inlineSize: `${Math.min(100, used)}%` }} />
			</span>
			<span className={styles.used}>{used}%</span>
			<span className={styles.reset}>
				{bucket.resetsAt === null || bucket.resetsAt <= now ? null : t("left", bucket.resetsAt - now)}
			</span>
		</div>
	);
}

function MarkIcon({ mark }: { readonly mark: Mark }) {
	return (
		<svg aria-hidden="true" className={styles.mark} fill={mark.fill} viewBox={mark.viewBox}>
			<path
				clipRule={mark.evenOdd ? "evenodd" : undefined}
				d={mark.path}
				fillRule={mark.evenOdd ? "evenodd" : undefined}
			/>
		</svg>
	);
}
