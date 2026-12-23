// Finding a program the way a terminal on this machine would: Pi's server may start with a short PATH (a launchd
// service's), so the login shell is asked once per program, then the usual folders.

import { execFile } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const found = new Map<string, Promise<string | undefined>>();

/** The full path of `name` (a bare program name), or none where the login shell and the usual folders have none. */
export function findProgram(name: string): Promise<string | undefined> {
	let path = found.get(name);
	if (path === undefined) {
		path = look(name);
		found.set(name, path);
		// A miss is asked again next time: the program may be installed meanwhile.
		void path.then((value) => {
			if (value === undefined) found.delete(name);
		});
	}
	return path;
}

async function look(name: string): Promise<string | undefined> {
	const shell = process.env.SHELL ?? "/bin/zsh";
	const fromShell = await new Promise<string | undefined>((resolve) => {
		execFile(shell, ["-l", "-c", `command -v ${name}`], { timeout: 10_000 }, (error, stdout) => {
			const line = stdout.trim().split("\n").at(-1) ?? "";
			resolve(error === null && line.startsWith("/") ? line : undefined);
		});
	});
	if (fromShell !== undefined) return fromShell;
	for (const folder of [join(homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]) {
		const path = join(folder, name);
		if (
			await access(path, constants.X_OK).then(
				() => true,
				() => false,
			)
		)
			return path;
	}
	return undefined;
}
