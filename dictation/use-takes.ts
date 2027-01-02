// What was said for a field, on its way to the words in it: resampled to 16 kHz mono PCM, sent in parts and transcribed on
// the server, then in at the caret, the oldest take first. If the connection breaks it waits and goes on by itself with the
// next one; if it fails otherwise, it waits for a press to try again or to throw it away.

import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type Action, type Held, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Dictation, Language } from "./contract.ts";
import { messages } from "./messages.ts";
import { partsOf, toPcm } from "./record.ts";
import { dropTake, spendTake, TAKES_CAME, type Take, takesOf } from "./takes.ts";

/** A take whose words aren't in yet; `stored`: a reload finds it again. */
export type Kept = Take & { readonly stored: boolean };

export function useTakes(now: {
	readonly place: string;
	readonly dictation: Held<typeof Dictation>["plain"] | undefined;
	readonly connected: boolean;
	readonly overlap: Action["overlap"];
	readonly language: Language;
	readonly model: string | null;
	/** Puts words into the field, at its caret. */
	readonly insert: (text: string) => void;
	/** Says something beside the mic. */
	readonly say: (notice: string) => void;
	/** Called once the words stand in the field, if nothing held them up since the recording ended. */
	readonly wordsCame: () => void;
}) {
	const { place, dictation, connected, overlap, say } = now;
	const { t } = useMessages(messages);
	/** What was said and isn't in the field, the oldest first; the first one is on its way. */
	const [takes, setTakes] = useState<readonly Kept[]>([]);
	/** Why the first one isn't on its way: it waits for a press. */
	const [failure, setFailure] = useState<string | undefined>(undefined);
	/** The take whose words come without a break since the press that ended it. */
	const prompt = useRef<string | undefined>(undefined);
	// The field of the moment: a take that ends after a re-render writes to the field as it is now.
	const live = useRef(now);
	live.current = now;
	const take = takes[0];
	const ready = dictation !== undefined;

	useEffect(() => {
		let current = true;
		const load = () =>
			void takesOf(place).then(
				(found) => {
					if (!current) return;
					setTakes((now) => [
						...found
							.filter(({ id }) => !now.some((each) => each.id === id))
							.map((each) => ({ ...each, stored: true })),
						...now,
					]);
				},
				// A browser that refuses its storage kept nothing in it.
				() => {},
			);
		load();
		window.addEventListener(TAKES_CAME, load);
		return () => {
			current = false;
			window.removeEventListener(TAKES_CAME, load);
		};
	}, [place]);

	// What broke with the connection is tried again with the next one.
	useEffect(() => {
		if (connected) return;
		prompt.current = undefined;
		setFailure(undefined);
	}, [connected]);

	/** Takes `kept` to its words and those into the field. Throws why it failed; the take is still there then. */
	const finish = async (kept: Kept, signal: AbortSignal, ctx: Context) => {
		const { dictation, language, model } = live.current;
		if (dictation === undefined) return;
		const { id } = kept;
		const pcm = await toPcm(new Blob([kept.sound], { type: kept.type }));
		let text = "";
		if (pcm !== undefined) {
			const parts = partsOf(pcm);
			const missing = await dictation.missing({ id, parts: parts.length }, ctx);
			for (const seq of missing.parts) await dictation.audio({ id, seq, pcm: parts[seq] ?? "" }, ctx);
			text = (await dictation.transcribe({ id, parts: parts.length, language, model }, ctx)).text;
		}
		let written = false;
		const put = () => {
			if (signal.aborted) return false;
			// Rendered at once: the button `wordsCame` may press is disabled until the field has words.
			if (text !== "") {
				flushSync(() => live.current.insert(text));
				written = true;
			}
			return true;
		};
		if (kept.stored) await spendTake(id, put);
		else put();
		// The connection broke, or the chat was left, just before the words went in: the take is still to be used.
		if (signal.aborted) return;
		setTakes((now) => now.filter((each) => each.id !== id));
		if (pcm === undefined) say(t("tooShort"));
		// Late words wait in the field, and the keyboard stays where the person is by now.
		if (written && prompt.current === id) live.current.wordsCame();
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: `finish` reads what is live; a render alone starts nothing.
	useEffect(() => {
		if (take === undefined || !ready || !connected || failure !== undefined) return;
		const over = new AbortController();
		void live.current
			.overlap((ctx) => finish(take, over.signal, withAbortSignal(over.signal, ctx)))
			.then((answer) => {
				if (over.signal.aborted || answer.kind !== "failed") return;
				prompt.current = undefined;
				setFailure(answer.error);
			});
		return () => over.abort();
	}, [take, ready, connected, failure]);

	const add = (take: Kept) => {
		if (live.current.connected) prompt.current = take.id;
		setTakes((now) => [...now, take]);
	};

	const tryAgain = () => {
		setFailure(undefined);
		// The page asks for its connection at once when the browser says that it is back, else every few seconds.
		if (!connected) window.dispatchEvent(new Event("online"));
	};

	const throwAway = async ({ id, stored }: Kept) => {
		if (stored) {
			const dropped = await overlap(() => dropTake(id));
			if (dropped.kind === "failed") return say(dropped.error);
		}
		setTakes((now) => now.filter((each) => each.id !== id));
		setFailure(undefined);
		// Without a connection the server drops its parts by itself.
		if (connected && dictation !== undefined) void overlap((ctx) => dictation.forget({ id }, ctx));
	};

	return { take, failure, add, tryAgain, throwAway };
}
