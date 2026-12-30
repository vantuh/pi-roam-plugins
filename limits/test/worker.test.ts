// A session's worker reads with Pi's own logins and reports: made-up logins of both providers on a real server, their
// addresses answered from what is recorded. No other way brings Anthropic's or OpenCode Go's figures to the page.

import assert from "node:assert/strict";
import { after, before, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { flowOf } from "@earendil-works/pi-roam/v1/auth";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { CredentialSignIns } from "@earendil-works/pi-roam/v1/server/auth";
import { builtInPlugin, owner, TEST_MODEL_PROVIDER, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Limits, type ProviderUsage } from "../contract.ts";
import { fakeKiro } from "./fake-kiro.ts";
import { ANSWERS, answering } from "./recorded.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Pi's own: the worker needs its kinds. */
const PROVIDERS = builtInPlugin("providers");

let kiro: Awaited<ReturnType<typeof fakeKiro>>;
before(async () => {
	kiro = await fakeKiro();
});
after(async () => {
	mock.restoreAll();
	await kiro.remove();
});

it("shows both providers' figures, read with Pi's logins while a session runs", async () => {
	const asked = answering(ANSWERS);
	const t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	try {
		const me = await owner(t, context);
		const signIn = async (provider: string, credential: object, tries = 100): Promise<unknown> => {
			try {
				return await t.host.root(async (ctx) => {
					const Kind = builtInKindOf(provider)!;
					const signIns = await ctx.get(CredentialSignIns, { person: me.person });
					const attempt = await signIns.hold({ flow: flowOf(Kind), credential }, ctx);
					const things = await ctx.get(Things, {});
					const by = { kind: "person", person: me.person } as const;
					const workspace = await things.pi({}, ctx);
					return makeThing(things, Kind, { workspace, name: provider, input: { attempt }, by }, ctx);
				}, context);
			} catch (error) {
				// A server that just started may still be making its vault's key.
				if (tries === 0 || (error as { code?: string }).code !== "pi.secrets.vault-failed") throw error;
				await new Promise((resolve) => setTimeout(resolve, 50));
				return signIn(provider, credential, tries - 1);
			}
		};
		await signIn("anthropic", {
			type: "oauth",
			access: "sk-ant-oat01-made-up",
			refresh: "made-up",
			expires: Date.now() + 86_400_000,
		});
		await signIn("opencode-go", { type: "api_key", key: "made-up-key" });
		const read = () =>
			t.host.root(async (ctx) => (await (await ctx.get(Limits, {})).read({}, ctx)).providers, context, {
				principal: me,
			});
		assert.deepEqual(
			(await read()).map(({ id }) => id),
			["kiro"],
			"the server reads none of them itself",
		);

		const h = await testHarness(t, { plugins: [ROOT, PROVIDERS] }, context);
		try {
			let shown: readonly ProviderUsage[] = [];
			for (let tries = 0; shown.length < 3 && tries < 200; tries++) {
				await new Promise((resolve) => setTimeout(resolve, 50));
				shown = await read();
			}
			assert.deepEqual(
				shown.map(({ name, buckets, error }) => [name, buckets.map(({ pct }) => pct), error]),
				[
					["Anthropic (Max 5x)", [12, 95.4], undefined],
					["OpenCode Go", [3, 40, 20], undefined],
					["Kiro (KIRO PRO)", [12], undefined],
				],
			);
			for (const { at } of shown) assert.ok(Math.abs(Date.now() - at!) < 60_000);
			assert.deepEqual(
				asked.filter(({ url }) => url in ANSWERS).map(({ url, token }) => [new URL(url).host, token]),
				[
					["api.anthropic.com", "Bearer sk-ant-oat01-made-up"],
					["api.anthropic.com", "Bearer sk-ant-oat01-made-up"],
					["opencode.ai", "Bearer made-up-key"],
				],
			);
		} finally {
			await h.close(context);
		}
	} finally {
		await t.close(context);
	}
});
