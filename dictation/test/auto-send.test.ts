// The composer's mic in a browser, with a tone for a voice and a stand-in for the transcriber: its words wait in the
// field until "Send by itself" is on, then they go as the message, and while the agent works as send-modes says. Words
// that a broken connection held up wait. The screen stays on while it records. Words said before another tab hid the chat on a phone wait too.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { NETWORK } from "./network.ts";
import { hearsAlways } from "./transcriber.ts";

const FIELD = "[data-composer-field] [data-message]";
const MIC = "[data-composer-field] [data-vantuh-dictation]";
/** A run that goes on until the test ends. */
const BUSY = callAnswer("codemode", { code: '// @options: {"timeout_ms": 60000}\nwhile (true) {}' });
const SWITCH = "[data-vantuh-dictation-auto-send]";

hearsAlways("Fix the login");

it("sends a dictation by itself only once that is on", { skip: BROWSER_SKIP }, async () => {
	// Dictation takes its models' download from read-aloud.
	const repository = await repositoryOf(["dictation", "read-aloud", "send-modes"]);
	const p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	try {
		await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: NETWORK });
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const provider = await testModelProvider(
			p.server,
			{ workspace: things.pi, by: { ...by, name: p.as.name }, script: ["Fixed.", BUSY] },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const session = await things.makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Login", workspace: things.pi, input: { model }, by },
			context,
		);
		const chat = async (path = `/at/w/${session}`) => {
			await p.open(`${path}?app=${CodingApp}`);
			await p.browser.wait(`document.querySelector('${MIC}') !== null`);
			await p.browser.evaluate(`void (navigator.mediaDevices.getUserMedia = async () => {
				const audio = new AudioContext();
				const tone = audio.createOscillator();
				const out = audio.createMediaStreamDestination();
				tone.connect(out);
				tone.start();
				return out.stream;
			})`);
			await p.browser.evaluate(`void (navigator.wakeLock.request = async () => {
				window.screenLocks = (window.screenLocks ?? 0) + 1;
				return { release: async () => void window.screenLocks-- };
			})`);
		};
		const dictate = async () => {
			await p.browser.click(`${MIC} button`);
			await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "recording"`);
			assert.equal(await p.browser.evaluate("window.screenLocks"), 1, "the screen stays on while it records");
			await new Promise((resolve) => setTimeout(resolve, 1200));
			await p.browser.click(`${MIC} button`);
			await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "idle"`);
			assert.equal(await p.browser.evaluate("window.screenLocks"), 0, "and may go off again after");
		};

		await chat();
		await dictate();
		assert.match(await p.browser.text(FIELD), /Fix the login/, "off: the words wait in the field");
		assert.doesNotMatch(await p.browser.text("body"), /Fixed\./);

		await p.open(`/?app=${CodingApp}&modal=pi.chrome.me/preferences`);
		await p.browser.settled(SWITCH);
		await p.browser.click(SWITCH);
		await p.browser.wait(
			`document.querySelector('${SWITCH} [aria-checked="true"], ${SWITCH}[aria-checked="true"]') !== null`,
		);

		await chat();
		await dictate();
		await p.browser.wait(`document.body.textContent.includes("Fixed.")`);
		assert.doesNotMatch(await p.browser.text(FIELD), /Fix the login/, "on: the message went");

		// The next message starts a run that goes on: the one after it goes as send-modes says.
		await dictate();
		await p.browser.settled("[data-vantuh-send-modes]");
		await p.browser.click("[data-vantuh-send-modes] > button:last-of-type");
		await p.browser.settled('[data-vantuh-send-mode="followUp"]');
		await p.browser.click('[data-vantuh-send-mode="followUp"]');
		await p.browser.wait(`document.querySelector('[data-vantuh-send-modes="followUp"]') !== null`);
		await dictate();
		await p.browser.wait(`document.body.textContent.includes("Queued (follow-up)")`);

		// Words that a broken connection held up wait: the person may be writing something else by then.
		await p.browser.click(`${MIC} button`);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "recording"`);
		await new Promise((resolve) => setTimeout(resolve, 1200));
		await p.browser.evaluate("void net.cut(1)");
		await p.browser.click(`${MIC} button`);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "offline"`);
		await p.browser.evaluate("void net.up()");
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "idle"`);
		await new Promise((resolve) => setTimeout(resolve, 1000));
		assert.match(await p.browser.text(FIELD), /Fix the login/, "late words wait in the field");

		// Another window has put them in: what stands here isn't sent without them.
		await p.browser.click(`${MIC} button`);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "recording"`);
		await new Promise((resolve) => setTimeout(resolve, 1200));
		await p.browser.click(`${MIC} button`);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "transcribing"`);
		await new Promise((resolve) => setTimeout(resolve, 200));
		await p.browser.evaluate(`void (indexedDB.open("vantuh.dictation").onsuccess = ({ target }) =>
			target.result.transaction("takes", "readwrite").objectStore("takes").clear())`);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "idle"`);
		await new Promise((resolve) => setTimeout(resolve, 1000));
		assert.match(await p.browser.text(FIELD), /^Fix the login\s*$/, "the words of before, still there");

		// A phone's tab over the chat ends the take: its words wait, also for somebody who is back before they come.
		await p.browser.size(PHONE);
		await chat(`/w/${things.pi}/${session}/-/~side/pi.transcript.steps`);
		const tab = (pane: string) => p.browser.click(`[data-coding-chip="${pane}"] [role="tab"]`);
		await tab("transcript");
		await p.browser.click(`${MIC} button`);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "recording"`);
		await new Promise((resolve) => setTimeout(resolve, 1200));
		await tab("side:pi.transcript.steps");
		await tab("transcript");
		assert.equal(
			await p.browser.evaluate(`document.querySelector('${MIC}').dataset.vantuhDictation`),
			"transcribing",
		);
		await p.browser.wait(`document.querySelector('${MIC}').dataset.vantuhDictation === "idle"`);
		assert.match(await p.browser.text(FIELD), /Fix the login/);
		assert.deepEqual(p.browser.errors, []);
	} finally {
		await p.close(context);
		await repository.remove();
	}
});
