// The two timers in a real Durable harness over a faux model, Durable's own coding tools and a real `NodeExecutionEnv`,
// because what they have to survive (the abort the env throws, the spill file, the retained output) is Durable's.
// Cases after pi-durable-agent's `extensions/bash-timeout/server.test.ts`.

import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels, fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import { createRegistry, type EntryRecord, Harness, type JsonObject } from "@earendil-works/pi-durable";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { CodingTools } from "@earendil-works/pi-durable/tools";
import { type BashLimits, bashTimeoutExtension, decisionFor, IDLE_CODE, waitOf } from "../guard.ts";

type BashResult = { readonly codes: readonly string[]; readonly text: string };

/** A tool result's diagnostic codes. */
function codesOf(entry: EntryRecord): string[] {
	const data: unknown = entry.data;
	const diagnostics: unknown =
		typeof data === "object" && data !== null ? Reflect.get(data, "diagnostics") : undefined;
	if (!Array.isArray(diagnostics)) return [];
	return diagnostics.flatMap((diagnostic: unknown) => {
		const code: unknown =
			typeof diagnostic === "object" && diagnostic !== null ? Reflect.get(diagnostic, "code") : undefined;
		return typeof code === "string" ? [code] : [];
	});
}

/** A tool result's text as the model reads it. */
function textOf(entry: EntryRecord): string {
	return (entry.model ?? [])
		.flatMap((message) =>
			message.role === "toolResult"
				? message.content.flatMap((item) => (item.type === "text" ? [item.text] : []))
				: [],
		)
		.join("\n");
}

void describe("the ceiling's decision", () => {
	void it("takes the limit unless the model asked for a shorter positive timeout", () => {
		assert.equal(decisionFor(600, undefined), 600);
		assert.equal(decisionFor(600, 900), 600);
		assert.equal(decisionFor(600, 0), 600);
		assert.equal(decisionFor(600, -5), 600);
		assert.equal(decisionFor(600, "30"), 600);
		assert.equal(decisionFor(600, 30), null);
		assert.equal(decisionFor(600, 600), null);
	});

	void it("says a wait under a minute in seconds", () => {
		assert.equal(waitOf(30), "30 s");
		assert.equal(waitOf(600), "10 min");
	});
});

