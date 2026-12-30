// A reset spent with Pi's login: given to one worker, once, and its outcome to the owner; first the desk, then over a
// real server.

import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { owner, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Limits } from "../contract.ts";
import { PiLogin, type WaitingSpend } from "../own.ts";
import { spendDesk } from "../spends.ts";

it("gives a spend out once and tells how it ended", async () => {
	let shown: WaitingSpend = null;
	const desk = spendDesk((next) => {
		shown = next;
	});
	const start = (grant: string) => {
		const ended = desk.spend("login", grant);
		return { ended, id: shown!.id };
	};
	const first = start("a");
	await assert.rejects(desk.spend("login", "a"), /Another reset/, "a second click spends nothing");
	desk.end(first.id);
	assert.equal(desk.take("other"), null);
	assert.equal(desk.take(first.id), "a", "an end before the take counts for nothing");
	assert.equal(desk.take(first.id), null, "a second worker gets none");
	assert.equal(shown, null);
	desk.end(first.id);
	await first.ended;

	const second = start("b");
	assert.equal(desk.take(second.id), "b");
	desk.end(first.id);
	desk.end(second.id, "Not reset: nothing_to_reset");
	await assert.rejects(second.ended, /nothing_to_reset/);
});

it("spends nothing without a worker, and says when it can't know", async () => {
	let shown: WaitingSpend = null;
	const desk = spendDesk(
		(next) => {
			shown = next;
		},
		20,
		20,
	);
	const nobody = desk.spend("login", "a");
	const { id } = shown!;
	await assert.rejects(nobody, /Not used: no running session/);
	assert.equal(desk.take(id), null, "too late: withdrawn");

	const silent = desk.spend("login", "a");
	assert.equal(desk.take(shown!.id), "a");
	await assert.rejects(silent, /may have been used/);
});

it("carries an owner's click to a session's worker and back", async () => {
	const t = await testServer({ plugins: [fileURLToPath(new URL("../", import.meta.url))] }, context);
	try {
		const me = await owner(t, context);
		const worker = { kind: "worker", session: "01a2b717-d6ec-72b6-8209-9ab12960626b" as SessionId } as const;
		const answer = (error?: string) =>
			t.host.root(
				async (ctx) => {
					const server = await ctx.get(PiLogin, {});
					const waiting = await until(server.spend, (spend) => spend !== null, within("a waiting spend", ctx));
					assert.equal(waiting!.login, "my-login");
					assert.equal(await server.takeSpend({ id: waiting!.id }, ctx), "grant_1");
					await server.endSpend({ id: waiting!.id, ...(error === undefined ? {} : { error }) }, ctx);
				},
				context,
				{ principal: worker },
			);
		const spend = () =>
			t.host.root(
				async (ctx) => (await ctx.get(Limits, {})).spendReset({ grant: "grant_1", login: "my-login" }, ctx),
				context,
				{ principal: me },
			);
		await Promise.all([answer(), spend()]);
		await Promise.all([answer("Not reset: used_up"), assert.rejects(spend(), /used_up/)]);
		await assert.rejects(
			t.host.root(async (ctx) => (await ctx.get(PiLogin, {})).due({ id: "anthropic" }, ctx), context, {
				principal: me,
			}),
			"an owner's page is no worker",
		);
	} finally {
		await t.close(context);
	}
});
