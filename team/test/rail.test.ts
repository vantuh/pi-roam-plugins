// The sidebar of a project with a team in a browser: Main, its coordinators and their subagents as a tree, the rest in
// "Other sessions"; alone and beside the other plugins that draw around the same rail, as only one replacement of it
// stands at a time. Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import {
	type Attention,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	idOf,
	MyMarks,
	type SessionId,
	SessionRequestWrites,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, ReadAt, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	person,
	TEST_MODEL_PROVIDER,
	thingsStore,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { ProjectsApp } from "../../projects/plugin.ts";
import { repositoryOf } from "../../projects/test/repository.ts";
import { LandQuestion } from "../questions.ts";
import { activityOf, thingsIn } from "../sessions/sessions.ts";
import { TeamStore } from "../store/store.ts";
import { World } from "./world.ts";

const BESIDE = [["team"], ["team", "projects"]];
const ALL = ["projects", "panes-as-tabs", "rail-keys", "theme"];
const repositories = new Map<string, Awaited<ReturnType<typeof repositoryOf>>>();
after(async () => {
	for (const repository of repositories.values()) await repository.remove();
});

/** A wait in the browser has no end of its own. */
const LIMITED = { skip: BROWSER_SKIP, timeout: 90_000 };

let p: OpenedPage;
let w: World;
const sessions = new Map<string, WorkspaceId>();
/** Each subagent's session and conversation by its name. */
const helpers = new Map<string, { readonly session: SessionId; readonly conversation: ConversationKey }>();
afterEach(async () => {
	await p?.close(context);
	await w?.close();
});

type Look = { readonly viewport?: Viewport; readonly colorScheme?: "light" | "dark" };

/** An agent that starts `names` as its subagents and says so: a "busy" one works on and on, a "broken" one fails. */
const starts = (...names: string[]) => {
	const roles = names.map((name) => [
		name,
		/busy/.test(name) ? "worker" : /broken/.test(name) ? "designer" : "reviewer",
	]);
	const role = "await tools.vantuh__team__team__role({ role, task: 'Do your part.' })";
	const spawn = `await tools.pi__subagents__tools__spawn({ name, ...${role} })`;
	return [
		callAnswer("codemode", { code: `for (const [name, role] of ${JSON.stringify(roles)}) ${spawn};` }),
		"They are at it.",
	];
};

const LONG = "Teach the lander to wait for a branch";

/** A project with a team: Main and three tasks, one of them landed, each with subagents; other sessions, a project below. */
async function open(plugins: readonly string[], look: Look = {}, as?: "guest"): Promise<void> {
	const key = plugins.join();
	const beside = ["kanban", "projects", "panes-as-tabs"].filter((name) => !plugins.includes(name));
	const repository = repositories.get(key) ?? (await repositoryOf(plugins, beside));
	repositories.set(key, repository);
	p = await openPage(
		{
			plugins: [repository.root, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			...look,
			as: async (server) => {
				const me = await owner(server, context);
				w = await new World().open({ main: starts("scout"), reviewer: ["All good."] }, {}, { server, as: me });
				return as === "guest" ? person(server, { name: "Guest", in: [w.project], role: "viewer" }, context) : me;
			},
		},
		context,
	);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: w.me.person } as const;
	const input = { folder: p.server.home };
	await things.makeWorkspace({ kind: Project.name, name: "Docs", workspace: w.project, input, by }, context);
	const plain = await things.makeWorkspace(
		{ kind: Project.name, name: "Plain", workspace: things.pi, input, by },
		context,
	);
	for (const [name, workspace] of [
		["Old chat", w.project],
		["New chat", w.project],
		["No team", plain],
	] as const)
		sessions.set(
			name,
			await things.makeWorkspace({ kind: SessionWorkspace.name, name, workspace, input: {}, by }, context),
		);
	sessions.set("Main", w.main);
	const [busy, broken] = [
		await w.model("Busy", [callAnswer("bash", { command: "sleep 600" })]),
		await w.model("Broken", ["\u0001call x {"]),
	];
	await w.root(async (ctx) =>
		(await ctx.get(SessionControl, { session: w.main })).send(
			{
				text: "Look around.",
				author: { kind: "person", person: w.me.person, name: "Me" },
				requestId: "look",
				whenBusy: "followUp",
			},
			ctx,
		),
	);
	await rested("Main", 1);
	// Each starts once the one before rests: the last is the newest then.
	for (const [title, ...names] of [
		["Old fix", "broken helper"],
		["Fix it", "reviewer", "busy worker"],
		[LONG],
	] as const) {
		const coordinator = await w.model(title, starts(...names));
		await w.asMe((ref, ctx) =>
			ref.change!({ change: { models: { coordinator, worker: busy, designer: broken } } }, ctx),
		);
		sessions.set(title, (await w.started(title)).session);
		await rested(title, names.length);
	}
	await over("Old fix", "landed");
	const now = Date.now();
	for (const [at, name] of ["Main", "Old chat", "Fix it", "New chat"].entries())
		await facts(name, "none", now - (4 - at) * 60_000);
}

