// The amber number on a session's row while its agent waits for the person, in a browser: with each of the plugins that
// draw around the rail, alone and together, exactly one a row; and the session's own mark back once nothing waits.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	MyMarks,
	Question,
	Request,
	type RequestId,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	agentAsks,
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../attention/test/repository.ts";

const BESIDE = [
	["projects"],
	["team"],
	["attention"],
	["projects", "team"],
	["attention", "projects"],
	["attention", "team"],
	["attention", "projects", "team"],
];

let repository: Awaited<ReturnType<typeof repositoryOf>> | undefined;
let p: OpenedPage;
let project: WorkspaceId;
const sessions = new Map<string, WorkspaceId>();

afterEach(async () => {
	await p?.close(context);
	await repository?.remove();
});

/**
 * A project with a session at work, one at rest and one pinned; in Global one whose run failed (it has no model there)
 * and one at rest.
 */
async function open(plugins: readonly string[], colorScheme: "light" | "dark" = "dark"): Promise<void> {
	const beside = ["projects", "panes-as-tabs"].filter((name) => !plugins.includes(name));
	repository = await repositoryOf(plugins, beside);
	p = await openPage(
		{ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme },
		context,
	);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const input = { folder: p.server.home };
	project = await things.makeWorkspace({ kind: Project.name, name: "Site", workspace: things.pi, input, by }, context);
	const script = [callAnswer("bash", { command: "sleep 120" })];
	const provider = await testModelProvider(p.server, { workspace: project, by: p.as, script }, context);
	const model = { provider, model: "faux-1" as ModelId, thinking: "off" as const };
	for (const [name, workspace, start] of [
		["Works", project, { model }],
		["Rests", project, {}],
		["Pinned", project, {}],
		["Broke", things.pi, {}],
		["Global", things.pi, {}],
	] as const) {
		const made = { kind: SessionWorkspace.name, name, workspace, input: start, by };
		sessions.set(name, await things.makeWorkspace(made, context));
	}
	for (const name of ["Works", "Broke"]) await send(name);
	await asMe(async (ctx) => {
		const row = sessions.get("Pinned")!;
		await (await ctx.get(MyMarks, {})).set({ workspace: row, row, mark: "pi.coding.pinned", value: true }, ctx);
	});
	await p.open(`/at/w/${sessions.get("Rests")}?app=${CodingApp}`);
	if (plugins.includes("projects")) {
		// Global's sessions too, not only those of the shown one's project.
		await p.browser.click("[data-vantuh-project]");
		await p.browser.click('[data-vantuh-choice="all"]');
	}
	await p.browser.wait(`document.querySelector('[data-coding-pinned] [data-coding-row]') !== null`);
}

function asMe<T>(fn: Parameters<typeof p.server.host.root<T>>[0]): Promise<T> {
	return p.server.host.root(fn, context, { principal: p.as });
}

async function send(name: string): Promise<void> {
	const session = sessionOf(sessions.get(name)!);
	const author = { kind: "person", person: p.as.person, name: "Me" } as const;
	await p.server.host.root(
		async (ctx) =>
			(await ctx.get(SessionControl, { session })).send(
				{ text: "Do it.", author, requestId: name, whenBusy: "followUp" },
				ctx,
			),
		context,
	);
}

const asks = (name: string) =>
	agentAsks(
		p.server.host,
		sessionOf(sessions.get(name)!),
		Question,
		{ input: { question: "Merge it?" }, why: "" },
		context,
	);
const declines = (request: RequestId) => asMe(async (ctx) => (await ctx.get(Request, { request })).decline!({}, ctx));

/** What a row's end says to the eye: its status mark, then each amber sign's text. */
const END = (row: WorkspaceId) => `(() => {
	let line = document.querySelector('[data-coding-row="${row}"]');
	while (line !== null && line.querySelector("[data-coding-status]") === null) line = line.parentElement;
	return [...(line?.querySelectorAll("[data-coding-status] *") ?? [])].flatMap((each) =>
		!each.checkVisibility() ? []
		: each.dataset.sessionMark !== undefined ? [each.dataset.sessionMark]
		: getComputedStyle(each).backgroundColor === "rgb(251, 185, 26)" ? [each.textContent] : []).join(" ");
})()`;

async function says(name: string, wanted: string, row = sessions.get(name)!): Promise<void> {
	let shown: string | undefined;
	for (let tries = 0; tries < 100 && shown !== wanted; tries++) {
		shown = await p.browser.evaluate<string>(END(row));
		if (shown !== wanted) await new Promise((resolve) => setTimeout(resolve, 100));
	}
	assert.equal(shown, wanted, `the end of ${name}'s row`);
}

for (const plugins of BESIDE)
	it(`says which session waits, with ${plugins.join(", ")} on`, { skip: BROWSER_SKIP }, async () => {
		await open(plugins);
		const counts = plugins.includes("projects");
		await says("Works", "working");
		await says("Broke", "failed");
		await says("Rests", "");
		const first = await asks("Works");
		if (counts) await says("Site", "1", project);
		await says("Works", "1");
		const second = await asks("Works");
		await says("Works", "2");
		const words = `[...document.querySelector('[data-coding-row="${sessions.get("Works")}"]').closest("li")
			.querySelectorAll('[role="img"]')].map((each) => each.ariaLabel + each.title)`;
		assert.deepEqual(await p.browser.evaluate(words), ["2 waiting for you".repeat(2)]);
		for (const name of ["Rests", "Pinned", "Global"]) {
			await asks(name);
			await says(name, "1");
		}
		await asks("Broke");
		await says("Broke", "failed 1");
		if (counts) await says("Site", "4", project);

		// Nothing waits any more: its own mark again, the others' stay.
		await declines(first);
		await says("Works", "1");
		await declines(second);
		await says("Works", "working");
		await says("Global", "1");
		assert.deepEqual(p.browser.errors, []);
	});
