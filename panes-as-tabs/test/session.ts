// A session with one of its panes open in a browser, on this plugin alone, and the terminals of that session.

import { after } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	type JsonValue,
	type KindName,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type DESKTOP,
	type OpenedPage,
	type OpenPageOptions,
	openPage,
	owner,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { Terminals } from "../terminals.ts";

const repository = await repositoryOf(["panes-as-tabs"]);
after(() => repository.remove());

export type InSession = OpenedPage & { readonly session: SessionId };

/** Opens a new session with side entry `part` shown (none: its chat), sized as `viewport`; `folder`: of its project. */
export async function openAt(
	viewport: typeof DESKTOP,
	part?: string,
	{ folder, ...options }: Partial<OpenPageOptions> & { readonly folder?: string } = {},
): Promise<InSession> {
	const p = await openPage({ plugins: [repository.root], as: owner, viewport, ...options }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const make = (kind: KindName, name: string, workspace: WorkspaceId, input: JsonValue) =>
		things.makeWorkspace({ kind, name, workspace, input, by }, context);
	const place = folder === undefined ? things.pi : await make(Project.name, "Shop", things.pi, { folder });
	const session = await make(SessionWorkspace.name, "Fix login", place, {});
	await p.open(`/at/w/${session}${part === undefined ? "" : `/-/~side/${part}`}?app=${CodingApp}`);
	await p.browser.wait(shows(part === undefined ? "transcript" : `side:${part}`));
	const opened = { ...p, session: session as string as SessionId };
	return {
		...opened,
		// A terminal is kept by the machine, so it outlives the test's server.
		close: async (ctx) => {
			try {
				if (options.leaveOut?.includes("terminals") !== true) await closeTerminals(opened);
			} finally {
				await p.close(ctx);
			}
		},
	};
}

export const shows = (pane: string) => `document.querySelector('[data-coding-area="${pane}"]') !== null`;
export const COMPOSER_FOCUSED = `document.activeElement?.closest("[data-composer-field]") != null`;
export const LIVE = '[data-terminal-state="connected"] [data-terminal-input]';
export const TERMINAL_FOCUSED = `document.activeElement?.matches('${LIVE}') === true`;

export const OPEN_MENU = `document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", metaKey: true, bubbles: true, cancelable: true }))`;

/** Runs the command titled `title` from the command menu. */
export async function run({ browser }: OpenedPage, title: string): Promise<void> {
	await browser.evaluate(OPEN_MENU);
	await browser.click(`[data-command-row="${title}"]`);
}

async function closeTerminals({ server, as, session }: InSession): Promise<void> {
	await server.host.root(
		async (ctx) => {
			const terminals = await ctx.get(Terminals, { session });
			const { rows } = await until(terminals.terminals, () => true, ctx);
			for (const { terminal } of rows) await terminals.close({ terminal, force: true }, ctx);
		},
		context,
		{ principal: as },
	);
}

/** Opens a terminal in the session as its `opener`; its id. */
export function openTerminal({ server, as, session }: InSession, opener: "person" | "agent"): Promise<string> {
	return server.host.root(async (ctx) => {
		const one = await ctx.get(OneThing, { kind: ThisDevice.name });
		const at = { machine: one.thing.value as string as MachineId, folder: "/tmp" as FolderPath };
		const principal: PiRoamPrincipal = opener === "agent" ? { kind: "worker", session } : as;
		return server.host.root(
			async (theirs: Ctx<PiRoamPrincipal>) => {
				const terminals: Reference<typeof Terminals> = await theirs.get(Terminals, { session });
				return (await terminals.open({ at, size: { cols: 80, rows: 24 } }, theirs)).terminal;
			},
			context,
			{ principal },
		);
	}, context);
}
