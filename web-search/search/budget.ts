// How often each source may be asked, and how long it is left alone once it refuses. Being polite is the design:
// DuckDuckGo shows its bot check to the whole IP, browsers included, for 7 to 30 minutes once too many searches come from
// it; only the number of requests matters (not the User-Agent, POST or the lite page). pi-web-access's tests from one
// home IP (MIT, Nico Bailon, `duckduckgo-rate-limit.ts`, measured in its #661): 2 s apart was blocked after 3 to 34
// searches, 5 s apart after 22 in 10 minutes; 10 s apart with at most 10 in 10 minutes ran 60 searches in 54 minutes
// from three processes with no check, and a retry soon after a block brought it back.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { cancelled, SOURCES, type SourceId } from "./results.ts";

const MINUTE = 60_000;

/** How one source is asked: the spacing, the budget and the cooldown after a refusal. */
type Policy = {
	readonly gapMs: number;
	readonly jitterMs: number;
	readonly maxStarts: number;
	readonly windowMs: number;
	readonly cooldownMs: number;
	readonly cooldownMaxMs: number;
};

const POLICIES: Readonly<Record<SourceId, Policy>> = {
	duckduckgo: {
		gapMs: 10_000,
		jitterMs: 1500,
		maxStarts: 10,
		windowMs: 10 * MINUTE,
		cooldownMs: 30 * MINUTE,
		cooldownMaxMs: 120 * MINUTE,
	},
	// No measurements: a guess.
	exa: { gapMs: 1000, jitterMs: 500, maxStarts: 20, windowMs: MINUTE, cooldownMs: MINUTE, cooldownMaxMs: 60 * MINUTE },
};

/** The longest wait for a source's turn, a retry's too: past it the source is passed over for this search. */
export const WAIT_MAX_MS = 20_000;

export type Clock = {
	readonly now: () => number;
	readonly sleep: (ms: number) => Promise<void>;
	readonly random: () => number;
};

export type Budget = {
	/** Waits for the next free slot; `false` at once (and no slot taken) when it comes after `latest`. */
	turn(latest: number, signal: AbortSignal | undefined): Promise<boolean>;
	/** Whether it refused lately, here or in another process, and gets no request now. */
	blocked(): boolean;
	/** It refused with `res`: its cooldown starts. */
	refused(res: Response): void;
	/** It answered: its next refusal starts with the shortest cooldown again. */
	accepted(): void;
	status(): { refusals: number; blockedForMs: number; nextCooldownMs: number };
};

/** A source's cooldown: until when it gets no request, and the pause its next refusal starts. */
type Cooldown = { blockedUntil: number; nextMs: number };

