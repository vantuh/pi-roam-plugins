// A native macOS notification on the server's own machine, for the desktop app (its web view takes no Web Push): shown
// by `terminal-notifier` (Homebrew), skipped while Pi Roam.app is the frontmost app (its own toast says it, the
// `vantuh.finished` plugin's), with the system's sound. The tool stays until the notification is pressed, closed or an hour passes; a press
// brings Pi Roam.app forward and hands the session to `opened`, which asks the app's page to show it. Without macOS or
// the tool, nothing.

import { execFile, spawn } from "node:child_process";
import { findProgram } from "./programs.ts";

/** The desktop app's bundle id. */
const APP = "com.earendil.pi-roam";

/** How long a notification waits for a press. */
const WAIT_SECONDS = 60 * 60;

/** Shows `title` and `body` for `session`; a press calls `opened(session)`. Never throws. */
export async function notifyMac(
	title: string,
	body: string,
	session: string,
	opened: (session: string) => void,
): Promise<void> {
	if (process.platform !== "darwin") return;
	const tool = await findProgram("terminal-notifier");
	if (tool === undefined || (await frontmost()) === APP) return;
	const child = spawn(
		tool,
		[
			...["-title", title, "-message", body, "-group", `vantuh.push.${session}`, "-sound", "default"],
			// An action makes the tool wait and print what the person did.
			...["-action", "Open", "-timeout", String(WAIT_SECONDS)],
		],
		{ stdio: ["ignore", "pipe", "ignore"] },
	);
	let said = "";
	child.stdout.on("data", (chunk: Buffer) => {
		said += chunk.toString("utf8");
	});
	child.on("error", () => undefined);
	child.on("close", () => {
		const outcome = said.trim();
		// Closed, timed out, or no answer at all (the tool refused): nothing to open.
		if (outcome === "" || outcome === "@CLOSED" || outcome === "@TIMEOUT") return;
		execFile("open", ["-b", APP], () => undefined);
		opened(session);
	});
}

/** The frontmost app's bundle id; `undefined` when it can't be told. */
function frontmost(): Promise<string | undefined> {
	return new Promise((resolve) => {
		execFile("lsappinfo", ["front"], { timeout: 2000 }, (error, front) => {
			if (error !== null || front.trim() === "") return resolve(undefined);
			execFile("lsappinfo", ["info", "-only", "bundleid", front.trim()], { timeout: 2000 }, (failed, info) => {
				resolve(failed === null ? /bundleID="([^"]+)"/.exec(info)?.[1] : undefined);
			});
		});
	});
}
