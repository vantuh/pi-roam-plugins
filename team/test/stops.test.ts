// When Main hears that a coordinator stopped, and when not, as it waits for a person who wrote in its chat. On a real
// server, with a clock that the test moves on.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	BACKGROUND_CONTEXT as context,
	type SessionId,
	type ThingId,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { activityOf } from "../sessions/sessions.ts";
import type { TaskRow } from "../store/tables.ts";
import { commit, World } from "./world.ts";

const HOUR = 60 * 60_000;
let w: World;
let ahead = 0;
beforeEach(() => {
	ahead = 0;
	const { now } = Date;
	mock.method(Date, "now", () => now() + ahead);
});
afterEach(async () => {
	mock.restoreAll();
	await w?.close();
});

/** Does `act` and waits until the session's agent has answered since and rests. */
async function answered({ session }: { session: SessionId }, act: () => Promise<unknown>): Promise<void> {
	const seen = async () => (await w.root((ctx) => activityOf([session], ctx))).get(session);
	const before = (await seen())?.answeredAt ?? 0;
	await act();
	for (let tries = 0; tries < 300; tries++) {
		const now = await seen();
		if (now !== undefined && now.answeredAt > before && now.run !== "busy" && now.busy === 0) return;
		await sleep(100);
	}
	throw new Error("it never answered");
}

/** Starts a task whose coordinator answers its brief and rests. */
async function rested(title: string): Promise<TaskRow> {
	const row = await w.started(title);
	const { answeredAt = 0 } = (await w.root((ctx) => activityOf([row.session], ctx))).get(row.session) ?? {};
	if (answeredAt === 0) await answered(row, async () => {});
	return row;
}

/** A person's message, sent as the chat's page sends it. */
const send = ({ session }: TaskRow, text: string) =>
	w.server.host.root(
		async (ctx) => {
			const chat = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "send")!;
			await chat.submit({ parts: [text], whenBusy: "followUp", requestId: text }, ctx);
		},
		context,
		{ principal: w.me },
	);
const personWrites = (row: TaskRow, text: string) => answered(row, () => send(row, text));

const mainWrites = (row: TaskRow, text: string) =>
	answered(row, () =>
		w.root(async (ctx) => {
			const author = { kind: "agent", session: w.main, name: "Main" } as const;
			const control = await ctx.get(SessionControl, { session: row.session });
			await control.send({ text, author, requestId: text, whenBusy: "followUp" }, ctx);
		}),
	);

/** Moves the clock on, again and again as a rest begins with a look, until `is` holds; the task's `stopped` then. */
async function hoursLater(title: string, is: (stopped: string, now: string) => boolean): Promise<string> {
	let stopped = "";
	let now = "";
	for (let tries = 0; tries < 150; tries++) {
		ahead += HOUR;
		stopped = (await w.tasks()).find((task) => task.title === title)!.stopped;
		const { said } = await w.as(w.main, (ref, ctx) => ref.now!({}, ctx));
		now = said.split("\n").find((line) => line.includes(`"${title}"`))!;
		if (is(stopped, now)) return stopped;
		await sleep(100);
	}
	throw new Error(`never; it is stopped: "${stopped}", and Main reads: ${now}`);
}
const isTold = async (title: string, why: RegExp) =>
	assert.match(await hoursLater(title, (stopped) => stopped !== ""), why);
/** Main reads that it talks, and wasn't told of a stop. */
const talks = async (title: string) =>
	assert.equal(await hoursLater(title, (stopped, now) => stopped !== "" || now.includes("talks with a person")), "");

it("tells Main nothing of a coordinator that answered a person, also after a restart, until Main writes", async () => {
	// The last answer takes its time, or the run could lie between two looks.
	const slowly = callAnswer("bash", { command: "sleep 3" });
	w = await new World().open({ coordinator: ["Read it.", "This way.", "I went on.", slowly, "Ask."] });
	const talk = await rested("Talk");
	await personWrites(talk, "What do you think?");
	await talks("Talk");
	await rested("Brief");
	await isTold("Brief", /ended its turn without submitting/);
	await talks("Talk");
	w.server = await w.server.restart(context);
	await talks("Talk");
	await mainWrites(talk, "Go on.");
	await isTold("Talk", /ended its turn without submitting/);
	await personWrites(talk, "Wait, a question.");
	await talks("Talk");
});

it("tells Main of a run that failed, whoever wrote last", async () => {
	w = await new World().open();
	const coordinator = await w.model("Short-lived");
	await w.asMe((ref, ctx) => ref.change!({ change: { models: { coordinator } } }, ctx));
	const row = await rested("Fails");
	await w.root(async (ctx) => {
		const area = await ctx.get(Workspace, { workspace: await w.area() });
		await withTicks(area, "move")!.removeThing({ thing: coordinator.provider as string as ThingId }, ctx);
	});
	await send(row, "Are you there?");
	await isTold("Fails", /its run failed/);
});

it("tells Main of a submission that was refused, whoever wrote last", async () => {
	w = await new World().open({}, { checks: ["sh -c 'echo 3 failed; exit 1' | tail -1"] });
	const row = await rested("Refused");
	commit(row.worktree, "a.md", "a\n");
	await answered(row, () => w.submit(row.session));
	await w.task("refused", ({ state, detail }) => state === "working" && detail.includes("the check failed"));
	await personWrites(row, "What happened?");
	await isTold("Refused", /ended its turn without submitting/);
});

it("takes a helper's report for part of what was asked before it", async () => {
	const spawn = (name: string) =>
		callAnswer("codemode", {
			// It takes its time, or the run could lie between two looks.
			code: `await tools.bash({ command: "sleep 3" });
				return await tools.pi__subagents__tools__spawn({ name: "${name}", task: "Look.", tools: [] });`,
		});
	const script = [spawn("one"), "Asked one.", "One is done.", spawn("two"), "Asked two.", "Two is done."];
	w = await new World().open({ coordinator: script });
	const row = await rested("Helped");
	await isTold("Helped", /ended its turn without submitting/);
	assert.match(await chatOf(row), /One is done/);
	await personWrites(row, "Have somebody look again.");
	await talks("Helped");
	assert.match(await chatOf(row), /Two is done/);
});

describe("after a question card", () => {
	const inCode = (code: string) => callAnswer("codemode", { code });
	const ask = inCode(`return await tools.pi__things__workspace__ask({ question: "Which one?" });`);

	it("tells Main of a coordinator that was answered there", async () => {
		w = await new World().open({ coordinator: ["Read it.", ask, "I asked you.", "Thanks."] });
		const row = await rested("Asks");
		await personWrites(row, "Ask me something.");
		await answered(row, () => w.reply({ text: "The first." }));
		await isTold("Asks", /ended its turn without submitting/);
		assert.match(await chatOf(row), /Thanks/);
	});

	it("tells Main nothing of one that took the card back, as the person answered in the chat", async () => {
		const takeBack = inCode(`const { rows } = await tools.pi__things__workspace__requests({});
			return await tools.pi__things__workspace__withdraw({ request: rows[0].request });`);
		w = await new World().open({ coordinator: ["Read it.", ask, "I asked you.", takeBack, "Thanks."] });
		const row = await rested("Asks");
		await personWrites(row, "Ask me something.");
		await personWrites(row, "I tell you here: the first.");
		await talks("Asks");
		assert.match(await chatOf(row), /pi\.things\.reply/, "it was told of the card's end after the person's words");
	});
});

const chatOf = ({ session }: TaskRow) =>
	w.root(async (ctx) => {
		const chat = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
		return JSON.stringify((await chat.entries({ limit: 100 }, ctx)).items);
	});