/** Every source's budget, shared with the other processes through the file at `statePath` (`null`: this one only). */
export function createBudgets({ now, sleep, random }: Clock, statePath: string | null): Record<SourceId, Budget> {
	const file = sharedFile(statePath);
	const cooldowns: Record<SourceId, Cooldown> = {
		duckduckgo: { blockedUntil: 0, nextMs: POLICIES.duckduckgo.cooldownMs },
		exa: { blockedUntil: 0, nextMs: POLICIES.exa.cooldownMs },
	};

	/** The cooldowns, with what other processes saw since. */
	const load = () => {
		const saved = file.read();
		for (const id of SOURCES) {
			const { blockedUntil, nextMs } = saved[id] ?? {};
			if (typeof blockedUntil !== "number" || typeof nextMs !== "number" || !(nextMs > 0)) continue;
			const { cooldownMaxMs } = POLICIES[id];
			// A cooldown past the cap comes from a clock that moved back, or a damaged file.
			if (!(blockedUntil <= now() + cooldownMaxMs)) continue;
			if (blockedUntil >= cooldowns[id].blockedUntil)
				cooldowns[id] = { blockedUntil, nextMs: Math.min(nextMs, cooldownMaxMs) };
		}
		return cooldowns;
	};

	const budgetOf = (id: SourceId): Budget => {
		const { gapMs, jitterMs, maxStarts, windowMs, cooldownMs, cooldownMaxMs } = POLICIES[id];
		let refusals = 0;
		// When this process's requests started, and when those that wait will: a slot is taken at once, so the next search
		// sees it.
		let own: number[] = [];
		/** The starts of every process that count at `t`, in order. */
		const startsAt = (t: number): number[] => {
			const counts = (start: unknown) =>
				typeof start === "number" && start > t - windowMs && start <= t + WAIT_MAX_MS;
			own = own.filter(counts);
			const shared = file.read()[id]?.starts;
			return [...new Set([...own, ...(Array.isArray(shared) ? shared.filter(counts) : [])])].sort((a, b) => a - b);
		};
		const setCooldown = (cooldown: Cooldown) => {
			cooldowns[id] = cooldown;
			file.write(id, cooldown);
		};
		return {
			async turn(latest, signal) {
				if (signal?.aborted) throw cancelled();
				const t = now();
				const starts = startsAt(t);
				const last = starts.at(-1);
				const spaced = last === undefined ? t : last + gapMs + Math.floor(random() * jitterMs);
				const full = starts.length < maxStarts ? t : starts[starts.length - maxStarts]! + windowMs;
				const slot = Math.max(t, spaced, full);
				if (slot > latest) return false;
				own.push(slot);
				file.write(id, { starts: [...starts, slot] });
				if (slot > t) await sleep(slot - t);
				if (signal?.aborted) {
					own = own.filter((start) => start !== slot);
					file.write(id, { starts: startsAt(now()).filter((start) => start !== slot) });
					throw cancelled();
				}
				return true;
			},
			blocked: () => load()[id].blockedUntil > now(),
			refused(res) {
				refusals += 1;
				const { blockedUntil, nextMs } = load()[id];
				// Searches already under way see the same block: it counts once.
				if (blockedUntil > now()) return;
				const pause = Math.max(nextMs, Math.min(retryAfterMs(res, now()) ?? 0, cooldownMaxMs));
				setCooldown({ blockedUntil: now() + pause, nextMs: Math.min(pause * 2, cooldownMaxMs) });
			},
			accepted() {
				const { blockedUntil, nextMs } = load()[id];
				if (nextMs !== cooldownMs && blockedUntil <= now()) setCooldown({ blockedUntil: 0, nextMs: cooldownMs });
			},
			status() {
				const { blockedUntil, nextMs } = load()[id];
				return { refusals, blockedForMs: Math.max(0, blockedUntil - now()), nextCooldownMs: nextMs };
			},
		};
	};
	return { duckduckgo: budgetOf("duckduckgo"), exa: budgetOf("exa") };
}

/** A `Retry-After` in milliseconds: seconds or an HTTP date; `undefined` when absent or unreadable. */
export function retryAfterMs(res: Response, now: number): number | undefined {
	const value = res.headers.get("retry-after")?.trim();
	if (value === undefined || value === "") return undefined;
	const seconds = Number(value);
	if (Number.isFinite(seconds)) return seconds >= 0 ? seconds * 1000 : undefined;
	const at = Date.parse(value);
	return Number.isFinite(at) ? Math.max(0, at - now) : undefined;
}

/** What the shared file holds of each source. */
type Shared = { readonly [id in SourceId]?: Partial<Cooldown> & { readonly starts?: readonly number[] } };

/**
 * The file every worker process of this user shares, as the sources count by address. Best effort: unreadable or
 * unwritable, each process keeps its own starts and cooldowns, and a search never fails for it. Two processes that write
 * in the same moment can lose one's entry.
 */
function sharedFile(path: string | null) {
	const read = (): Shared => {
		if (path === null) return {};
		try {
			const saved: unknown = JSON.parse(readFileSync(path, "utf8"));
			return typeof saved === "object" && saved !== null ? saved : {};
		} catch {
			return {};
		}
	};
	const write = (id: SourceId, change: Shared[SourceId]) => {
		if (path === null) return;
		try {
			const saved = read();
			mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
			const tmp = `${path}.${process.pid}.tmp`;
			writeFileSync(tmp, JSON.stringify({ ...saved, [id]: { ...saved[id], ...change } }), { mode: 0o600 });
			renameSync(tmp, path);
		} catch {
			// Best effort, as above.
		}
	};
	return { read, write };
}