void describe("bash timers", () => {
	const opened: (() => Promise<void>)[] = [];

	afterEach(async () => {
		for (const close of opened.splice(0)) await close();
	});

	/** A real harness with the timers under `limits` (changeable through `set`; `undefined`: none). */
	async function harnessWith(start: BashLimits | undefined) {
		const dir = await mkdtemp(join(tmpdir(), "bash-timeout-"));
		let limits = start;
		const faux = fauxProvider({ models: [{ id: "m1" }] });
		const models = createModels();
		const registry = createRegistry();
		models.setProvider(faux.provider);
		registry.install(CodingTools);
		registry.install(bashTimeoutExtension("bash-timers", () => limits));
		const harness = await Harness.open(
			await openNodeSqliteStorage(join(dir, "state.sqlite")),
			{ models, registry, env: ({ cwd }) => new NodeExecutionEnv({ cwd: cwd ?? dir }) },
			BACKGROUND_CONTEXT,
		);
		harness.resume();
		opened.push(async () => {
			await harness.close(BACKGROUND_CONTEXT);
			await rm(dir, { recursive: true, force: true });
		});
		const conversation = await harness.createConversation(
			{
				ownership: { kind: "ownerless" },
				agent: { model: { provider: faux.provider.id, modelId: "m1" }, cwd: dir },
			},
			BACKGROUND_CONTEXT,
		);

		async function results(): Promise<BashResult[]> {
			const view = await conversation.context(BACKGROUND_CONTEXT);
			return view.entries
				.filter((entry) => entry.kind === "pi.tool-result")
				.map((entry) => ({ codes: codesOf(entry), text: textOf(entry) }));
		}

		return {
			dir,
			faux,
			conversation,
			results,
			set: (next: BashLimits | undefined) => {
				limits = next;
			},
			/** One answer that makes these calls, then one that ends the run. */
			async round(...calls: { name: string; arguments: JsonObject }[]): Promise<void> {
				faux.setResponses([
					fauxAssistantMessage(
						calls.map((call) => fauxToolCall(call.name, call.arguments)),
						{ stopReason: "toolUse" },
					),
					fauxAssistantMessage("done"),
				]);
				await (await conversation.submit({ type: "input", content: "go" }, BACKGROUND_CONTEXT)).wait(
					BACKGROUND_CONTEXT,
				);
			},
			async only(): Promise<BashResult> {
				const found = await results();
				assert.equal(found.length, 1, JSON.stringify(found));
				return found[0] as BashResult;
			},
		};
	}

	void it("ends a silent command after the idle wait, and says why", async () => {
		const bash = await harnessWith({ minutes: 10, idleSeconds: 1 });
		const started = Date.now();
		await bash.round({ name: "bash", arguments: { command: "sleep 30" } });
		const elapsed = Date.now() - started;
		const result = await bash.only();
		assert.deepEqual(result.codes, [IDLE_CODE]);
		assert.match(result.text, /No output for 1s/);
		assert.ok(elapsed < 10_000, `the guard took ${elapsed} ms, not about a second`);
	});

	void it("counts output on either stream as progress, so a talking command runs on", async () => {
		const bash = await harnessWith({ minutes: 10, idleSeconds: 1 });
		await bash.round(
			{ name: "bash", arguments: { command: "for i in 1 2 3 4 5 6 7 8; do echo tick; sleep 0.2; done" } },
			{ name: "bash", arguments: { command: "for i in 1 2 3 4 5 6 7 8; do echo tick >&2; sleep 0.2; done" } },
		);
		const results = await bash.results();
		assert.equal(results.length, 2);
		for (const result of results) {
			assert.deepEqual(result.codes, [], `a command that prints is not killed: ${result.text}`);
			assert.match(result.text, /tick/);
		}
	});

	void it("keeps the output a killed command already printed, and the path of all of it", async () => {
		const bash = await harnessWith({ minutes: 10, idleSeconds: 1 });
		await bash.round({ name: "bash", arguments: { command: "seq 1 3000; sleep 30" } });
		const result = await bash.only();
		assert.ok(result.codes.includes(IDLE_CODE), result.codes.join(", "));
		assert.ok(result.codes.includes("full_output"), result.codes.join(", "));
		assert.match(result.text, /^3000$/m, "the retained tail still reaches the model");
	});

	void it("does not call a timeout a hang, and leaves a timeout the model asked for itself as Durable wrote it", async () => {
		const bash = await harnessWith({ minutes: 10, idleSeconds: 90 });
		await bash.round({ name: "bash", arguments: { command: "sleep 30", timeout: 1 } });
		const result = await bash.only();
		assert.ok(!result.codes.includes(IDLE_CODE));
		assert.match(result.text, /Command timed out after 1 seconds/);
		assert.doesNotMatch(result.text, /shared bash limit/);
	});

	void it("caps a call to the limit and tells the model whose clock ran out", async () => {
		// A second as a fraction of a minute: the kind's smallest is a minute, no test sits through it.
		const bash = await harnessWith({ minutes: 1 / 60, idleSeconds: 90 });
		await bash.round({ name: "bash", arguments: { command: "sleep 30", timeout: 600 } });
		const result = await bash.only();
		assert.match(result.text, /Command timed out after 1 seconds — the agents' shared bash limit \(1 s\)/);
	});

	void it("passes the caller's own abort through without calling it a hang", async () => {
		const bash = await harnessWith({ minutes: 10, idleSeconds: 30 });
		const marker = join(bash.dir, "running");
		bash.faux.setResponses([
			fauxAssistantMessage(fauxToolCall("bash", { command: `touch ${marker}; sleep 30` }), {
				stopReason: "toolUse",
			}),
			fauxAssistantMessage("done"),
		]);
		const submission = await bash.conversation.submit({ type: "input", content: "go" }, BACKGROUND_CONTEXT);
		await running(marker);
		await bash.conversation.abort(BACKGROUND_CONTEXT);
		await submission.wait(BACKGROUND_CONTEXT);
		assert.deepEqual(
			(await bash.results()).map((result) => result.codes),
			[["aborted"]],
		);
	});

	void it("runs a call as the model sent it while no limits are in force", async () => {
		const bash = await harnessWith(undefined);
		await bash.round({ name: "bash", arguments: { command: "sleep 2; echo late" } });
		const result = await bash.only();
		assert.deepEqual(result.codes, []);
		assert.match(result.text, /late/);
	});

	void it("reads the limits at each call", async () => {
		const bash = await harnessWith(undefined);
		bash.set({ minutes: 10, idleSeconds: 1 });
		await bash.round({ name: "bash", arguments: { command: "sleep 30" } });
		assert.deepEqual((await bash.only()).codes, [IDLE_CODE]);
	});
});

/** Waits until the command has created `marker`, so the next step acts on a process that is really running. */
async function running(marker: string): Promise<void> {
	for (let attempt = 0; attempt < 400; attempt += 1) {
		try {
			await access(marker);
			return;
		} catch {
			await delay(25);
		}
	}
	assert.fail(`${marker} was never created: the command never ran`);
}
