// The microphone, from the press that asks for it until what was said is saved for its field (`takes.ts`). What the
// browser gives late is recorded only if the mic still waits for it. A rising tone says that it records, a falling one
// that it ended: by a second press, after fifteen minutes, as another tab hides the chat on a phone, or as the mic leaves
// the page.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { type RefObject, useEffect, useRef, useState } from "react";
import { MAX_SECONDS } from "./contract.ts";
import { messages } from "./messages.ts";
import { beep, keepScreenOn, MIN_SECONDS, microphone, recorderType, supportsRecording } from "./record.ts";
import { saveTake, saying, TAKES_CAME } from "./takes.ts";
import type { Kept } from "./use-takes.ts";

export function useMicrophone({
	place,
	root,
	say,
	said,
}: {
	readonly place: string;
	/** The mic's own element: gone once the mic left the page. */
	readonly root: RefObject<HTMLElement | null>;
	/** Says something beside the mic; `undefined` takes it away. */
	readonly say: (notice: string | undefined) => void;
	readonly said: (take: Kept) => void;
}) {
	const { t } = useMessages(messages);
	const [capture, setCapture] = useState<"idle" | "waiting" | "recording" | "saving">("idle");
	/** The press that may still have the microphone once the browser gives it; none: nobody waits for it any more. */
	const asked = useRef<object | null>(null);
	/** Whether another tab hid the mic since the last press to record, or no press ended it: not sent by itself then. */
	const unseen = useRef(false);
	const recorder = useRef<MediaRecorder | null>(null);
	const stream = useRef<MediaStream | null>(null);
	/** Takes back what lasts as long as the recording: the screen kept on, the wait for the longest one. */
	const letGo = useRef<(() => void) | undefined>(undefined);
	const shown = usePaneShown();

	/** Ends what runs: a recording goes on to its words, a wait for the microphone is called off. */
	const stop = () => {
		asked.current = null;
		const current = recorder.current;
		recorder.current = null;
		if (current === null) setCapture((now) => (now === "waiting" ? "idle" : now));
		else {
			beep(false);
			current.stop();
		}
	};

	// Leaving ends the recording as a press does: what was said waits for the mic to be back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: on unmount only.
	useEffect(() => stop, []);

	// A phone keeps the chat behind another tab, and its button with it: nobody could stop it there.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as the pane hides only.
	useEffect(() => {
		if (shown) return;
		unseen.current = true;
		stop();
	}, [shown]);

	const endCapture = () => {
		for (const track of stream.current?.getTracks() ?? []) track.stop();
		stream.current = null;
		letGo.current?.();
		letGo.current = undefined;
	};

	/** Records once the browser gives the microphone; answers whether it does. */
	const start = async (): Promise<boolean> => {
		if (!supportsRecording()) {
			say(t("unsupported"));
			return false;
		}
		const press = {};
		asked.current = press;
		unseen.current = false;
		setCapture("waiting");
		say(undefined);
		try {
			const media = await microphone();
			// Called off, or the chat left, before the browser gave it: no button would stop it.
			if (asked.current !== press) {
				for (const track of media.getTracks()) track.stop();
				return false;
			}
			stream.current = media;
			const chunks: Blob[] = [];
			let began = 0;
			let over = () => {};
			const type = recorderType();
			const next = new MediaRecorder(media, type === undefined ? undefined : { mimeType: type });
			next.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};
			next.onstop = async () => {
				if (recorder.current !== null) unseen.current = true;
				const long = Date.now() - began;
				recorder.current = null;
				endCapture();
				setCapture("saving");
				try {
					const sound = await new Blob(chunks).arrayBuffer();
					// A tap is nothing to keep: browsers can't even open what they made of it.
					if (long < MIN_SECONDS * 1000) return say(t("tooShort"));
					if (sound.byteLength === 0) return say(t("nothing"));
					const take = { id: crypto.randomUUID(), place, sound, type: next.mimeType };
					const stored = await saveTake(take).then(
						() => true,
						() => false,
					);
					said({ ...take, stored });
					// An Apply put another mic here before this was saved.
					if (root.current === null) window.dispatchEvent(new Event(TAKES_CAME));
				} finally {
					over();
					setCapture("idle");
				}
			};
			next.start();
			over = saying(place);
			began = Date.now();
			recorder.current = next;
		} catch (error) {
			if (asked.current !== press) return false;
			endCapture();
			setCapture("idle");
			say(t("noMic", error instanceof Error ? error.message : String(error)));
			return false;
		}
		const letScreenOff = keepScreenOn();
		const longest = setTimeout(() => {
			unseen.current = true;
			stop();
			say(t("tooLong", MAX_SECONDS / 60));
		}, MAX_SECONDS * 1000);
		letGo.current = () => {
			clearTimeout(longest);
			letScreenOff();
		};
		beep(true);
		setCapture("recording");
		return true;
	};

	return { capture, unseen, start, stop };
}
