// Some of this repository's plugins as a repository of their own in a temporary folder, for a test server: one that
// imports another builds only beside it, and the test server can't take the whole repository (its Pi Roam is in the
// repository's own `node_modules`, which the build then counts as a plugin's files).

import { cp, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../../", import.meta.url));

/**
 * A copy of `plugins`, with the folders `beside` only as files they import from; and its removal. This plugin's folder is
 * always there: every plugin that shows something imports `../wrap.tsx`.
 */
export async function repositoryOf(
	plugins: readonly string[],
	beside: readonly string[] = [],
): Promise<{ root: string; remove(): Promise<void> }> {
	const root = await realpath(await mkdtemp(join(tmpdir(), "roam-plugins-")));
	for (const name of new Set([...plugins, ...beside, "projects"])) {
		await cp(join(REPOSITORY, name), join(root, name), {
			recursive: true,
			filter: (path) => !path.endsWith("/test"),
		});
	}
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({ name: "plugins-under-test", type: "module", chord: { plugins } }),
	);
	return { root, remove: () => rm(root, { recursive: true, force: true }) };
}
