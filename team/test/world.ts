// A project with a team on a real server: a git repository of its own, agents on faux models that follow a script, and a
// person who answers.

import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	type JsonValue,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	RequestInbox,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { type CardOfTask, type SettingsChange, type TeamId, TeamKind } from "../contract.ts";
import { TeamStore } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";

const repository = await repositoryOf(["team"], ["kanban", "memory", "projects", "panes-as-tabs"]);
const beside = await repositoryOf(["team", "memory"], ["kanban", "projects", "panes-as-tabs"]);
after(() => Promise.all([repository.remove(), beside.remove()]));

/** The team with every plugin off that it only uses where it is on. */
export const PLUGINS = [repository.root, TEST_MODEL_PROVIDER];
export const WITH_MEMORY = [beside.root, TEST_MODEL_PROVIDER];

export const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", ["-c", "commit.gpgSign=false", ...args], { cwd, encoding: "utf8" }).trim();

export function commit(cwd: string, file: string, text: string, message = `change ${file}`): string {
	writeFileSync(join(cwd, file), text);
	git(cwd, "add", "-A");
	git(cwd, "commit", "-qm", message);
	return git(cwd, "rev-parse", "HEAD");
}

type Scripts = { readonly main?: string[]; readonly coordinator?: string[]; readonly reviewer?: string[] };

type Asked = { readonly type: string; readonly input: Record<string, unknown> };

export class World {
	readonly base = realpathSync(mkdtempSync(join(tmpdir(), "team-")));
	readonly repo = join(this.base, "repo");
	server!: TestServer;
	me!: Awaited<ReturnType<typeof owner>>;
	project!: WorkspaceId;
	team!: TeamId;
	main!: SessionId;

