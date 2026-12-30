// A session's name after a run on a real server with a scripted model, and how little of the chat the naming reads.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, type RunEndApi } from "@earendil-works/pi-roam/v1/worker";
import { firstSaid, lastAnswer } from "../conversation.ts";
import { firstMessageName, titleFrom, titleTranscript } from "../title.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

describe("the naming", () => {
	let t: TestServer;
	let h: TestHarness;
	beforeEach(async () => {
		t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
		h = await testHarness(t, { plugins: [ROOT] }, context);
	});
	afterEach(async () => {
		await h?.close(context);
		await t?.close(context);
	});

	/** Runs `act` on the session's place as the owner, who may rename it. */
	const place = async <T>(act: (at: Place, ctx: Ctx) => Promise<T>): Promise<T> => {
		let answer!: T;
		await t.host.root(
			async (ctx) => {
				const ref = await ctx.get(Workspace, { workspace: h.workspace });
				answer = await act(ref, ctx);
			},
			context,
			{ principal: await owner(t, context) },
		);
		return answer;
	};
	const rename = (name: string) => place((at, ctx) => withTicks(at, "rename")!.setName({ name }, ctx));

	it("names a session by its first message and the last answer, once", async () => {
		const asked = "Hi, could you look at why the login page is blank?";
		await rename(firstMessageName(asked));
		const asks: string[] = [];
		const model: Parameters<TestHarness["respond"]>[0][number] = ({ messages }) => {
			const last = JSON.stringify(messages.at(-1)?.content);
			if (!last.includes("Create a concise title")) return fauxAssistantMessage([fauxText("It is fixed.")]);
			asks.push(last);
			return fauxAssistantMessage([fauxText('Title: "Fix the blank login page."')]);
		};
		h.respond(Array.from({ length: 8 }, () => model));
		await h.ask(asked, context);
		await place((at, ctx) =>
			until(at.info, ({ name }) => name === "Fix the blank login page", within("the title", ctx)),
		);
		assert.match(asks[0] ?? "", /User: Hi, could you look at.*Assistant: It is fixed\./);
		for (const more of ["Thanks!", "Bye", "One more thing"]) await h.ask(more, context);
		assert.equal(asks.length, 1);
		assert.deepEqual(h.errors, []);
	});

	it("leaves a name given while the title is written", async () => {
		await rename("Hi there");
		const given = Promise.withResolvers<void>();
		h.respond([
			fauxAssistantMessage([fauxText("Hello.")]),
			async () => {
				await rename("Mine");
				given.resolve();
				return fauxAssistantMessage([fauxText("Greeting")]);
			},
			fauxAssistantMessage([fauxText("Bye.")]),
		]);
		await h.ask("Hi there", context);
		await given.promise;
		await h.ask("Bye", context);
		assert.equal(await place(async (at) => at.info.value.name), "Mine");
		assert.deepEqual(h.errors, []);
	});
});

describe("what the naming reads", () => {
	const input = (said: string) => ({
		kind: INPUT_ENTRY,
		data: { author: { kind: "agent" } },
		model: [
			{
				role: "user",
				content: [
					{ type: "text", text: "<sender>" },
					{ type: "text", text: said },
				],
			},
		],
	});
	const answer = (text: string) => ({ kind: "pi.assistant", model: [fauxAssistantMessage([fauxText(text)])] });

	/** A chat of `turns` questions and answers, and how many of its entries were read. */
	function chat(turns: number) {
		const all = Array.from({ length: turns }, (_, at) => [input(`Question ${at}`), answer(`Answer ${at}`)]).flat();
		let read = 0;
		const entries = async (query: { order?: string }, limit: number, from: unknown) => {
			const ordered = query.order === "descending" ? all.toReversed() : all;
			const start = (from as number | undefined) ?? 0;
			const items = ordered.slice(start, start + limit);
			read += items.length;
			return { items, next: start + limit < all.length ? start + limit : undefined };
		};
		// Cast: a made-up chat, with what the naming looks at.
		return { api: { entries } as unknown as Pick<RunEndApi, "entries">, read: () => read };
	}

	it("is a page at each end of a long chat, not the whole of it", async () => {
		const { api, read } = chat(1000);
		assert.equal(await firstSaid(api, context), "Question 0");
		assert.equal(read(), 20, "all it reads after each run once the name is settled");
		assert.equal(await lastAnswer(api, context), "Answer 999");
		assert.equal(read(), 40);
	});

	it("is cut to what a title needs", () => {
		assert.equal(titleTranscript("  Hi ", ""), "User: Hi");
		const long = titleTranscript("a".repeat(5000), "b".repeat(5000));
		assert.equal(long, `User: ${"a".repeat(800)}…\n\nAssistant: ${"b".repeat(600)}…`);
	});
});

it("takes the title out of a chatty answer", () => {
	for (const [raw, title] of [
		["Fix the login page", "Fix the login page"],
		["Title: “Fix the login page.”\n\nIt is about…", "Fix the login page"],
		["```text\nFix the login page\n```", "Fix the login page"],
		["Назва: `Полагодити вхід`", "Полагодити вхід"],
		["x".repeat(200), "x".repeat(80)],
	] as const)
		assert.equal(titleFrom(raw), title);
	assert.throws(() => titleFrom("…"));
});

type Ctx = Parameters<Parameters<TestServer["host"]["root"]>[0]>[0];
type Place = Awaited<ReturnType<typeof get>>;
const get = (ctx: Ctx, workspace: TestHarness["workspace"]) => ctx.get(Workspace, { workspace });