/** Waits until the subagents of `session` stand as their models have it and it has answered each; keeps their ids. */
async function rested(session: string, count: number): Promise<void> {
	const workspace = sessions.get(session)!;
	let last: unknown;
	for (let tries = 0; tries < 300; tries++) {
		const [rows, summary] = await w.root(async (ctx) => {
			const [row] = await thingsIn(workspace, AgentKind.name, ctx);
			const thing = row && idOf(AgentKind, row);
			if (thing === undefined) return [[], undefined] as const;
			const list = await (await ctx.get(AgentKind.contract, { workspace, thing })).subagents.watch(ctx);
			await list.stop();
			return [list.value.rows, (await activityOf([sessionOf(workspace)], ctx)).get(workspace)] as const;
		});
		last = [rows.map(({ name, run }) => [name, run]), summary];
		const [ended, busy] = [
			rows.filter(({ name }) => !/busy/.test(name)),
			rows.filter(({ name }) => /busy/.test(name)),
		];
		const answered = Math.max(1, ...ended.map(({ lastActivityAt }) => lastActivityAt));
		if (
			rows.length === count &&
			busy.every(({ run }) => run.kind === "busy") &&
			ended.every(
				({ name, run, lastActivityAt }) =>
					run.kind === (/broken/.test(name) ? "failed" : "idle") && lastActivityAt > 0,
			) &&
			summary?.run === "idle" &&
			summary.answeredAt >= answered
		) {
			for (const { name, conversation } of rows) helpers.set(name, { session: sessionOf(workspace), conversation });
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`${session} never rested: ${JSON.stringify(last)}`);
}

/** Ends a task as if the lander or a person had. */
async function over(title: string, state: "landed" | "closed" | "failed"): Promise<void> {
	const { task } = await w.task("at work", (row) => row.state === "working", title);
	await w.root(async (ctx) =>
		(await ctx.get(TeamStore, {})).patch({ task, from: ["working"], set: { state, cleaned: 1 } }, ctx),
	);
}

/** Shows a session's row as its plugin would. */
async function facts(name: string, attention: Attention, touchedAt = Date.now(), answeredAt = 0): Promise<void> {
	const things = await p.server.host.get(Things, {}, context);
	const run = attention === "working" ? "busy" : "idle";
	const summary = {
		run,
		busy: run === "busy" ? 1 : 0,
		answeredAt: answeredAt as EpochMs,
		main: "1" as ConversationKey,
	} as const;
	const row = sessions.get(name)!;
	await setRowFacts(things, SessionWorkspace, { row, touchedAt: touchedAt as EpochMs, attention, summary }, context);
}

/** Marks a session's row for the person of the page. */
async function marks(name: string, mark: string, value: number | boolean): Promise<void> {
	const row = sessions.get(name)!;
	await w.server.host.root(
		async (ctx) => (await ctx.get(MyMarks, {})).set({ workspace: row, row, mark, value }, ctx),
		context,
		{ principal: p.as },
	);
}

const show = (name: string) => p.open(`/at/w/${sessions.get(name)}?app=${CodingApp}`);
/** Where a subagent's chat is, whatever the page has open. */
const addressOf = (name: string) => {
	const { session, conversation } = helpers.get(name)!;
	return `/at/w/${session}/-/~side/pi.subagents.pane/${conversation}?app=${CodingApp}`;
};
const row = (name: string) => `[data-coding-row="${sessions.get(name)}"]`;
const helper = (name: string) =>
	`[data-vantuh-helper="${helpers.get(name)!.session}:${helpers.get(name)!.conversation}"]`;
const arrow = (name: string) => `[data-vantuh-role]:has(${row(name)}) > button`;
const OTHERS = '[data-vantuh-sessions="others"]';
const FINISHED = '[data-vantuh-sessions="finished"]';

/** Every row of the project's level as it shows, top to bottom, with a dash for each step it is indented. */
const ROWS = () => `(() => {
	const level = document.querySelector('[data-coding-level="${w.project}"]');
	if (level === null) return "";
	const found = [...level.querySelectorAll("[data-coding-row-name], [data-vantuh-sessions], [data-vantuh-helper]")]
		.filter((each) => each.getClientRects().length > 0)
		.map((each) => [each.title || each.textContent, each.matches("span") ? each.closest("a").parentElement : each])
		.map(([name, line]) => [name, parseFloat(getComputedStyle(line).paddingInlineStart)]);
	const starts = [...new Set(found.map(([, start]) => start))].sort((a, b) => a - b);
	return found.map(([name, start]) => "-".repeat(starts.indexOf(start)) + name).join(", ");
})()`;

/** Until these show and stay: each plugin around the rail draws it anew as it loads, which would swallow a press. */
async function rows(wanted: string): Promise<void> {
	let shown = "";
	for (let tries = 0, same = 0; tries < 100 && same < 3; tries++) {
		shown = await p.browser.evaluate<string>(ROWS());
		same = shown === wanted ? same + 1 : 0;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	assert.equal(shown, wanted);
}

/** A picture to look at, when `TEAM_PICTURES` names a folder. */
async function picture(name: string): Promise<void> {
	const folder = process.env.TEAM_PICTURES;
	if (folder === undefined) return;
	// A working mark never stops moving.
	await p.browser.wait(`!document.getAnimations().some((each) => each instanceof CSSTransition)`);
	await p.browser.screenshot(`${folder}/${name}.png`);
}

/** A question to the person from a session's agent, or from one of its subagents. */
async function asks(session: string, helper?: string): Promise<void> {
	const input = {
		title: session,
		target: "main",
		summary: "",
		message: "",
		files: [],
		count: 0,
		added: 0,
		removed: 0,
	};
	const conversation = helper === undefined ? ROOT_MAIN : helpers.get(helper)!.conversation;
	await w.server.host.root(
		async (ctx) =>
			(await ctx.get(SessionRequestWrites, { session: sessionOf(sessions.get(session)!) })).raise(
				{
					type: LandQuestion.name,
					input: { ...input, checks: [], diff: "" },
					why: "",
					origin: { conversation, toolCall: "ask" },
					invocation: String(2 ** 47 + helpers.size + (helper?.length ?? 0)),
				},
				ctx,
			),
		context,
		{ principal: { kind: "worker", session: sessionOf(sessions.get(session)!) } },
	);
}

const shows = (expression: string) => p.browser.wait(`(${expression}) === true`);
const isOpen = (name: string) => shows(`location.pathname.endsWith("/${sessions.get(name)}")`);
/** The subagent's chat is the one view, as wide as the session, with a field to write in; its row is the selected one. */
async function isWide(name: string): Promise<void> {
	const { session, conversation } = helpers.get(name)!;
	const pane = `[data-subagents-pane="${conversation}"]`;
	await shows(`location.pathname.endsWith("/${session}/-/~side/pi.subagents.pane/${conversation}")`);
	await shows(`document.querySelector('${pane} [data-composer-field]') !== null`);
	const area = `document.querySelector('[data-coding-session="${session}"] [data-coding-area]')`;
	await shows(`Math.abs(document.querySelector('${pane}').clientWidth - ${area}.clientWidth) < 40`);
	assert.deepEqual(
		await p.browser.evaluate(
			`[...document.querySelectorAll('[data-coding-rail] [aria-current="page"]')].map((each) => each.title || each.textContent)`,
		),
		[name],
	);
}

for (const plugins of BESIDE)
	it(`draws the tree with ${plugins.join(", ")} on`, LIMITED, async () => {
		await open(plugins);
		await show("Main");
		const [main, others] = ["Team, Main", "Other sessions, Docs"];
		await rows(`${main}, -${LONG}, -Fix it, -Finished 1, ${others}`);

		// A press opens the chat and unfolds; the arrow does the second alone.
		await p.browser.click(row("Fix it"));
		await isOpen("Fix it");
		await rows(`${main}, -${LONG}, -Fix it, --busy worker, --reviewer, -Finished 1, ${others}`);
		await p.browser.click(arrow("Fix it"));
		await p.browser.click(arrow("Main"));
		await rows(`${main}, -scout, -${LONG}, -Fix it, -Finished 1, ${others}`);
		await isOpen("Fix it");
		assert.equal(await p.browser.evaluate(`document.querySelector('${arrow(LONG)}')`), null, "it has no subagents");

		// Folds are kept, and a folded group shows the session the page is on.
		await p.browser.click(FINISHED);
		await p.browser.click(row("Old fix"));
		await isOpen("Old fix");
		await p.browser.reload();
		await rows(`${main}, -scout, -${LONG}, -Fix it, -Finished 1, --Old fix, ---broken helper, ${others}`);
		await p.browser.click(`${FINISHED}[aria-expanded="true"]`);
		await p.browser.click(OTHERS);
		await rows(
			`${main}, -scout, -${LONG}, -Fix it, -Finished 1, --Old fix, ---broken helper, Other sessions, -New chat, -Old chat, Docs`,
		);
		await show("New chat");
		await rows(`${main}, -scout, -${LONG}, -Fix it, -Finished 1, Other sessions, -New chat, -Old chat, Docs`);
		await p.browser.click(`${OTHERS}[aria-expanded="true"]`);
		await rows(`${main}, -scout, -${LONG}, -Fix it, -Finished 1, Other sessions, -New chat, Docs`);

		// A project without a team keeps Pi's own list.
		await show("No team");
		await p.browser.wait(`document.querySelector('${row("No team")}') !== null`);
		assert.equal(
			await p.browser.evaluate(`document.querySelector('[data-vantuh-role], [data-vantuh-sessions]')`),
			null,
		);
	});

for (const plugins of [["team"], ["team", "panes-as-tabs"]])
	it(`opens a subagent's chat at the whole width with ${plugins.join(", ")} on`, LIMITED, async () => {
		await open(plugins);
		await show("Main");
		await p.browser.click(arrow("Fix it"));
		await p.browser.click(helper("reviewer"));
		await isWide("reviewer");
		await p.browser.reload();
		await isWide("reviewer");
		await p.browser.back();
		await isOpen("Main");

		// Folded, the subagent the page shows keeps its row, also when its address is opened.
		await p.browser.click(arrow("Fix it"));
		await p.open(addressOf("reviewer"));
		await isWide("reviewer");
		await rows(`Team, Main, -${LONG}, -Fix it, --reviewer, -Finished 1, Other sessions, Docs`);

		// One that Pi itself put in a split comes along, so the next is as wide too.
		const busy = helpers.get("busy worker")!.conversation;
		await p.open(addressOf("busy worker"));
		await shows(`document.querySelectorAll('[data-subagents-pane], [data-transcript-scroller]').length > 1`);
		await shows(`document.querySelector('[data-subagents-pane="${busy}"]').clientWidth < 600`);
		await p.browser.click(arrow("Fix it"));
		await p.browser.click(helper("reviewer"));
		await isWide("reviewer");
		await p.browser.click(helper("busy worker"));
		await isWide("busy worker");
	});

it("says at a fold's row what is wanted inside", LIMITED, async () => {
	await open(["team"]);
	const { task } = await w.task("over", ({ state }) => state === "landed", "Old fix");
	await w.root(async (ctx) =>
		(await ctx.get(TeamStore, {})).patch({ task, from: ["landed"], set: { state: "working" } }, ctx),
	);
	await show("Main");
	const within = (name: string, what: string) => `document.querySelector('${name}').querySelector('${what}') !== null`;
	const [failed, waits] = ['[data-session-mark="failed"]', '[title="1 waiting for you"]'];
	const line = (name: string) => `[data-vantuh-role]:has(${row(name)})`;
	await p.browser.wait(within(line("Old fix"), failed));
	await p.browser.click(arrow("Old fix"));
	await p.browser.wait(within(helper("broken helper"), failed));
	assert.equal(await p.browser.evaluate(within(line("Old fix"), failed)), false);
	await p.browser.click(arrow("Old fix"));
	await asks("Fix it", "reviewer");
	await p.browser.wait(within(line("Fix it"), waits));
	// Unfolded, the subagent's own row says it.
	await p.browser.click(arrow("Fix it"));
	await p.browser.wait(within(helper("reviewer"), waits));
	await facts("New chat", "working");
	await p.browser.wait(within(OTHERS, '[data-session-mark="working"]'));
});

for (const plugins of BESIDE)
	it(`says once where a question waits with ${plugins.join(", ")} on`, LIMITED, async () => {
		await open(plugins);
		await show("Main");
		for (const name of ["Main", "Old chat", "Old fix"]) await asks(name);
		const ambers = (...wanted: string[]) =>
			p.browser.wait(`[...document.querySelectorAll('[data-coding-level="${w.project}"] *')]
				.filter((each) => getComputedStyle(each).backgroundColor === "rgb(251, 185, 26)")
				.map((each) => each.closest("li").querySelector("[data-coding-row-name], [data-vantuh-sessions] > span:nth-child(2)"))
				.map((name) => name.textContent).join() === "${wanted.join()}"`);
		await ambers("Main", "Finished 1", "Other sessions");
		// Unfolded, the session's own row says it in the group's stead.
		await p.browser.click(FINISHED);
		await p.browser.click(OTHERS);
		await ambers("Main", "Old fix", "Old chat");
	});

for (const plugins of [["team"], ["team", "projects", "theme"]])
	it(`says of a finished task only that it asks, with ${plugins.join(", ")} on`, LIMITED, async () => {
		await open(plugins);
		const unread = async (name: string) => {
			await facts(name, "none", Date.now(), Date.now());
			await marks(name, ReadAt.name, 1);
		};
		/** The signs of all that `selector` finds, by their words, once they are `wanted`. */
		const signs = async (selector: string, ...wanted: string[]) => {
			await p.browser.wait(`document.querySelector('${selector}') !== null`);
			let found: string[] = [];
			for (let tries = 0, same = 0; tries < 50 && same < 3; tries++) {
				found = await p.browser.evaluate(
					`[...document.querySelectorAll(':is(${selector}) [role="img"][aria-label]:not([data-vantuh-icon])')]
						.filter((each) => each.checkVisibility()).map((each) => each.ariaLabel)`,
				);
				same = found.join() === wanted.join() ? same + 1 : 0;
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			assert.deepEqual(found, wanted, selector);
		};
		const line = (name: string) => `[data-vantuh-role]:has(${row(name)})`;
		/** Its project: in the sidebar's list, and on the dashboard with the line at the top. */
		const above = async (list: string[], dashboard: string[], summary: string) => {
			if (!plugins.includes("projects")) return;
			await p.browser.click("[data-vantuh-project]");
			await signs(`[data-vantuh-choice="${w.project}"]`, ...list);
			await p.browser.escape();
			await p.open(`/at/w/${await w.area()}?app=${ProjectsApp}`);
			await p.browser.wait(
				`document.querySelector("h1")?.parentElement.innerText.replaceAll(/\\s+/g, " ") === "Projects ${summary}"`,
			);
			await signs(`li:has([data-vantuh-place="${w.project}"])`, ...dashboard);
			assert.equal(
				await p.browser.evaluate(`document.querySelector('[data-vantuh-card="${w.project}"]') !== null`),
				dashboard.length > 0,
			);
			await show("Old chat");
		};
		await unread("Old fix");
		// Not Main's, which would mark its answer read.
		await show("Old chat");
		await signs(FINISHED);
		await p.browser.click(FINISHED);
		await p.browser.click(arrow("Old fix"));
		await signs(helper("broken helper"));
		await signs(line("Old fix"));
		await above([], [], "Nothing going on");
		for (const attention of ["working", "failed"] as const) {
			await facts("Old fix", attention);
			await signs(line("Old fix"));
		}
		await above([], [], "Nothing going on");

		const waits = "1 waiting for you";
		await asks("Old fix");
		await signs(line("Old fix"), waits);
		await above([waits], [waits], "1 waits for you");
		await p.browser.click(FINISHED);
		await signs(FINISHED, waits);

		// Main, which has the news, is the one to go to.
		await unread("Main");
		await signs(line("Main"), "Unread");
		const [square] = await p.browser.evaluate<string[]>(
			`[...document.querySelectorAll('${line("Main")} [data-session-mark="unread"] > span')].map((each) => getComputedStyle(each).backgroundColor)`,
		);
		const green = ["rgb(166, 227, 161)", "rgb(64, 160, 43)"].includes(square!);
		assert.equal(green, plugins.includes("theme"), square);
		await above([waits, "Unread"], [waits, "Unread"], "1 waits for you 1 unread");

		// Pinned it stands elsewhere, and says as little.
		await facts("Old fix", "failed");
		await marks("Old fix", "pi.coding.pinned", true);
		await p.browser.wait(`document.querySelector('${FINISHED}') === null`);
		await signs(`:has(> ${row("Old fix")})`, waits);
	});

type Ends = Readonly<Record<"signs" | "times" | "arrows", Record<string, number>>>;

/**
 * How each row of the sidebar ends, by its name: the middle of its last sign, or the end of its time; and the middle of
 * the arrows at a row's end.
 */
const ENDS = `(() => {
	const rail = document.querySelector("[data-coding-rail]");
	const found = { signs: {}, times: {}, arrows: {} };
	const shown = (within, selector) => [...within.querySelectorAll(selector)].filter((each) => each.checkVisibility());
	const middle = (each) => (each.getBoundingClientRect().left + each.getBoundingClientRect().right) / 2;
	for (const row of shown(rail, "[data-coding-row], [data-vantuh-sessions], [data-vantuh-helper], [data-vantuh-project]")) {
		const line = row.matches("[data-coding-row]") ? row.parentElement : row;
		const name = row.querySelector("[data-coding-row-name], [class*=_name]").textContent;
		const sign = shown(line, '[data-session-mark], [title*="waiting for you"], [data-vantuh-project-counts] > [title]').at(-1);
		const time = shown(line, "[data-coding-session-time], [data-vantuh-helper] > [class*=_time]").at(-1);
		if (sign !== undefined) found.signs[name] = middle(sign);
		else if (time !== undefined) found.times[name] = time.getBoundingClientRect().right;
		if (row.matches("[data-vantuh-project], [data-vantuh-sessions=others]"))
			found.arrows[name] = middle(shown(line, "svg").at(-1));
	}
	found.arrows.menu = middle(rail.querySelector("li [data-coding-more]"));
	return found;
})()`;

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	for (const theme of [[], ["theme"]])
		it(`ends all rows in one column: ${[name, ...theme].join(", ")}`, LIMITED, async () => {
			await open(["team", "projects", ...theme], { viewport });
			const places: WorkspaceId[] = [];
			const things = await thingsStore(p.server.host, context);
			const by = { kind: "person", person: w.me.person } as const;
			const input = { folder: p.server.home };
			for (const place of ["Works", "Unread", "Asks"]) {
				const made = { kind: Project.name, name: place, workspace: w.project, input, by };
				const workspace = await things.makeWorkspace(made, context);
				places.push(workspace);
				const inside = { kind: SessionWorkspace.name, name: `${place} inside`, workspace, input: {}, by };
				sessions.set(inside.name, await things.makeWorkspace(inside, context));
			}
			await facts("Works inside", "working");
			await facts("Unread inside", "none", Date.now(), Date.now());
			await marks("Unread inside", ReadAt.name, 1);
			// Pi's own row with Pi's own mark, which the others go by.
			await facts("New chat", "working");
			await marks("New chat", "pi.coding.pinned", true);
			for (const session of ["Asks inside", "Fix it", "Old chat", "Old fix", "No team"]) await asks(session);
			await show("Main");
			if (viewport === PHONE) await p.browser.click("[data-coding-rail-open]");
			await p.browser.settled(OTHERS);

			const check = async (state: string, ...rows: string[]) => {
				await p.browser.wait(`${JSON.stringify(rows)}.every((row) => row in ${ENDS}.signs)`);
				await picture(`column-${[name, ...theme, state].join("-")}`);
				const { signs, times, arrows } = await p.browser.evaluate<Ends>(ENDS);
				const off = (ends: Record<string, number>, column: number) =>
					Object.entries(ends).filter(([, end]) => Math.abs(end - column) > 0.5);
				// On a desktop an arrow takes the column, and the sign stands before it.
				const last = Object.entries(signs).filter(([row]) => viewport === PHONE || !(row in arrows));
				const wrong = {
					signs: off(Object.fromEntries(last), signs["New chat"]!),
					times: off(times, times.Main!),
					arrows: off(arrows, arrows.menu!),
				};
				assert.deepEqual(wrong, { signs: [], times: [], arrows: [] }, `off the column of ${signs["New chat"]}`);
			};
			await check("folded", "Site", "New chat", "Fix it", "Finished 1", "Other sessions", "Asks", "Works", "Unread");
			// From the bottom up: what one opens moves none that is pressed after it.
			for (const place of places) await p.browser.click(`[data-coding-fold="${place}"]`);
			for (const each of [OTHERS, FINISHED, arrow("Old fix"), arrow("Fix it"), arrow("Main")])
				await p.browser.click(each);
			await p.browser.settled(`[data-coding-row="${sessions.get("Old chat")}"]`);
			await check("open", "busy worker", "Old fix", "Old chat", "Asks inside", "Unread inside");
		});

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`says after its name how a task ended that did not land: ${name}`, LIMITED, async () => {
		await open(["team", "projects"], { viewport });
		await over("Fix it", "closed");
		await over(LONG, "failed");
		await show("Main");
		if (viewport === PHONE) await p.browser.click("[data-coding-rail-open]");
		await rows("Team, Main, -Finished 3, Other sessions, Docs");
		await p.browser.click(FINISHED);
		await rows(`Team, Main, -Finished 3, --${LONG}, --Old fix, --Fix it, Other sessions, Docs`);
		await picture(`ended-${name}`);

		// The word is drawn by the stylesheet, and so has no element of its own to look at.
		const ends = await p.browser.evaluate(`${JSON.stringify([LONG, "Fix it", "Old fix"].map(row))}.map((row) => {
			const name = document.querySelector(row + " [data-coding-row-name]");
			const label = name.parentElement;
			const room = label.getBoundingClientRect().right - name.getBoundingClientRect().right;
			return [name.scrollWidth > name.clientWidth, room > 30, label.scrollWidth <= label.clientWidth];
		})`);
		assert.deepEqual(ends, [
			[true, true, true],
			[false, true, true],
			[false, false, true],
		]);
		const { nodes } = (await p.browser.call("Accessibility.getFullAXTree", {})) as {
			readonly nodes: readonly { readonly role?: { value: string }; readonly name?: { value: string } }[];
		};
		const links = nodes.filter(({ role }) => role?.value === "link").map((each) => each.name?.value);
		for (const wanted of [`${LONG} failed`, "Fix it closed", "Old fix"])
			assert.ok(links.includes(wanted), links.join());
	});

it("closes the drawer of a phone as a subagent opens", LIMITED, async () => {
	await open(["team"], { viewport: PHONE });
	await show("Main");
	await p.browser.click("[data-coding-rail-open]");
	await p.browser.click(arrow("Fix it"));
	await p.browser.click(helper("reviewer"));
	await p.browser.wait(`document.querySelector("[data-coding-drawer]") === null`);
	await isWide("reviewer");
	await p.browser.back();
	await isOpen("Main");
});

it("steps with the arrow keys through all rows that show", LIMITED, async () => {
	await open(["team", ...ALL]);
	await show("Main");
	await rows(`Team, Main, -${LONG}, -Fix it, -Finished 1, Other sessions, Docs`);
	const at = async (selector: string, key?: string) => {
		if (key !== undefined)
			for (const type of ["keyDown", "keyUp"]) await p.browser.call("Input.dispatchKeyEvent", { type, key });
		await p.browser.wait(`document.activeElement?.matches('${selector}') === true`);
	};
	await p.browser.evaluate(`document.querySelector('${row("Main")}').focus()`);
	await at(row("Main"), "Home");
	await p.browser.click(OTHERS);
	await p.browser.click(arrow("Fix it"));
	await p.browser.evaluate(`document.querySelector('${row("Main")}').focus()`);
	await at(row(LONG), "ArrowDown");
	await at(row("Fix it"), "ArrowDown");
	await at(helper("busy worker"), "ArrowDown");
	await at(helper("reviewer"), "ArrowDown");
	await isWide("reviewer");
	await at(helper("reviewer"));
	await at(row("New chat"), "ArrowDown");
	await at(row("Old chat"), "End");
	await at(row("Main"), "Home");
	await isOpen("Main");
	// Enter goes into the chat of the row it is on, a subagent's too.
	await p.browser.evaluate(`document.querySelector('${helper("reviewer")}').focus()`);
	await at("[data-subagents-pane] *", "Enter");
	await isWide("reviewer");
});

it("renames the session that shows in the folded group at a double click", LIMITED, async () => {
	await open(["team"]);
	await show("Old chat");
	await rows(`Team, Main, -${LONG}, -Fix it, -Finished 1, Other sessions, -Old chat, Docs`);
	await p.browser.settled(row("Old chat"));
	const { x, y, width, height } = await p.browser.box(row("Old chat"));
	const at = { x: x + width / 2, y: y + height / 2, button: "left", buttons: 1 };
	for (const clickCount of [1, 2])
		for (const type of ["mousePressed", "mouseReleased"])
			await p.browser.call("Input.dispatchMouseEvent", { type, ...at, clickCount });
	await p.browser.wait(`document.activeElement?.matches('${OTHERS} ~ * input')`);
});

it("shows someone let in to the project alone a list with every session", LIMITED, async () => {
	await open(["team"], {}, "guest");
	await show("Main");
	await p.browser.wait(`document.querySelector('${row("Old fix")}') !== null`);
	const listed = (await p.browser.evaluate<string>(ROWS())).split(", ").sort();
	assert.deepEqual(listed, ["Docs", "Fix it", "Main", "New chat", "Old chat", "Old fix", LONG, "Team"]);
});

const OWNERS = ["team", "panes-as-tabs", "rail-keys", "theme"];
const LOOKS = [
	["desktop-dark", OWNERS, { colorScheme: "dark" }],
	["desktop-light", OWNERS, { colorScheme: "light" }],
	["phone-dark", OWNERS, { colorScheme: "dark", viewport: PHONE }],
	["phone-light", OWNERS, { colorScheme: "light", viewport: PHONE }],
	["alone-light", ["team"], { colorScheme: "light" }],
	["all-dark", ["team", ...ALL], { colorScheme: "dark" }],
] as const;
for (const [name, plugins, look] of process.env.TEAM_PICTURES === undefined ? [] : LOOKS)
	it(`pictures: ${name}`, LIMITED, async () => {
		await open(plugins, look);
		await show("Main");
		const drawer = async () => {
			if ("viewport" in look) await p.browser.click("[data-coding-rail-open]");
		};
		await drawer();
		await rows(`Team, Main, -${LONG}, -Fix it, -Finished 1, Other sessions, Docs`);
		await picture(`${name}-folded`);
		for (const each of [arrow("Main"), arrow("Fix it"), FINISHED, arrow("Old fix"), OTHERS])
			await p.browser.click(each);
		await p.browser.wait(`document.querySelector('${helper("broken helper")}') !== null`);
		await picture(`${name}-open`);
		await p.browser.click(helper("reviewer"));
		await p.browser.wait(`document.querySelector('[data-subagents-pane]')?.textContent.includes("All good.")`);
		await picture(`${name}-helper`);
	});
