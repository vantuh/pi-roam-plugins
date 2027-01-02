// The card with which an agent asks, in a browser: its frame says whether it waits for the reader. What the stylesheet
// reads of Pi Roam's page is no contract, so a new version that changes it fails here.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, Question, sessionOf } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	agentAsks,
	BROWSER_SKIP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const AMBER = "rgb(251, 185, 26)";
const GREEN = "rgb(166, 227, 161)";
const GREY = "rgb(69, 71, 90)";
const ACTIONS = "[data-reveal-border] form button";

let repository: Awaited<ReturnType<typeof repositoryOf>> | undefined;
let p: OpenedPage;

afterEach(async () => {
	await p?.close(context);
	await repository?.remove();
});

/** A session whose agent asks, shown. */
async function asks(): Promise<void> {
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const made = { kind: SessionWorkspace.name, name: "Asks", workspace: things.pi, input: {}, by };
	const session = await things.makeWorkspace(made, context);
	const input = { question: "Which one?", choices: ["This one", "That one"] };
	await agentAsks(p.server.host, sessionOf(session), Question, { input, why: "" }, context);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
}

/** Waits for the card's frame in `frame` and its title in `title`. */
async function framed(frame: string, title = frame): Promise<void> {
	const colors = `(() => {
		const card = document.querySelector("[data-reveal-border]:has(h3)");
		const title = [...(card?.querySelectorAll("span") ?? [])].find((each) => each.textContent === "Question");
		return title && getComputedStyle(card).borderTopColor + " " + getComputedStyle(title).color;
	})()`;
	let shown: string | undefined;
	for (let tries = 0; tries < 100 && shown !== `${frame} ${title}`; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 100));
		shown = await p.browser.evaluate<string | undefined>(colors);
	}
	assert.equal(shown, `${frame} ${title}`);
}

it(
	"frames a question amber while it waits, green once answered, grey if declined",
	{ skip: BROWSER_SKIP },
	async () => {
		repository = await repositoryOf(["theme"]);
		p = await openPage({ plugins: [repository.root], as: owner, viewport: PHONE, colorScheme: "dark" }, context);
		await asks();
		await framed(AMBER);
		const heights = `[...document.querySelectorAll("${ACTIONS}, [data-reveal-border] label")]
		.map((each) => each.getBoundingClientRect().height >= 44)`;
		assert.deepEqual(await p.browser.evaluate(heights), [true, true, true, true]);
		await p.browser.click("[data-reveal-border] label");
		await p.browser.click(`${ACTIONS}[type="submit"]:not([disabled])`);
		await framed(GREEN);
		assert.match(await p.browser.text("[data-request-settled]"), /answered: This one$/);

		await asks();
		await framed(AMBER);
		await p.browser.click(`${ACTIONS}[type="button"]`);
		await framed(GREY, "rgb(186, 194, 222)");
		assert.deepEqual(p.browser.errors, []);
	},
);
