// Anthropic's limit-reset grants in a sheet, opened from the rings' card and the composer meter's popover.

import { Button } from "@earendil-works/elanor-react";
import { ConfirmSheet, RowList, SheetFrame, useHeld, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { Limits, type ProviderUsage, type ResetGrant } from "../contract.ts";
import { messages } from "../messages.ts";
import styles from "./limits.module.css";

/** The sheet's id among a component's sheets. */
export const RESETS = "resets";

const NO_READ = [] as const;

/** How many resets `provider` has left; none for one that grants none. */
export const resetsLeft = (provider: ProviderUsage) => provider.resets?.reduce((sum, { left }) => sum + left, 0) ?? 0;

const DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** The unused first (the spent ones stay below, as a record); Use asks again, as a spend can't be undone. */
export function ResetsSheet({
	providers,
	now,
	onClose,
	onSpent,
}: {
	readonly providers: readonly ProviderUsage[];
	readonly now: number;
	readonly onClose: () => void;
	readonly onSpent: () => void;
}) {
	const { t } = useMessages(messages);
	const hold = useHeld(Limits, {}, NO_READ);
	const limits = hold.kind === "ready" ? hold.held.plain : undefined;
	const [asking, setAsking] = useState<ResetGrant | undefined>(undefined);
	const granting = providers.find((each) => each.resets !== undefined);
	// What the grants were read with: spent with the same, and only so.
	const login = granting?.login;
	const sorted = (granting?.resets ?? []).toSorted((a, b) => Number(a.left === 0) - Number(b.left === 0));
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
							grant.left === 0 || limits === undefined || login === undefined ? undefined : (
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
			{asking === undefined || limits === undefined || login === undefined ? null : (
				<ConfirmSheet
					act={t("confirm")}
					danger={false}
					onClose={() => setAsking(undefined)}
					onConfirm={async (ctx) => {
						try {
							await limits.spendReset({ grant: asking.id, login }, ctx);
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
