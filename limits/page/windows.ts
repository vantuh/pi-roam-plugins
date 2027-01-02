// What both looks say of a provider's windows.

import type { Bucket } from "../contract.ts";

/** What of `bucket` is used at `now`: nothing once it started again after it was read. */
export const usedNow = (bucket: Bucket, now: number) =>
	bucket.resetsAt !== null && bucket.resetsAt <= now ? 0 : Math.round(bucket.pct);

/** A single model's window ("7 days Opus"): it doesn't count while the provider has others. */
const ONE_MODEL = /opus|sonnet/i;

/** The window nearest its limit. */
export function tightest(buckets: readonly Bucket[], now: number): Bucket | undefined {
	const wide = buckets.filter(({ label }) => !ONE_MODEL.test(label));
	return (wide.length > 0 ? wide : buckets).toSorted((a, b) => usedNow(b, now) - usedNow(a, now))[0];
}

export const tone = (used: number) => (used >= 90 ? "danger" : used >= 70 ? "warning" : "normal");
