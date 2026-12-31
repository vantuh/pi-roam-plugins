// A session in a git repository with every plugin that has a piece in the row, for this plugin's browser tests.

import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

export const LONG_BRANCH = "team/one-line-under-the-message-box-on-a-phone";
export const LONG_MODEL = "Some Very Long Model Name 5.6 With Extended Thinking";

/** The plugins and the repository (`git` runs in it); `open` a page on a new session there. */
export async function rowWorld() {
	const repository = await repositoryOf(["footer", "context", "branch", "limits", "speed", "theme"]);
	const folder = realpathSync(mkdtempSync(join(tmpdir(), "footer-")));
	const git = (...args: string[]) => execFileSync("git", ["-C", folder, ...args]);
	git("init", "-qb", "main");
	git("-c", "user.name=Test", "-c", "user.email=test@localhost", "commit", "-qm", "First", "--allow-empty");

	async function open(viewport: Viewport): Promise<OpenedPage> {
		const p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const provider = await testModelProvider(
			p.server,
			{ workspace: things.pi, by: { ...by, name: p.as.name } },
			context,
		);
		const project = await things.makeWorkspace(
			{ kind: Project.name, name: "Shop", workspace: things.pi, input: { folder }, by },
			context,
		);
		const model = { provider, model: ids.model("faux-thinking"), thinking: "high" } as const;
		const session = await things.makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Row", workspace: project, input: { model }, by },
			context,
		);
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		return p;
	}

	return {
		git,
		open,
		async remove(): Promise<void> {
			rmSync(folder, { recursive: true, force: true });
			await repository.remove();
		},
	};
}
