// How old a figure is and which one counts, by a clock of the test's own.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { Bucket, ProviderUsage } from "../contract.ts";
import { withKept } from "../page/kept.ts";
import { tightest, usedNow } from "../page/windows.ts";
import { readings } from "../readings.ts";

const MINUTE = 60_000;
const usage = (id: string, pct: number): ProviderUsage => ({
	id,
	name: id,
	buckets: [{ label: "5 hours", pct, resetsAt: null }],
});
const failed = (id: string, error: string): ProviderUsage => ({ id, name: id, buckets: [], error });

it("keeps the last figures with their own time when a reading fails", () => {
	let now = MINUTE;
	const latest = readings(() => now);
	latest.put(failed("kiro", "Offline"));
	assert.deepEqual(latest.all(), [failed("kiro", "Offline")], "no figures: no time either");

	latest.put(usage("kiro", 5));
	latest.put(usage("anthropic", 42));
	now += 7 * MINUTE;
	latest.put(failed("anthropic", "HTTP 500"));
	latest.put(failed("anthropic", "HTTP 401"));
	assert.deepEqual(latest.all(), [
		{ ...usage("anthropic", 42), at: MINUTE, error: "HTTP 401, showing the last reading" },
		{ ...usage("kiro", 5), at: MINUTE },
	]);

	latest.put(usage("anthropic", 50));
	latest.drop("kiro");
	assert.deepEqual(latest.all(), [{ ...usage("anthropic", 50), at: 8 * MINUTE }]);
});

it("lets one ask a provider at a time, each provider by itself", () => {
	let now = 0;
	const latest = readings(() => now);
	assert.equal(latest.due("anthropic"), true);
	assert.equal(latest.due("anthropic"), false);
	assert.equal(latest.due("opencode-go"), true);
	now += MINUTE;
	assert.equal(latest.due("anthropic"), false);
	assert.equal(latest.due("anthropic", MINUTE), true);
	now += 4 * MINUTE;
	assert.equal(latest.due("anthropic"), true);
});

it("shows what the page kept while the server has no figures, for a week", () => {
	const now = 10 * 24 * 60 * MINUTE;
	const old = { ...usage("anthropic", 42), at: now - 90 * MINUTE };
	const kiro = { ...usage("kiro", 5), at: now - MINUTE };
	const fresh = { ...usage("anthropic", 50), at: now };
	assert.deepEqual(withKept([], [old, kiro], now), [old], "without an answer Kiro is gone");
	assert.deepEqual(withKept([kiro, fresh], [old], now), [fresh, kiro]);
	assert.deepEqual(withKept([failed("anthropic", "HTTP 500")], [old], now), [{ ...old, error: "HTTP 500" }]);
	assert.deepEqual(withKept([], [{ ...old, at: 0 }], now), []);
	assert.deepEqual(withKept([{ ...old, at: 0 }], [], now), [], "nor from a server that runs for longer");
});

it("finds the tightest window of now, a single model's aside", () => {
	const window = (label: string, pct: number, resetsAt: number | null = null): Bucket => ({ label, pct, resetsAt });
	const five = window("5 hours", 97, 100);
	const week = window("7 days", 61.6, 900);
	const opus = window("7 days Opus", 99, 900);
	assert.equal(tightest([five, week, opus], 50), five);
	assert.equal(tightest([five, week, opus], 100), week, "the five hours started again since they were read");
	assert.equal(usedNow(five, 100), 0);
	assert.equal(usedNow(week, 100), 62);
	assert.equal(tightest([opus], 50), opus);
	assert.equal(tightest([], 50), undefined);
});
