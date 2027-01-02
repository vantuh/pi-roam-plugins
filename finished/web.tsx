// Finished runs on the page: a page hold that follows the sessions and, as a run ends (`RunEnds`), plays two falling
// notes and shows a toast at the top right when it isn't the session on screen, saying whether the run finished or
// failed, a press anywhere on it opening the session.

import { defineFacet, PI_WORKSPACE, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	CloseIcon,
	ErrorIcon,
	pageHold,
	TaskAltIcon,
	useLinks,
	useMessages,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./finished.module.css";
import { messages } from "./messages.ts";
import { type Outcome, RunEnds } from "./run-ends.ts";
import { Sessions } from "./sessions.ts";

export default defineFacet((_host, self) => {
	pageHold(self, FinishedHold);
	self.contribute(Translations, messages.translations);
});

/** How long a toast stays. */
const TOAST_MS = 8000;

/** The page's own list: one hold serves it across navigations. */
const PAGE_SCREEN = { screen: "pi.page" } as const;

type Toast = { readonly session: WorkspaceId; readonly name: string; readonly outcome: Outcome };

function FinishedHold() {
	const list = useSelection(Sessions, { workspace: PI_WORKSPACE, ...PAGE_SCREEN });
	const rows = list.kind === "ready" ? list.rows : undefined;
	const route = useRoute();
	const shown = route.kind === "target" || route.kind === "at" ? route.target : undefined;
	const onScreen = shown?.kind === "workspace" ? shown.workspace : undefined;
	const [toasts, setToasts] = useState<readonly Toast[]>([]);
	const runs = useRef<RunEnds>(undefined);

	const ended = useEffectEvent((session: WorkspaceId, name: string, outcome: Outcome) => {
		void chimeOnce(session);
		if (session === onScreen && document.visibilityState === "visible") return;
		const toast = { session, name, outcome };
		setToasts((before) => [...before.filter((each) => each.session !== session), toast]);
		// This one alone: the session's next toast stays as long.
		setTimeout(() => setToasts((before) => before.filter((each) => each !== toast)), TOAST_MS);
	});

	useEffect(() => {
		if (rows === undefined) return;
		runs.current ??= new RunEnds((session, name, outcome) => ended(session, name, outcome));
		runs.current.follow(rows);
	}, [rows]);

	useEffect(() => () => runs.current?.close(), []);

	if (toasts.length === 0) return null;
	return createPortal(
		<Toasts
			onDismiss={(session) => setToasts((before) => before.filter((each) => each.session !== session))}
			toasts={toasts}
		/>,
		document.body,
	);
}

function Toasts({
	toasts,
	onDismiss,
}: {
	readonly toasts: readonly Toast[];
	readonly onDismiss: (session: WorkspaceId) => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<div aria-live="polite" className={styles.stack} data-vantuh-finished="">
			{toasts.map((toast) => (
				<div
					className={styles.toast}
					data-vantuh-finished-failed={toast.outcome === "failed" ? "" : undefined}
					key={toast.session}
				>
					{toast.outcome === "failed" ? (
						<ErrorIcon aria-hidden className={`${styles.icon} ${styles.failed}`} />
					) : (
						<TaskAltIcon aria-hidden className={styles.icon} />
					)}
					<button
						aria-label={t("open", toast.name)}
						className={styles.open}
						onClick={() => {
							onDismiss(toast.session);
							links.open({ kind: "workspace", workspace: toast.session });
						}}
						type="button"
					>
						<span className={styles.name}>{toast.name}</span>
						<span className={styles.line}>{t(toast.outcome)}</span>
					</button>
					<button
						aria-label={t("dismiss")}
						className={styles.dismiss}
						onClick={() => onDismiss(toast.session)}
						type="button"
					>
						<CloseIcon aria-hidden />
					</button>
				</div>
			))}
		</div>
	);
}

/** One audio context for the page, made at the first chime (browsers allow sound only after a click or a key). */
let audio: AudioContext | undefined;

/** How long the window that chimes for a session keeps the others quiet: they hear of its end a moment apart. */
const ALONE_MS = 2500;

/** Chimes for `session` in one window of this browser alone, the first that has sound. */
async function chimeOnce(session: WorkspaceId): Promise<void> {
	try {
		audio ??= new AudioContext();
		const sound = audio;
		// It doesn't answer while the browser refuses this window sound: then another one may have it. A headset that sleeps
		// needs a moment too.
		await Promise.race([sound.resume(), sleep(2000)]);
		if (sound.state !== "running") return;
		// The browser has locks over https and on localhost alone.
		if (!window.isSecureContext) return chime(sound);
		await navigator.locks.request(`vantuh.finished:${session}`, { ifAvailable: true }, async (lock) => {
			if (lock === null) return;
			chime(sound);
			await sleep(ALONE_MS);
		});
	} catch {
		// No sound where the browser refuses it.
	}
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Two falling notes, quiet. */
function chime(audio: AudioContext): void {
	const start = audio.currentTime + 0.01;
	for (const [index, frequency] of [880, 660].entries()) {
		const at = start + index * 0.14;
		const tone = audio.createOscillator();
		const gain = audio.createGain();
		tone.type = "sine";
		tone.frequency.value = frequency;
		gain.gain.setValueAtTime(0.0001, at);
		gain.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
		gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
		tone.connect(gain).connect(audio.destination);
		tone.start(at);
		tone.stop(at + 0.4);
	}
}
