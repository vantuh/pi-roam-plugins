// The Notifications page of the person's settings in a browser. The push service and the worker are stand-ins in the
// page, so nothing leaves the machine.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, type OpenedPage, openPage, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const repository = await repositoryOf(["push"], ["finished"]);
after(() => repository.remove());
const PAGE = "/?modal=pi.chrome.me/notifications";
const SWITCH = '[role="dialog"] [role="switch"]';

let p: OpenedPage;
afterEach(() => p?.close(context));

const open = (as: Parameters<typeof openPage>[0]["as"] = owner) =>
	openPage({ plugins: [repository.root], as, viewport: DESKTOP, ownServer: "its file of keys is its own" }, context);

/** A browser that has a subscription already, made with a key of 65 zeros. */
const SUBSCRIBED = `(() => {
	const bytes = (size, first) => Uint8Array.from({ length: size }, (_, at) => (at === 0 ? first : 1));
	const text = (of) => btoa(String.fromCharCode(...of)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
	const made = (name, key) => ({
		endpoint: "https://fcm.googleapis.com/fcm/send/" + name,
		options: { applicationServerKey: key.buffer },
		toJSON() { return { endpoint: this.endpoint, keys: { p256dh: text(bytes(65, 4)), auth: text(bytes(16, 1)) } }; },
		unsubscribe: async () => { now = null; return true; },
	});
	let now = made("old", new Uint8Array(65));
	const pushManager = {
		getSubscription: async () => now,
		subscribe: async ({ applicationServerKey }) => (now = made("new", applicationServerKey)),
	};
	const registration = { active: {}, pushManager, update: async () => {} };
	const serviceWorker = { getRegistration: async () => registration, register: async () => registration };
	Object.defineProperty(navigator, "serviceWorker", { value: serviceWorker });
	Object.defineProperty(Notification, "permission", { value: "granted" });
	window.subscribed = () => now?.endpoint;
})()`;

it("says why it can't tell whether the device is on", { skip: BROWSER_SKIP }, async () => {
	p = await open();
	await writeFile(join(p.server.dataDir, "vantuh.push.json"), "{ broken");
	await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: SUBSCRIBED });
	await p.open(PAGE);
	await p.browser.wait(`document.querySelector('[role="dialog"] [role="alert"]') !== null`);
});

it("tells who isn't an owner that it is the owners'", { skip: BROWSER_SKIP }, async () => {
	p = await open((server, ctx) => person(server, { name: "Ann" }, ctx));
	await p.open(PAGE);
	await p.browser.wait(`document.querySelector('[role="dialog"]')?.textContent.includes("owners")`);
});

it("subscribes anew when the browser's subscription has another key", { skip: BROWSER_SKIP }, async () => {
	p = await open();
	await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: SUBSCRIBED });
	await p.open(PAGE);
	await p.browser.wait(`document.querySelector('[role="dialog"] input[placeholder="you@example.com"]') !== null`);
	await p.browser.type('[role="dialog"] input[placeholder="you@example.com"]', "me@example.com");
	await p.browser.click(SWITCH);
	await p.browser.wait(`document.querySelector('${SWITCH}')?.getAttribute("aria-checked") === "true"`);
	assert.match(await p.browser.evaluate("window.subscribed()"), /new$/);
});
