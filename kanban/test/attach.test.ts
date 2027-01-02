// The agents' `attach` on a real session with a machine: what of its files gets onto a task and what doesn't, as the
// server keeps it. And a board from before the tables changed, opened by today's code.

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type FolderPath,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { onStore } from "../../projects/test/store.ts";
import { type Attachment, type BoardId, BoardKind } from "../contract.ts";
import { typeOf } from "../picture.ts";
import { kanbanPlugin } from "../plugin.ts";
import { KanbanStore, serveStore } from "../store.ts";
import { AttachmentsV1, TasksV1 } from "../tables.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Makes files in the agent's folder: a wide picture, others that are none, a folder, a link, one too large. */
const FILES = `
	const { deflateSync, crc32 } = require("node:zlib"), fs = require("node:fs");
	const part = (type, data) => {
		const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4);
		size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body));
		return Buffer.concat([size, body, sum]);
	};
	const png = (width, height) => {
		const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2], 8);
		const pixels = require("node:crypto").createHash("shake256", { outputLength: (3 * width + 1) * height }).digest();
		for (let row = 0; row < height; row++) pixels[row * (3 * width + 1)] = 0;
		return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", head), part("IDAT", deflateSync(pixels)), part("IEND", Buffer.alloc(0))]);
	};
	fs.writeFileSync("after.png", png(2400, 600));
	fs.writeFileSync("page.png", "<script>1</script>");
	fs.writeFileSync("drawing.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>");
	fs.writeFileSync("report.md", "# It works");
	fs.mkdirSync("folder"); fs.symlinkSync("report.md", "link.md");
	fs.writeFileSync("large.bin", ""); fs.truncateSync("large.bin", 25 * 1024 * 1024 + 1);
`;

const TRIES: readonly { readonly path: string; readonly name?: string }[] = [
	{ path: "after.png" },
	{ path: "page.png" },
	{ path: "drawing.svg" },
	{ path: "report.md", name: "What I tried.md" },
	{ path: "none.png" },
	{ path: "folder" },
	{ path: "link.md" },
	{ path: "large.bin" },
	{ path: "report.md", name: "../report.md" },
];

/** What an agent does with \`files\`: tries to attach each to its board's one task, and answers what came of it. */
const attaching = (files: typeof TRIES) =>
	callAnswer("codemode", {
		code: `const [{ thing: board }] = await tools.pi__things__workspace__things({ kind: "vantuh__kanban__board" });
			const [{ task }] = (await tools.vantuh__kanban__board__list({ board })).tasks;
			const said = [];
			for (const file of ${JSON.stringify(files)})
				said.push(await tools.vantuh__kanban__board__attach({ board, task, ...file }).then(JSON.stringify, (error) => "refused: " + error.message));
			await tools.write({ path: "said.json", content: JSON.stringify(said) });`,
	});

let t: TestServer | undefined;
afterEach(async () => {
	await t?.close(context);
	t = undefined;
});

/** A session of a project with a board of one task; its agent follows `script`, once `prepare` is done. */
async function answered(script: string[], prepare = async (_session: SessionId) => {}) {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const server = t;
	const me = await owner(server, context);
	const by = { kind: "person", person: me.person } as const;
	const root = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	const pi = await root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(server, { workspace: pi, by: me, script: ["Hello.", ...script] }, context);
	const model = { provider, model: "faux-1" as ModelId, thinking: "off" } as const;
	const input = { folder: server.home as FolderPath, model };
	const { workspace: project } = await root(async (ctx) =>
		makeWorkspace(await ctx.get(Things, {}), Project, { workspace: pi, name: "Site", input, by }, ctx),
	);
	const { thing: board } = await root(async (ctx) =>
		makeThing(await ctx.get(Things, {}), BoardKind, { workspace: project, name: "Board", input: {}, by }, ctx),
	);
	const session = await server.host.root(
		async (ctx) => {
			const ref = await ctx.get(BoardKind.contract, { workspace: project, thing: board });
			const { task } = await ref.add!({ title: "Fix login" }, ctx);
			return (await ref.takeIntoWork!({ task }, ctx)).session;
		},
		context,
		{ principal: me },
	);
	const answers = (count: number) =>
		root(async (ctx) => {
			const control = await ctx.get(SessionControl, { session });
			for (let tries = 0; tries < 300; tries++) {
				if ((await control.answer({ entries: 10 }, ctx)).answers.length >= count) return;
				await sleep(100);
			}
			throw new Error("the session's agent never answered");
		});
	await answers(1);
	await prepare(session);
	await root(async (ctx) => {
		const author = { ...by, name: me.name };
		await (await ctx.get(SessionControl, { session })).send({ text: "Go on.", author, requestId: "go" }, ctx);
	});
	await answers(2);
	const said = JSON.parse(await readFile(join(server.home, "said.json"), "utf8")) as string[];
	const files = await root(
		async (ctx) => (await (await ctx.get(KanbanStore, {})).attachments.ofBoard.page({ board }, 100, ctx)).items,
	);
	return { said, files };
}

