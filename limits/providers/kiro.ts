// Kiro's plan credits, asked of `kiro-cli` on this machine with its own sign-in.

import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";
import type { Bucket, ProviderUsage } from "../contract.ts";
import { findProgram } from "../programs.ts";
import { add, recordOf } from "./common.ts";

/** Plan credits, asked of kiro-cli the way its `/usage` does for the installed version; none without kiro-cli. */
export async function readKiro(signal: AbortSignal): Promise<ProviderUsage | undefined> {
	const raw = await runKiroUsage(signal);
	if (raw === undefined) return undefined;
	if (typeof raw === "string") return parseKiroReport(raw);
	const result = recordOf(raw);
	const data = recordOf(result?.data);
	const plan = data?.planName;
	const breakdowns = data?.usageBreakdowns;
	if (typeof plan !== "string" || !Array.isArray(breakdowns)) {
		const message = result?.message;
		throw new Error(typeof message === "string" && message !== "" ? message : "Unexpected kiro-cli usage");
	}
	const buckets: Bucket[] = [];
	for (const each of breakdowns) {
		const breakdown = recordOf(each);
		const used = breakdown?.used;
		const limit = breakdown?.limit;
		const label = breakdown?.displayName;
		if (typeof used === "number" && typeof limit === "number" && limit > 0) {
			add(buckets, typeof label === "string" ? label : "Credits", (used / limit) * 100, data?.billingCycleReset);
		}
	}
	return { id: "kiro", name: `Kiro (${plan})`, buckets };
}

/** The text report of kiro-cli before 3.0. */
function parseKiroReport(raw: string): ProviderUsage {
	const text = stripVTControlCharacters(raw);
	const header = /Estimated Usage \| resets on ([^|]+) \| (.+)/.exec(text);
	const pct = /([0-9]+(?:\.[0-9]+)?)\s*%/.exec(text)?.[1];
	if (header === null || pct === undefined) throw new Error("Unexpected kiro-cli output");
	const buckets: Bucket[] = [];
	add(buckets, "Credits", Number(pct), header[1]?.trim());
	return { id: "kiro", name: `Kiro (${header[2]?.trim() ?? ""})`, buckets };
}

/**
 * kiro-cli 3.0 made v3 the default engine, and v3 hands `/usage` to the model, so from 3.0 the answer comes from the
 * ACP method its `/usage` panel calls; before 3.0 `/usage` printed a text report. Undefined without kiro-cli.
 */
async function runKiroUsage(signal: AbortSignal): Promise<unknown> {
	const cli = await findProgram("kiro-cli");
	if (cli === undefined) return undefined;
	const version = await kiroCli(cli, ["--version"], signal);
	const major = /(\d+)\.\d+\.\d+/.exec(version)?.[1];
	if (major === undefined) throw new Error("Unexpected kiro-cli version");
	return Number(major) >= 3 ? kiroAcpUsage(cli, signal) : kiroCli(cli, ["chat", "--no-interactive", "/usage"], signal);
}

/** stdout and stderr of one kiro-cli run. */
function kiroCli(cli: string, args: string[], signal: AbortSignal): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(cli, args, { signal }, (error, stdout, stderr) => {
			if (error === null) resolve(stdout + stderr);
			else reject(new Error(`kiro-cli ${args.join(" ")} failed`));
		});
	});
}

const KIRO_REQUESTS = [
	{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: 1, clientCapabilities: {} } },
	// What kiro-cli's own `/usage` panel asks; it needs no session.
	{ jsonrpc: "2.0", id: 2, method: "_kiro/account/getUsage", params: {} },
];

/** The `result` of `_kiro/account/getUsage` from kiro-cli's v3 ACP server. */
function kiroAcpUsage(cli: string, signal: AbortSignal): Promise<unknown> {
	return new Promise((resolve, reject) => {
		// The caller's signal is the timed one; aborting it kills the process.
		const child = spawn(cli, ["acp", "--agent-engine=v3", "--auth-method=cli"], {
			signal,
			stdio: ["pipe", "pipe", "ignore"],
		});
		child.on("error", () => reject(new Error("kiro-cli acp failed")));
		// Settles nothing once the answer is in: the kill below is what ends it then.
		child.on("exit", () => reject(new Error("kiro-cli acp exited")));
		createInterface({ input: child.stdout }).on("line", (line) => {
			let message: Record<string, unknown> | undefined;
			try {
				message = recordOf(JSON.parse(line));
			} catch {
				return;
			}
			if (message?.id !== 2) return;
			child.kill();
			if ("result" in message) resolve(message.result);
			else reject(new Error("kiro-cli usage failed"));
		});
		child.stdin.write(KIRO_REQUESTS.map((each) => `${JSON.stringify(each)}\n`).join(""));
	});
}
