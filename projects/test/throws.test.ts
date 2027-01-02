// Parts of our plugins that throw, in a browser: only they are missing, Pi goes on, and the error is reported with its
// plugin's name. The parts throw by an edit of the copy of `wrap.tsx` that the test's server runs.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type KindName, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	agentAsks,
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	type TestThings,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../../kanban/contract.ts";
import { LandQuestion } from "../../team/questions.ts";
import { repositoryOf } from "./repository.ts";

/** Throws where the page was not told that this one is well (`mend`). */
const BROKEN = `
function Broken({ what, children }: { readonly what: string; readonly children: ReactNode }) {
	if (!new RegExp(localStorage.getItem("well") ?? "^$").test(what)) throw new Error(\`made up in \${what}\`);
	return children;
}
`;

let repository: Awaited<ReturnType<typeof repositoryOf>> | undefined;
let p: OpenedPage;
let things: TestThings;
let shop: WorkspaceId;

afterEach(async () => {
	await p?.close(context);
	await repository?.remove();
});

/** A page on `plugins`, each of their parts broken, and a project. */
async function open(plugins: readonly string[], beside: readonly string[] = []): Promise<void> {
	repository = await repositoryOf(plugins, beside);
	const wrap = join(repository.root, "projects/wrap.tsx");
	const [start, end, more] = (await readFile(wrap, "utf8")).split("<Part {...props} />");
	assert.ok(start !== undefined && end !== undefined && more === undefined);
	await writeFile(wrap, `${start}<Broken what={what}><Part {...props} /></Broken>${end}${BROKEN}`);
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	things = await thingsStore(p.server.host, context);
	shop = await make(Project.name, "Shop", things.pi, { folder: p.server.home });
}

/** From now on the parts whose names `names` finds don't throw, once they are mounted anew. */
const mend = (names: string) => p.browser.evaluate(`localStorage.setItem("well", ${JSON.stringify(names)})`);
const by = () => ({ kind: "person", person: p.as.person }) as const;
const make = (kind: KindName, name: string, workspace: WorkspaceId, input = {}) =>
	things.makeWorkspace({ kind, name, workspace, input, by: by() }, context);
const show = (at: string) => p.open(`/at/w/${at}?app=${CodingApp}`);
const visible = (selector: string) =>
	p.browser.wait(`document.querySelector('${selector}')?.checkVisibility() === true`);
const row = (workspace: WorkspaceId) => `[data-coding-row="${workspace}"]`;
/** The marks of ours on the page. */
const ours = () =>
	p.browser.evaluate<string[]>(
		`[...new Set([...document.querySelectorAll("*")].flatMap((each) => each.getAttributeNames()))].filter((name) => name.startsWith("data-vantuh"))`,
	);
/** Waits until each of `parts` was reported, as the errors tool of Pi Roam's agents has it. */
async function reported(parts: readonly (readonly [plugin: string, part: string])[]): Promise<void> {
	const lines = parts.map(([plugin, part]) => `page error: ${plugin}: Broken (render) Error: made up in ${part}`);
	const missing = () => lines.filter((line) => !p.server.pageErrors.some((each) => each.startsWith(line)));
	while (missing().length > 0) await new Promise((resolve) => setTimeout(resolve, 100));
}

