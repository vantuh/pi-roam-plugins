// pi's own sign-ins (`~/.pi/agent/auth.json`, or `$PI_CODING_AGENT_DIR/auth.json`) as pi-ai's `CredentialStore`, so
// pi-ai refreshes an expired OAuth token as pi does and the rotated token is written back for pi too. Every write
// happens under the lock pi takes on the file (proper-lockfile's: a `auth.json.lock` folder, stale after 30 s), and
// replaces the file whole, keeping every other provider's entry, private to the user.

import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type {
	AuthOperationOptions,
	Credential,
	CredentialInfo,
	CredentialStore,
} from "@earendil-works/pi-roam/v1/server";

/** How old a lock may get before it counts as left behind (pi's own `stale`). */
const STALE_MS = 30_000;

export function piAuthPath(): string {
	const dir = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
	return join(dir, "auth.json");
}

/** A failed OAuth refresh as the page may show it: pi-ai's own text carries the provider's answer and a stack. */
export function signInProblem(error: unknown): Error {
	return new Error(
		String(error).includes("invalid_grant")
			? "pi's sign-in on this machine has expired. Run `pi` and sign in again with /login"
			: "pi's sign-in on this machine could not be refreshed",
	);
}

type AuthFile = Record<string, Credential>;

async function readAll(path: string): Promise<AuthFile> {
	try {
		const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as AuthFile) : {};
	} catch {
		return {};
	}
}

/** Runs `fn` holding pi's lock on `path`: waits for another holder up to 30 s, takes over a stale lock. */
async function withLock<T>(path: string, fn: () => Promise<T>, signal: AbortSignal | undefined): Promise<T> {
	const lock = `${path}.lock`;
	const deadline = Date.now() + STALE_MS;
	for (let retry = 0; ; retry++) {
		signal?.throwIfAborted();
		try {
			await mkdir(lock);
			break;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
			const age = await stat(lock).then(
				(info) => Date.now() - info.mtimeMs,
				() => 0,
			);
			if (age > STALE_MS) {
				await rm(lock, { recursive: true, force: true });
				continue;
			}
			if (Date.now() > deadline) throw new Error("pi's sign-ins are locked by another program");
			await new Promise((resolve) => setTimeout(resolve, Math.min(20 * 2 ** retry, 1000)));
		}
	}
	try {
		return await fn();
	} finally {
		await rm(lock, { recursive: true, force: true });
	}
}

export class PiAuthFile implements CredentialStore {
	readonly #path: string;
	/** One write at a time in this process; the lock keeps other processes out. */
	#chain: Promise<unknown> = Promise.resolve();

	constructor(path: string = piAuthPath()) {
		this.#path = path;
	}

	async read(providerId: string, _options?: AuthOperationOptions): Promise<Credential | undefined> {
		return (await readAll(this.#path))[providerId];
	}

	async list(_options?: AuthOperationOptions): Promise<readonly CredentialInfo[]> {
		return Object.entries(await readAll(this.#path)).map(([providerId, credential]) => ({
			providerId,
			type: credential.type,
		}));
	}

	modify(
		providerId: string,
		fn: (current: Credential | undefined) => Promise<Credential | undefined>,
		options?: AuthOperationOptions,
	): Promise<Credential | undefined> {
		const run = this.#chain.then(() =>
			withLock(
				this.#path,
				async () => {
					const all = await readAll(this.#path);
					const next = await fn(all[providerId]);
					if (next === undefined) return all[providerId];
					await this.#write({ ...all, [providerId]: next });
					return next;
				},
				options?.signal,
			),
		);
		this.#chain = run.catch(() => undefined);
		return run;
	}

	delete(providerId: string, options?: AuthOperationOptions): Promise<void> {
		const run = this.#chain.then(() =>
			withLock(
				this.#path,
				async () => {
					const all = await readAll(this.#path);
					delete all[providerId];
					await this.#write(all);
				},
				options?.signal,
			),
		);
		this.#chain = run.catch(() => undefined);
		return run;
	}

	async #write(all: AuthFile): Promise<void> {
		const temporary = `${this.#path}.${process.pid}.${Date.now()}.tmp`;
		await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`, { mode: 0o600 });
		await rename(temporary, this.#path);
	}
}
