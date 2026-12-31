// What was said is never lost, in a browser with stand-ins for the microphone, the connection and the transcriber: the
// connection breaks at each point on the way, the transcriber fails, the chat is left, the page is loaded anew. The words
// come once, into the field they were said for.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type FolderPath, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../../kanban/contract.ts";
import { repositoryOf } from "../../projects/test/repository.ts";
import { MAX_SECONDS } from "../contract.ts";
import { NETWORK } from "./network.ts";
import { hearsAlways } from "./transcriber.ts";

const WORDS = "Fix the login";
const model = hearsAlways(WORDS);

const FIELD = "[data-composer-field] [data-message]";
const MIC = "[data-vantuh-dictation]";
const PRESS = "[data-vantuh-dictation-mic]";
const AGAIN = `${MIC} [aria-label="Try again"]`;
const THROW_AWAY = `${MIC} [aria-label="Throw the recording away"]`;

/** A tone for a voice; `longest()` is the longest recording's end, which nobody waits for here. */
const MICROPHONE = `
	navigator.mediaDevices.getUserMedia = async () => {
		const audio = new AudioContext();
		const tone = audio.createOscillator();
		const out = audio.createMediaStreamDestination();
		tone.connect(out);
		tone.start();
		return out.stream;
	};
	const later = window.setTimeout;
	window.setTimeout = (act, ms, ...given) => {
		if (ms === ${MAX_SECONDS * 1000}) window.longest = act;
		return later(act, ms, ...given);
	};`;

let repository: Awaited<ReturnType<typeof repositoryOf>>;
let p: OpenedPage;
let session: WorkspaceId;
let other: WorkspaceId;
let board: string;

before(async () => {
	if (BROWSER_SKIP !== false) return;
	// Dictation takes its models' download from read-aloud.
	repository = await repositoryOf(["dictation", "read-aloud", "kanban"]);
	// Shorter parts, so that a second of sound has a few.
	const contract = join(repository.root, "dictation/contract.ts");
	writeFileSync(contract, readFileSync(contract, "utf8").replace("PART_BYTES = 150_000", "PART_BYTES = 16_000"));
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: MICROPHONE + NETWORK });
	const by = { kind: "person", person: p.as.person } as const;
	const { pi } = await thingsStore(p.server.host, context);
	await testModelProvider(p.server, { workspace: pi, by: { ...by, name: p.as.name }, script: ["Hello."] }, context);
	await p.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const make = async (name: string) =>
			(await makeWorkspace(things, SessionWorkspace, { workspace, name, input: {}, by }, ctx)).workspace;
		session = await make("Login");
		other = await make("Cart");
		const input = { folder: p.server.home as FolderPath };
		const project = (await makeWorkspace(things, Project, { workspace, name: "Site", input, by }, ctx)).workspace;
		const { thing } = await makeThing(things, BoardKind, { workspace: project, name: "Board", input: {}, by }, ctx);
		board = `/at/w/${project}/t/${thing}`;
	}, context);
});

after(async () => {
	await p?.close(context);
	await repository?.remove();
});

const open = async (chat: WorkspaceId) => {
	await p.open(`/at/w/${chat}?app=${CodingApp}`);
	await p.browser.settled(PRESS);
};
const go = async (chat: WorkspaceId) => {
	await p.browser.click(`a[href*="${chat}"]`);
	await p.browser.wait(`document.querySelector('[data-coding-session="${chat}"]') !== null`);
	await p.browser.settled(PRESS);
};
const press = () => p.browser.click(PRESS);
const mode = (is: string) => p.browser.wait(`document.querySelector('${MIC}')?.dataset.vantuhDictation === "${is}"`);
const said = (words: string) => p.browser.wait(`document.querySelector('${MIC}').textContent.includes("${words}")`);
const net = (does: string) => p.browser.evaluate(`void net.${does}`);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const record = async () => {
	await press();
	await mode("recording");
	await pause(1600);
};
const field = () => p.browser.text(FIELD);
/** The words stand in the field, once, and stay the only ones. */
const heardOnce = async () => {
	await mode("idle");
	await p.browser.wait(`document.querySelector('${FIELD}').textContent.includes("${WORDS}")`);
	await pause(1200);
	assert.equal((await field()).trim(), WORDS);
	assert.deepEqual(p.browser.errors, []);
};
const clear = async () => {
	await p.browser.click(FIELD);
	await p.browser.evaluate(`void (document.execCommand("selectAll"), document.execCommand("delete"))`);
	assert.equal((await field()).trim(), "");
};