it("leaves a session standing without them, and tries them again in the next one", { skip: BROWSER_SKIP }, async () => {
	await open([
		...["speed", "branch", "context", "limits", "dictation", "send-modes"],
		...["projects", "panes-as-tabs", "no-share", "read-aloud", "side-diff"],
	]);
	const script = [
		callAnswer("write", { path: "a.ts", content: "const a = 1;\n" }),
		callAnswer("edit", { path: "a.ts", edits: [{ oldText: "a = 1", newText: "a = 2" }] }),
		"Done.",
	];
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by(), name: p.as.name }, script },
		context,
	);
	const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
	const session = await make(SessionWorkspace.name, "Fix login", shop, input);
	const next = await make(SessionWorkspace.name, "Cart", shop, input);
	await show(session);
	const field = "[data-composer-field] [data-message]";
	await p.browser.settled(field);
	await p.browser.type(field, "Go");
	await p.browser.click("[data-composer-send]");
	await visible("[data-transcript-answer-foot]");
	await p.browser.click("[data-transcript-activity]");
	await p.browser.settled('[data-transcript-step="edit"] button');
	await p.browser.click('[data-transcript-step="edit"] button');
	await reported([
		...["speed", "branch", "context", "send-modes", "panes-as-tabs"].map((name) => [`vantuh.${name}`, name] as const),
		["vantuh.dictation", "dictation: mic"],
		["vantuh.limits", "limits: meter"],
		["vantuh.limits", "limits: rings"],
		["vantuh.projects", "projects: switcher"],
		["vantuh.projects", "projects: tile"],
		["vantuh.projects", "projects: counts"],
		["vantuh.projects", "vantuh.projects.rail: drawing around"],
		["vantuh.no-share", "vantuh.no-share.chip: drawing around"],
		["vantuh.read-aloud", "vantuh.read-aloud.foot: drawing around"],
		["diff.side-by-side", "side-diff"],
	]);
	assert.deepEqual(await ours(), []);
	for (const part of [row(session), field, "[data-transcript-answer-foot]", '[data-transcript-step="edit"]'])
		await visible(part);
	await p.browser.type(field, "And more");
	await visible("[data-composer-send]");

	// Once each: nothing tries them again and again.
	const logged = p.browser.errors.length;
	await new Promise((resolve) => setTimeout(resolve, 1000));
	assert.equal(p.browser.errors.length, logged);

	await mend(".");
	await p.browser.click(row(next));
	await visible("[data-vantuh-dictation]");
	await p.browser.click(row(session));
	await visible("[data-vantuh-read-aloud]");
	await p.browser.click('[data-figure="context"]');
	await visible("[data-vantuh-context]");
});

it("shows the whole tree when the sidebar can't name its project", { skip: BROWSER_SKIP }, async () => {
	await open(["projects"]);
	const work = await make(Project.name, "Work", things.pi, { folder: p.server.home });
	await p.open("/");
	await mend("drawing around|counts");
	await show(shop);
	await visible(row(work));
	assert.equal(await p.browser.evaluate(`document.querySelector("[data-vantuh-project-tile]")`), null);
	// The folder in the tile's place.
	await p.browser.wait(
		`[...document.querySelector('${row(shop)}').closest("li").querySelectorAll("svg")].some((icon) => icon.checkVisibility())`,
	);
	assert.equal(
		await p.browser.evaluate(`document.querySelector("[data-coding-places]").dataset.codingPlaces`),
		things.pi,
	);
	await mend(".");
	await show(shop);
	await visible(`[data-vantuh-project="${shop}"]`);
	await p.browser.wait(`document.querySelector('${row(work)}') === null`);
});

it("says that a page or a question stopped, beside the rest of Coding", { skip: BROWSER_SKIP }, async () => {
	await open(["kanban", "team"], ["dictation", "memory", "panes-as-tabs"]);
	const board = await things.make(
		{ workspace: shop, kind: BoardKind.name, name: "Board", input: {}, by: by() },
		context,
	);
	await show(`${shop}/t/${board}`);
	const stopped = (around: string) =>
		p.browser.wait(
			`document.querySelector('${around}')?.textContent.includes("This part stopped because of an error")`,
		);
	await stopped("[data-coding-hosted]");
	await reported([["vantuh.kanban", "kanban: board"]]);
	await visible(row(shop));

	const session = await make(SessionWorkspace.name, "Fix login", shop);
	const facts = { files: [], count: 0, added: 0, removed: 0, checks: [], diff: "git diff" };
	const input = { title: "Fix login", target: "main", summary: "Fixed.", message: "fix: login", ...facts };
	await agentAsks(p.server.host, sessionOf(session), LandQuestion, { input, why: "" }, context);
	await show(session);
	await stopped("[data-reveal-border]");
	await visible("[data-composer-field]");
	await reported([["vantuh.team", "team: question to merge"]]);
});