	/** `given`: a page's own server and who is signed in there; without it, a server with `plugins`. */
	async open(
		scripts: Scripts = {},
		change: SettingsChange = {},
		given?: { readonly server: TestServer; readonly as: World["me"] },
		plugins = PLUGINS,
	): Promise<this> {
		process.env.TEAM_WORKTREES = join(this.base, "worktrees");
		execFileSync("git", ["init", "-qb", "main", this.repo]);
		git(this.repo, "config", "user.name", "Test");
		git(this.repo, "config", "user.email", "test@example.com");
		commit(this.repo, "app.js", "export const a = 1;\n", "first");
		this.server = given?.server ?? (await testServer({ plugins }, context));
		this.me = given?.as ?? (await owner(this.server, context));
		const pi = await this.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
		const [main, coordinator, reviewer] = [
			await this.model("Main", scripts.main),
			await this.model("Coordinator", scripts.coordinator),
			await this.model("Reviewer", scripts.reviewer),
		];
		const by = { kind: "person", person: this.me.person } as const;
		await this.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const input = { folder: this.repo as FolderPath, model: main };
			this.project = (
				await makeWorkspace(things, Project, { workspace: pi, name: "Site", input, by }, ctx)
			).workspace;
			this.team = (
				await makeThing(things, TeamKind, { workspace: this.project, name: "Team", input: {}, by }, ctx)
			).thing;
		});
		await this.asMe(async (ref, ctx) => {
			this.main = (await ref.open!({}, ctx)).session;
			await ref.change!({ change: { ...change, models: { coordinator, reviewer, ...change.models } } }, ctx);
		});
		return this;
	}

	/** A model that answers by `script`, in turn, its last answer again and again. */
	async model(name: string, script: string[] = ["ok"]) {
		const args = { workspace: await this.area(), by: this.me, name, script };
		const provider = await testModelProvider(this.server, args, context);
		return { provider, model: "faux-1" as ModelId, thinking: "off" as const };
	}

	async close(): Promise<void> {
		await this.server?.close(context);
		rmSync(this.base, { recursive: true, force: true });
	}

	root<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
		return this.server.host.root(fn, context);
	}

	/** The place its project lives in. */
	area(): Promise<WorkspaceId> {
		return this.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	}

	/** The team as the person holds it. */
	asMe<T>(fn: (ref: Awaited<ReturnType<World["held"]>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
		return this.server.host.root(async (ctx) => fn(await this.held(this.project, ctx), ctx), context, {
			principal: this.me,
		});
	}

	/** The team as the agents of `session` hold it. */
	as<T>(
		session: SessionId,
		fn: (ref: Awaited<ReturnType<World["held"]>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	): Promise<T> {
		return this.server.host.root(async (ctx) => fn(await this.held(session, ctx), ctx), context, {
			principal: { kind: "worker", session },
		});
	}

	held(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) {
		return ctx.get(TeamKind.contract, { workspace, thing: this.team });
	}

	tasks(): Promise<readonly TaskRow[]> {
		return this.root(
			async (ctx) => (await (await ctx.get(TeamStore, {})).tasks.ofTeam.page({ team: this.team }, 100, ctx)).items,
		);
	}

	/** The newest task once `is` holds of it. */
	async task(what: string, is: (row: TaskRow) => boolean, title?: string): Promise<TaskRow> {
		let row: TaskRow | undefined;
		for (let tries = 0; tries < 300; tries++) {
			row = (await this.tasks()).find((each) => title === undefined || each.title === title);
			if (row !== undefined && is(row)) return row;
			await sleep(100);
		}
		throw new Error(`never: ${what}; the task is ${JSON.stringify(row, null, 1)}`);
	}

	/** Main starts a task; its coordinator is at work. */
	async started(title: string, feature?: string, card?: CardOfTask): Promise<TaskRow> {
		const args = {
			title,
			prompt: `Do: ${title}`,
			call: title,
			...(feature !== undefined && { feature }),
			...(card && { card }),
		};
		await this.as(this.main, (ref, ctx) => ref.start!(args, ctx));
		return this.task("at work", ({ state }) => state === "working", title);
	}

	/** Has a task's work land: a file nobody has to review, its landing answered with yes. */
	async land({ task, title, session, worktree }: TaskRow): Promise<void> {
		commit(worktree, `${task}.md`, `${title}\n`);
		await this.submit(session);
		await this.task("asked about", ({ state }) => state === "asking", title);
		await this.answer(true);
		await this.task("landed", ({ state }) => state === "landed", title);
	}

	submit(session: SessionId, message = "feat: change it"): Promise<{ said: string }> {
		return this.as(session, (ref, ctx) => ref.submit!({ message, summary: "It works now." }, ctx));
	}

	verdict(session: SessionId, commit: string, severity?: "P0" | "P1" | "P2") {
		const findings = severity === undefined ? [] : [{ file: "app.js", line: 1, severity, why: "It breaks." }];
		return this.as(session, (ref, ctx) => ref.verdict!({ commit, findings }, ctx));
	}

	/**
	 * Waits until a question stands in its session's chat, where the session's worker puts it a moment after it was asked.
	 * Just then Pi Roam reads it again, and a press on its buttons in the Inbox is lost.
	 */
	async placed(request: string): Promise<void> {
		for (let tries = 0; tries < 300; tries++) {
			const { conversation } = await this.server.host.root(
				async (ctx) => (await ctx.get(Request, { request: request as RequestId })).read!({}, ctx),
				context,
				{ principal: this.me },
			);
			if (conversation?.entry !== undefined) return;
			await sleep(100);
		}
		throw new Error("the question never came into the chat");
	}

	/** Answers the question that waits for the person, as soon as there is one; what it asked. */
	answer(yes: boolean, note = ""): Promise<Asked> {
		return this.reply({ yes, note });
	}

	/** The same for a question of an agent's own, whose answer has another shape. */
	async reply(answer: JsonValue): Promise<Asked> {
		for (let tries = 0; tries < 300; tries++) {
			const found = await this.server.host.root(
				async (ctx) => {
					const [row] = (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 5 }, ctx)).rows;
					if (row === undefined) return undefined;
					await (await ctx.get(Request, { request: row.request })).answer!({ answer }, ctx);
					return { type: row.type, input: row.input as Record<string, unknown> };
				},
				context,
				{ principal: this.me },
			);
			if (found !== undefined) return found;
			await sleep(100);
		}
		throw new Error("nobody asked the person anything");
	}
}
