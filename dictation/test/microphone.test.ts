// The microphone never stays on, in a browser with a stand-in for it that answers only when the test says so: each way
// out of a dictation, while the mic waits for the microphone and while it records, leaves no track live.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { hearsAlways } from "./transcriber.ts";

const FIELD = "[data-composer-field] [data-message]";
const MIC = "[data-composer-field] [data-vantuh-dictation]";

hearsAlways("Fix the login");

/** `mic.answer()` gives a tone to all who asked, `mic.refuse()` refuses them; `mic.live()` counts the tracks still on. */
const STAND_IN = `
	const asked = [];
	const tracks = [];
	const settle = (how) => { for (const each of asked.splice(0)) each[how](); };
	window.mic = {
		asked: () => asked.length,
		live: () => tracks.filter((track) => track.readyState === "live").length,
		answer: () => settle("answer"),
		refuse: () => settle("refuse"),
	};
	navigator.mediaDevices.getUserMedia = () => new Promise((resolve, reject) => asked.push({
		answer: () => {
			const audio = new AudioContext();
			const tone = audio.createOscillator();
			const out = audio.createMediaStreamDestination();
			tone.connect(out);
			tone.start();
			tracks.push(...out.stream.getTracks());
			resolve(out.stream);
		},
		refuse: () => reject(new DOMException("Permission denied", "NotAllowedError")),
	}));`;

let repository: Awaited<ReturnType<typeof repositoryOf>>;
let p: OpenedPage;
let session: WorkspaceId;
let other: WorkspaceId;

before(async () => {
	if (BROWSER_SKIP !== false) return;
	// Dictation takes its models' download from read-aloud.
	repository = await repositoryOf(["dictation", "read-aloud"]);
	p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
	await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: STAND_IN });
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const make = (name: string) =>
		things.makeWorkspace({ kind: SessionWorkspace.name, name, workspace: things.pi, input: {}, by }, context);
	session = await make("Login");
	other = await make("Cart");
});

after(async () => {
	await p?.close(context);
	await repository?.remove();
});

beforeEach(async () => {
	if (BROWSER_SKIP !== false) return;
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await p.browser.settled(`${MIC} button`);
});

const press = () => p.browser.click(`${MIC} button`);
const mode = (is: string) => p.browser.wait(`document.querySelector('${MIC}')?.dataset.vantuhDictation === "${is}"`);
const asked = () => p.browser.wait("mic.asked() > 0");
const answer = () => p.browser.evaluate("mic.answer()");
const said = (words: string) => p.browser.wait(`document.querySelector('${MIC}').textContent.includes("${words}")`);
const live = (count: number) => p.browser.wait(`mic.live() === ${count}`);
const record = async () => {
	await press();
	await asked();
	await answer();
	await mode("recording");
	await live(1);
};
/** Off, and it stays off: a recorder that starts late has had its time. */
const off = async () => {
	await new Promise((resolve) => setTimeout(resolve, 500));
	assert.equal(await p.browser.evaluate("mic.live()"), 0, "no microphone is on");
	assert.deepEqual(p.browser.errors, []);
};

/** The ways out that take the mic itself off the page. */
const LEAVING: readonly (readonly [string, () => Promise<unknown>])[] = [
	[
		"another session",
		async () => {
			await p.browser.click(`a[href*="${other}"]`);
			await p.browser.wait(`document.querySelector('[data-coding-session="${other}"]') !== null`);
		},
	],
	[
		"an Apply",
		async () => {
			await p.browser.evaluate(`void (window.before = document.querySelector('${MIC}'))`);
			// Another script than the last, or the page has nothing to take over.
			appendFileSync(
				join(repository.root, "dictation/web.tsx"),
				`\nReflect.set(globalThis, "edited", ${Date.now()});\n`,
			);
			await p.server.apply(context);
			await p.browser.wait("!window.before.isConnected");
		},
	],
];
for (const [name, leave] of LEAVING) {
	it(`${name} while it waits for the microphone`, { skip: BROWSER_SKIP }, async () => {
		await press();
		await asked();
		await leave();
		await answer();
		await off();
	});

	it(`${name} while it records`, { skip: BROWSER_SKIP }, async () => {
		await record();
		await leave();
		await off();
	});
}

it("says that it waits, and a second press calls it off", { skip: BROWSER_SKIP }, async () => {
	await press();
	await asked();
	await mode("waiting");
	assert.equal(
		await p.browser.evaluate(`document.querySelector('${MIC} button').ariaLabel`),
		"Waiting for the microphone…",
	);
	await press();
	await mode("idle");
	await answer();
	await off();
	await mode("idle");
});

it("records once, however often it was pressed before", { skip: BROWSER_SKIP }, async () => {
	for (const _ of [1, 2, 3]) await press();
	await asked();
	await answer();
	await mode("recording");
	await live(1);
	await new Promise((resolve) => setTimeout(resolve, 1000));
	await press();
	await mode("idle");
	await off();
	assert.match(await p.browser.text(FIELD), /^Fix the login\s*$/);
});

it("a refusal, and a recorder that fails", { skip: BROWSER_SKIP }, async () => {
	await press();
	await asked();
	await p.browser.evaluate("mic.refuse()");
	await said("No microphone: Permission denied");
	await mode("idle");

	await p.browser.evaluate(`void (MediaRecorder.prototype.start = () => { throw new Error("The recorder failed"); })`);
	await press();
	await asked();
	await answer();
	await said("The recorder failed");
	await mode("idle");
	await off();
});

it("on a phone, another tab over the chat", { skip: BROWSER_SKIP }, async () => {
	await p.browser.size(PHONE);
	try {
		await p.open(
			`/w/${(await thingsStore(p.server.host, context)).pi}/${session}/-/~side/pi.transcript.steps?app=${CodingApp}`,
		);
		const tab = (pane: string) => p.browser.click(`[data-coding-chip="${pane}"] [role="tab"]`);
		await tab("transcript");
		await p.browser.settled(`${MIC} button`);

		await press();
		await asked();
		await tab("side:pi.transcript.steps");
		await answer();
		await off();

		await tab("transcript");
		await mode("idle");
		await record();
		await new Promise((resolve) => setTimeout(resolve, 1000));
		await tab("side:pi.transcript.steps");
		await live(0);
		// What was said until then isn't lost.
		await mode("idle");
		await tab("transcript");
		await p.browser.wait(`document.querySelector('${FIELD}').textContent.includes("Fix the login")`);
	} finally {
		await p.browser.size(DESKTOP);
	}
});
