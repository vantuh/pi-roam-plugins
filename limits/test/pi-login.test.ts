import assert from "node:assert/strict";
import { it } from "node:test";
import type { ProviderUsage } from "../contract.ts";
import { signInProblem } from "../pi-auth.ts";
import { piLoginReading } from "../pi-login.ts";

const usage = (id: string, pct: number, error?: string): ProviderUsage => ({
	id,
	name: id,
	buckets: [{ label: "5 hours", session: true, pct, resetsAt: null }],
	...(error === undefined ? {} : { error }),
});
const MINUTE = 60_000;

it("shows Pi's login first, pi's sign-in only without a fresh report", () => {
	let now = 1_000;
	const login = piLoginReading(() => now);
	const kiro = usage("kiro", 5);
	const expired = { providers: [usage("anthropic", 0, "expired"), kiro], at: now };
	const works = { providers: [usage("anthropic", 50), kiro], at: now };
	const reported = { ...usage("anthropic", 42), at: now };

	assert.equal(login.over(works), works, "no report yet: pi's sign-in");
	assert.match(login.over(expired).providers[0]?.error ?? "", /once a session runs.*expired/);
	assert.deepEqual(login.skip(), []);

	assert.equal(login.due(), true);
	assert.equal(login.due(), false, "one worker reads, the others don't");
	login.report(usage("anthropic", 42));
	assert.deepEqual(login.skip(), ["anthropic"], "pi's sign-in is left alone");
	assert.deepEqual(login.over({ providers: [kiro], at: now }).providers, [reported, kiro]);
	assert.deepEqual(login.over(works).providers, [reported, kiro], "Pi's login wins");

	now += 4 * MINUTE;
	assert.equal(login.due(), true, "read again when old");

	now += 6 * MINUTE;
	assert.deepEqual(login.skip(), [], "no worker reported for long: pi's sign-in again");
	assert.equal(login.over(works), works);
	assert.deepEqual(login.over(expired).providers, [reported, kiro], "both gone: the last figures, with their age");
});

it("tells a refused refresh in a line, without the provider's answer", () => {
	const refused = new Error(
		'OAuth refresh failed; body={"error": "invalid_grant"}; stack=Error: at postJson (file:///x)',
	);
	assert.match(signInProblem(refused).message, /expired.*\/login/);
	const offline = signInProblem(new Error("OAuth refresh failed: fetch failed; stack=secret"));
	assert.doesNotMatch(offline.message, /expired|stack|secret/);
});