describe("an agent's file", () => {
	it("is on the task whole, as what it is, or not at all", async () => {
		const { said, files } = await answered([
			callAnswer("bash", { command: `node -e '${FILES.replaceAll("'", "'\\''")}'` }),
			attaching(TRIES),
			"Done.",
		]);
		const kept = files.map(({ name, type, byAgent }: Attachment) => [name, type, byAgent]);
		assert.deepEqual(kept, [
			["after.png", "image/png", true],
			["page.png", "", true],
			["drawing.svg", "image/svg+xml", true],
			["What I tried.md", "", true],
		]);
		for (const { received, size } of files) assert.equal(received, size);
		const answers = said.slice(0, 4).map((each) => JSON.parse(each));
		assert.deepEqual(
			answers.map(({ attachment, name, size }) => [attachment, name, size]),
			files.map(({ attachment, name, size }) => [attachment, name, size]),
		);
		assert.ok(answers[0].size < 3 * 2400 * 600 * 0.9, `made smaller: ${answers[0].size}`);
		assert.match(said[4]!, /refused: .*none\.png can't be attached/);
		assert.match(said[5]!, /refused: .*directory/);
		assert.match(said[6]!, /refused: .*link/);
		assert.match(said[7]!, /refused: .*at most 26214400/);
		assert.match(said[8]!, /refused: /);
	});

	it("is refused from an agent that may only read the board", async () => {
		const { said, files } = await answered(
			[callAnswer("bash", { command: "echo hi > a.txt" }), attaching([{ path: "a.txt" }]), "Done."],
			async (session) => {
				const workspace = session as unknown as WorkspaceId;
				const party = { kind: "agent", session } as const;
				const by = { kind: "system", as: "owner" } as const;
				const things = await thingsStore(t!.host, context);
				await things.setRole({ workspace, party, role: "viewer", source: { kind: "manual" }, by }, context);
			},
		);
		assert.match(said[0]!, /^refused: /);
		assert.deepEqual(files, []);
	});
});

it("tells a picture by its bytes, whatever it is said to be", () => {
	const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
	assert.equal(typeOf(bytes("\x89PNG\r\n\x1a\n…"), "text/plain"), "image/png");
	assert.equal(typeOf(bytes("RIFF\0\0\0\0WEBPVP8 "), ""), "image/webp");
	assert.equal(typeOf(bytes("<html>"), "image/jpeg"), "");
	assert.equal(typeOf(bytes("<svg/>"), "image/svg+xml"), "image/svg+xml");
	assert.equal(typeOf(bytes("a"), "text/plain"), "text/plain");
});

describe("a board from before its tables changed", () => {
	const OldStore = kanbanPlugin.local("store", {
		version: 1,
		params: {},
		members: { put: method(obj({}), nul()) },
	});
	let folder: string | undefined;
	after(async () => folder && (await rm(folder, { recursive: true, force: true })));

	it("keeps its tasks, and its files as people's", async () => {
		folder = await mkdtemp(join(tmpdir(), "kanban-"));
		const path = join(folder, "store.db");
		const board = "0190a0a0-0000-7000-8000-000000000000" as BoardId;
		const row = { board, attachment: "a", task: "t", name: "old.png", type: "image/png", size: 3, received: 3 };
		const task = {
			task: "t",
			title: "Fix login",
			column: "doing",
			description: "500 on submit",
			version: 2,
			madeAt: 1,
			movedAt: 2,
			session: "s",
		};
		const old = defineFacet((host) => {
			host.serve(OldStore, (_params, self) => {
				const rows = self.table(AttachmentsV1);
				const tasks = self.table(TasksV1);
				return {
					put: (_args, ctx) =>
						self.tx(async (tx) => {
							tx.put(rows, row);
							tx.put(tasks, { board, ...task });
							return null;
						}, ctx),
				};
			});
		});
		await onStore(path, old, async (host) => (await host.get(OldStore, {}, context)).put({}, context));
		const now = defineFacet((host) => {
			const runtime = { dataDir: folder } as unknown as ServerRuntime;
			host.serve(ServerRuntime, { compose: () => runtime });
			serveStore(host);
		});
		await onStore(path, now, async (host) => {
			const store = await host.get(KanbanStore, {}, context);
			assert.deepEqual(await store.one({ board, task: "t" }, context), task);
			assert.equal(await store.made({ board, task: "t" }, context), "");
			const page = await store.attachments.ofBoard.page({ board }, 10, context);
			const { board: _, ...file } = row;
			assert.deepEqual(page.items, [{ ...file, byAgent: false }]);
		});
	});
});