beforeEach(async () => {
	if (BROWSER_SKIP !== false) return;
	model.fail(false);
	await open(session);
	await clear();
});

it("starts and ends without a connection, and goes out with it", { skip: BROWSER_SKIP }, async () => {
	await net("down()");
	await record();
	await press();
	await mode("offline");
	await said("Saved. Goes out when you are online.");
	const before = model.heard();
	await net("up()");
	await heardOnce();
	assert.equal(model.heard(), before + 1);
});

it("records on when the connection breaks", { skip: BROWSER_SKIP }, async () => {
	await record();
	await net("down()");
	await pause(500);
	await mode("recording");
	await press();
	await mode("offline");
	await net("up()");
	await heardOnce();
});

it("sends only what didn't arrive after a break between two parts", { skip: BROWSER_SKIP }, async () => {
	await record();
	await net("cut(2)");
	await press();
	await mode("offline");
	await net("up()");
	await heardOnce();
	assert.equal(await p.browser.evaluate("net.again"), 1, "only the part that was cut");
	assert.ok((await p.browser.evaluate<number>("net.parts")) >= 4);
});

it("is transcribed once when the answer doesn't come back", { skip: BROWSER_SKIP }, async () => {
	const before = model.heard();
	await record();
	await press();
	while (model.heard() === before) await pause(20);
	await net("down()");
	await mode("offline");
	await pause(1000);
	await net("up()");
	await heardOnce();
	assert.equal(model.heard(), before + 1);
});

it("a failure says why, and is tried again by hand", { skip: BROWSER_SKIP }, async () => {
	model.fail(true);
	await record();
	await press();
	await mode("failed");
	await said("Not transcribed: The model broke");
	assert.equal((await field()).trim(), "");
	await p.browser.click(AGAIN);
	await mode("transcribing");
	await mode("failed");
	model.fail(false);
	await p.browser.click(AGAIN);
	await heardOnce();
});

it("thrown away it is gone, after a reload too", { skip: BROWSER_SKIP }, async () => {
	model.fail(true);
	await record();
	await press();
	await mode("failed");
	await p.browser.click(THROW_AWAY);
	await mode("idle");
	model.fail(false);
	await open(session);
	await pause(1500);
	await mode("idle");
	assert.equal((await field()).trim(), "");
});

it("stops by itself after the longest time, and says so", { skip: BROWSER_SKIP }, async () => {
	await record();
	await p.browser.evaluate("longest()");
	await said("15 minutes is the most at once.");
	await heardOnce();
	await said("15 minutes is the most at once.");
});

it("waits for its own chat, over a reload too", { skip: BROWSER_SKIP }, async () => {
	await net("down()");
	await record();
	await press();
	await mode("offline");
	model.fail(true);
	await net("up()");
	await mode("failed");
	await go(other);
	await mode("idle");
	model.fail(false);
	await pause(1500);
	assert.equal((await field()).trim(), "", "nothing in another chat");
	await go(session);
	await heardOnce();
	await clear();

	model.fail(true);
	await record();
	await press();
	await mode("failed");
	model.fail(false);
	await open(session);
	await heardOnce();
});

