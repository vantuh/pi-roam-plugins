// A ring per provider at the rail's foot, between what stands at its start and its end: its tightest window's share
// (a single model's windows aside), and a card with every window on hover. A section of the rail draws it, so it comes
// and goes with the rail; the foot has no slot, so it goes in by a portal, after what Pi draws there.
// Copied, look and all, from Mayhopar's i-need-to-pi `limits` plugin; the readings are this plugin's (`Limits`).

import { Popover } from "@earendil-works/elanor-react";
import { ErrorLine, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { type Bucket, LimitsLook, type ProviderUsage } from "./contract.ts";
import link from "./limits.module.css";
import { MARKS, type Mark } from "./marks.ts";
import { messages } from "./messages.ts";
import { RESETS, ResetsSheet, resetsLeft } from "./resets.tsx";
import styles from "./rings.module.css";
import { useNow, useReadings } from "./use-readings.ts";
import { tightest, tone, usedNow } from "./windows.ts";

/** The rings, while the person picked them (`LimitsLook`); else nothing, and no reading. */
export function Rings() {
	const [look] = usePreference(LimitsLook);
	return look === "rail" ? <RingsShown /> : null;
}

function RingsShown() {
	const { limits, providers: read, refresh } = useReadings();
	const now = useNow();
	const sheet = useSheet();
	const [foot, setFoot] = useState<Element | null>(null);
	// The foot is drawn beside the rail, in the same commit; looked for again in case Pi drew another since.
	useLayoutEffect(() => {
		if (foot?.isConnected !== true) setFoot(document.querySelector("[data-coding-rail-foot]"));
	});
	const providers = read?.filter((each) => MARKS[each.id] !== undefined) ?? [];
	if (limits === undefined || foot === null || providers.length === 0) return null;
	const granting = providers.find((each) => each.resets !== undefined);
	const rings = createPortal(
		<div className={styles.rings} data-vantuh-limits-rings="">
			{providers.map((provider) => (
				<Ring key={provider.id} now={now} onResets={() => sheet.open(RESETS)} provider={provider} />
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
					onSpent={refresh}
				/>
			) : null}
		</>
	);
}

function Ring({
	provider,
	now,
	onResets,
}: {
	readonly provider: ProviderUsage;
	readonly now: number;
	readonly onResets: () => void;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	useEffect(() => {
		if (!open) return;
		const close = () => setOpen(false);
		window.addEventListener("popstate", close);
		return () => window.removeEventListener("popstate", close);
	}, [open]);
	const resets = resetsLeft(provider);
	const mark = MARKS[provider.id] as Mark;
	const top = tightest(provider.buckets, now);
	const used = top === undefined ? 0 : usedNow(top, now);
	const summary = provider.buckets.map((bucket) => `${bucket.label} ${usedNow(bucket, now)}%`).join(", ");
	return (
		<Popover.Root onOpenChange={setOpen} open={open}>
			<Popover.Trigger
				aria-label={t("ringName", provider.name, summary)}
				className={styles.ring}
				closeDelay={80}
				data-tone={tone(used)}
				data-vantuh-limits-ring={provider.id}
				delay={0}
				openOnHover
			>
				<svg aria-hidden="true" className={styles.track} fill="none" viewBox="0 0 28 28">
					<circle cx={14} cy={14} r={12.75} />
					{used === 0 ? null : (
						<circle cx={14} cy={14} pathLength={100} r={12.75} strokeDasharray={`${Math.min(100, used)} 100`} />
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
							<span>{provider.at === undefined ? null : t("updated", now - provider.at)}</span>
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
