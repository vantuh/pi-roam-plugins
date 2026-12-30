// A made-up `kiro-cli`, found as the real one is, through the login shell: no test asks the real one.

import { existsSync } from "node:fs";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What `_kiro/account/getUsage` answers from kiro-cli 3.0, with made-up figures. */
const USAGE = {
	success: true,
	data: {
		planName: "KIRO PRO",
		usageBreakdowns: [{ displayName: "Credits", used: 120, limit: 1000 }],
		billingCycleReset: Math.floor(Date.now() / 1000) + 5 * 86_400,
	},
};

export async function fakeKiro() {
	const folder = await mkdtemp(join(tmpdir(), "vantuh-limits-"));
	const [cli, shell, runs, broken] = ["kiro-cli", "shell", "runs", "broken"].map((name) => join(folder, name)) as [
		string,
		string,
		string,
		string,
	];
	await writeFile(
		cli,
		`#!/bin/sh
[ "$1" = --version ] && echo "kiro-cli 3.1.0" && exit
echo run >> ${runs}
[ -e ${broken} ] && exit 1
read -r initialize && read -r usage
echo '${JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} })}'
echo '${JSON.stringify({ jsonrpc: "2.0", id: 2, result: USAGE })}'
`,
	);
	await writeFile(
		shell,
		`#!/bin/sh
case "$*" in *"command -v kiro-cli"*) echo ${cli} ;; *) exec /bin/sh "$@" ;; esac
`,
	);
	await Promise.all([chmod(cli, 0o755), chmod(shell, 0o755)]);
	const before = process.env.SHELL;
	process.env.SHELL = shell;
	return {
		/** How often it was asked for the usage. */
		runs: async () => (existsSync(runs) ? (await readFile(runs, "utf8")).trim().split("\n").length : 0),
		/** Whether it fails from now on. */
		fail: (fails: boolean) => (fails ? writeFile(broken, "") : rm(broken, { force: true })),
		async remove() {
			if (before === undefined) delete process.env.SHELL;
			else process.env.SHELL = before;
			await rm(folder, { recursive: true });
		},
	};
}