it("left while it records, its words wait for the chat", { skip: BROWSER_SKIP }, async () => {
	await record();
	await go(other);
	await pause(1500);
	assert.equal((await field()).trim(), "");
	await go(session);
	await heardOnce();
	await clear();

	// An Apply puts a new mic there before the old one saved.
	await record();
	appendFileSync(join(repository.root, "dictation/web.tsx"), `\nReflect.set(globalThis, "edited", ${Date.now()});\n`);
	await p.server.apply(context);
	await heardOnce();
});

it("two windows on one chat write it once", { skip: BROWSER_SKIP }, async () => {
	model.fail(true);
	await record();
	await press();
	await mode("failed");
	// Another window has used it meanwhile.
	await p.browser.evaluate(`new Promise((resolve) => {
		indexedDB.open("vantuh.dictation").onsuccess = ({ target }) => {
			target.result.transaction("takes", "readwrite").objectStore("takes").clear().onsuccess = resolve;
		};
	}).then(() => {})`);
	model.fail(false);
	await p.browser.click(AGAIN);
	await mode("idle");
	await pause(500);
	assert.equal((await field()).trim(), "");
});

it("beside a task on the board, and along with a new one", { skip: BROWSER_SKIP }, async () => {
	const button = (text: string) =>
		`[...document.querySelectorAll("button")].find((each) => each.textContent === "${text}")`;
	const click = async (text: string) => {
		await p.browser.wait(`${button(text)} !== undefined`);
		await p.browser.evaluate(`${button(text)}.click()`);
	};
	const DESCRIPTION = "[data-sheet-frame] textarea";
	const described = (words: string) =>
		p.browser.wait(`document.querySelector('${DESCRIPTION}')?.value === "${words}"`);
	await p.open(board);
	await click("New task");
	await p.browser.settled(PRESS);
	await p.browser.call("Input.insertText", { text: "Login" });
	await net("down()");
	await record();
	await press();
	await mode("offline");
	model.fail(true);
	await net("up()");
	await mode("failed");
	await p.browser.evaluate(`document.querySelector('[data-sheet-frame] [aria-label="Title"]').focus()`);
	await click("Add");
	await p.browser.settled(`[data-kanban-details] ${PRESS}`);
	await mode("failed");
	model.fail(false);
	await p.browser.click(AGAIN);
	await described(WORDS);

	// Added while the mic still records.
	await p.browser.escape();
	await click("New task");
	await p.browser.settled(PRESS);
	await p.browser.call("Input.insertText", { text: "Cart" });
	await record();
	await click("Add");
	await p.browser.settled(`[data-kanban-details] ${PRESS}`);
	await described(WORDS);
	assert.deepEqual(p.browser.errors, []);

	// Cancelled while the mic still records: the next new task is another one.
	await p.browser.escape();
	await click("New task");
	await p.browser.settled(PRESS);
	await record();
	await click("Cancel");
	await click("New task");
	await p.browser.settled(PRESS);
	await pause(2000);
	await mode("idle");
	await described("");
});

it("goes along from a new chat's screen to the chat made of it", { skip: BROWSER_SKIP }, async () => {
	const newChat = async () => {
		await p.open(`/?app=${CodingApp}`);
		await p.browser.settled(PRESS);
	};
	const write = async (text: string) => {
		await p.browser.click(FIELD);
		await p.browser.call("Input.insertText", { text });
	};
	await newChat();
	await write("Hello there");
	await record();
	await p.browser.click('[data-composer-field] [aria-label="Send"]');
	await p.browser.wait(`document.querySelector("[data-coding-session]") !== null`);
	await heardOnce();

	await newChat();
	await pause(1500);
	assert.equal((await field()).trim(), "", "nothing stays for the next new chat");

	// Emptied by hand, and left for a chat that was there before.
	await write("Never mind");
	await record();
	await clear();
	await go(other);
	await pause(1500);
	assert.equal((await field()).trim(), "");
	await newChat();
	await heardOnce();
	await clear();
});
