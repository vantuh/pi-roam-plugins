// A project with sessions on a real server, for the memory's tests: agents on faux models that follow a script, and
// people.

import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, type TestServer, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import { type MemoryId, MemoryKind, type NoteOp } from "../contract.ts";

type MemoryRef = Awaited<ReturnType<Places["hold"]>>;

export class Places {
	readonly server: TestServer;
	readonly me: Awaited<ReturnType<typeof owner>>;

	constructor(server: TestServer, me: Places["me"]) {
		this.server = server;
		this.me = me;
	}

	static async on(server: TestServer): Promise<Places> {
		return new Places(server, await owner(server, context));
	}

	root<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
		return this.server.host.root(fn, context);
	}

	get #by() {
		return { kind: "person", person: this.me.person } as const;
	}

	pi(): Promise<WorkspaceId> {
		return this.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	}

	async project(name: string, inside?: WorkspaceId): Promise<WorkspaceId> {
		const workspace = inside ?? (await this.pi());
		const args = { workspace, name, input: { folder: this.server.home }, by: this.#by };
		return this.root(async (ctx) => (await makeWorkspace(await ctx.get(Things, {}), Project, args, ctx)).workspace);
	}

	/** A model that answers by `script`, in turn, its last answer again and again. */
	async model(name: string, script: string[]) {
		const made = { workspace: await this.pi(), by: this.me, name, script };
		const provider = await testModelProvider(this.server, made, context);
		return { provider, model: "faux-1" as ModelId, thinking: "off" as const };
	}

	async session(project: WorkspaceId, name: string, script: string[] = ["ok"]): Promise<SessionId> {
		const input = { model: await this.model(name, script) };
		const args = { workspace: project, name, input, by: this.#by };
		return this.root(async (ctx) =>
			sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace),
		);
	}

	async memory(workspace: WorkspaceId): Promise<MemoryId> {
		const args = { workspace, name: "Memory", input: {}, by: this.#by };
		return this.root(async (ctx) => (await makeThing(await ctx.get(Things, {}), MemoryKind, args, ctx)).thing);
	}

	/** The memories in a project: one, or none. */
	memories(workspace: WorkspaceId): Promise<readonly MemoryId[]> {
		return this.root(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace, kind: MemoryKind.name, from: "here" });
			const listed = await list.watch(ctx);
			await listed.stop();
			return listed.value.rows.map((row) => idOf(MemoryKind, row)!);
		});
	}

	hold(workspace: WorkspaceId, memory: MemoryId, ctx: Ctx<PiRoamPrincipal>) {
		return ctx.get(MemoryKind.contract, { workspace, thing: memory });
	}

	/** The memory as `principal` holds it in `workspace`. */
	as<T>(
		principal: PiRoamPrincipal,
		workspace: WorkspaceId,
		memory: MemoryId,
		fn: (ref: MemoryRef, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	): Promise<T> {
		return this.server.host.root(async (ctx) => fn(await this.hold(workspace, memory, ctx), ctx), context, {
			principal,
		});
	}

	/** The memory as the agents of `session` hold it. */
	asAgent<T>(
		session: SessionId,
		memory: MemoryId,
		fn: (ref: MemoryRef, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	): Promise<T> {
		return this.as({ kind: "worker", session }, session, memory, fn);
	}

	remember(session: SessionId, memory: MemoryId, ...ops: NoteOp[]): Promise<{ said: string }> {
		return this.asAgent(session, memory, (ref, ctx) => ref.remember!({ ops }, ctx));
	}

	/** Writes to a session and waits until its agent answered `answer`. */
	async say(session: SessionId, text: string, answer: RegExp): Promise<void> {
		const author = { kind: "person", person: this.me.person, name: "Me" } as const;
		const requestId = uuidv7();
		await this.root(async (ctx) => {
			const control = await ctx.get(SessionControl, { session });
			await control.send({ text, author, requestId, whenBusy: "followUp" }, ctx);
		});
		for (let tries = 0; tries < 300; tries++) {
			const { answers } = await this.root(async (ctx) =>
				(await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx),
			);
			if (answers.some(({ text }) => answer.test(text))) return;
			await new Promise((next) => setTimeout(next, 100));
		}
		throw new Error(`never said ${answer}`);
	}

	/** Everything the session's model read, in order: the messages, with the notes' data and the instructions between. */
	async read(session: SessionId): Promise<readonly EntryRecord[]> {
		return this.root(async (ctx) => {
			const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
			return (await feed.entries({ limit: 100, order: "ascending" }, ctx)).items as EntryRecord[];
		});
	}
}

export const add = (slug: string, line = `Note ${slug}`): NoteOp => ({
	op: "add",
	slug,
	kind: "fact",
	line,
	body: `All of ${slug}.`,
});
