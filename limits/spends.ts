// A limit reset spent with Pi's login: the server has no token of it, so the owner's click waits here for one session's
// worker holding that login. Spending can't be undone: a waiting spend is given out once, never again after a failure.

import { randomUUID } from "node:crypto";
import type { WaitingSpend } from "./own.ts";

const TAKE_MS = 10_000;
/** Longer than a worker's own limits together (`worker.ts`). */
const SPEND_MS = 90_000;

/** `show` publishes the waiting spend to the workers. */
export function spendDesk(show: (waiting: WaitingSpend) => void, takeMs = TAKE_MS, spendMs = SPEND_MS) {
	let current:
		| { readonly id: string; readonly grant: string; taken: boolean; readonly ended: PromiseWithResolvers<void> }
		| undefined;
	let timer: NodeJS.Timeout | undefined;
	const settle = (error?: string) => {
		clearTimeout(timer);
		const ended = current?.ended;
		current = undefined;
		show(null);
		if (error === undefined) ended?.resolve();
		else ended?.reject(new Error(error));
	};
	return {
		/** Resolves once a worker spent a reset of `grant` with `login`; rejects with why not. */
		async spend(login: string, grant: string): Promise<void> {
			if (current !== undefined) throw new Error("Another reset is being used");
			const ended = Promise.withResolvers<void>();
			current = { id: randomUUID(), grant, taken: false, ended };
			timer = setTimeout(
				settle,
				takeMs,
				"Not used: no running session has this login. Send a message in a session and try again",
			);
			show({ id: current.id, login });
			return ended.promise;
		},
		/** The grant of waiting spend `id`, for the first caller alone. */
		take(id: string): string | null {
			if (current?.id !== id || current.taken) return null;
			current.taken = true;
			clearTimeout(timer);
			timer = setTimeout(
				settle,
				spendMs,
				"The session gave no answer: the reset may have been used. Check the limits before trying again",
			);
			show(null);
			return current.grant;
		},
		end(id: string, error?: string): void {
			if (current?.id === id && current.taken) settle(error);
		},
	};
}
