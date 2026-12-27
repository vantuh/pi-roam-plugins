// Finished runs on the page: a page hold following the sessions whose agent works (`WorkingSessions`, page-wide). A
// session that leaves the list and stays out of it for three seconds finished (a parent's report arrives a moment after
// its subagents end, and a session working again within that time did not finish): two falling notes, and a toast at the
// top right when it isn't the session on screen, saying whether the run finished or failed (`FailedSessions`), a press
// anywhere on it opening the session.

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
import { FailedSessions, WorkingSessions } from "./working.ts";

export default defineFacet((_host, self) => {
	pageHold(self, FinishedHold);
	self.contribute(Translations, messages.translations);
});

/** How long a session must stay idle to count as finished. */
const SETTLE_MS = 3000;

/** How long a toast stays. */
const TOAST_MS = 8000;

/** The page's own list: one hold serves it across navigations. */
const PAGE_SCREEN = { screen: "pi.page" } as const;

type Toast = { readonly session: WorkspaceId; readonly name: string; readonly failed: boolean };

function FinishedHold() {
	const list = useSelection(WorkingSessions, { workspace: PI_WORKSPACE, ...PAGE_SCREEN });
	const rows = list.kind === "ready" ? list.rows : undefined;
	const failures = useSelection(FailedSessions, { workspace: PI_WORKSPACE, ...PAGE_SCREEN });
	const route = useRoute();
	const shown = route.kind === "target" || route.kind === "at" ? route.target : undefined;
	const onScreen = shown?.kind === "workspace" ? shown.workspace : undefined;
	const [toasts, setToasts] = useState<readonly Toast[]>([]);
	/** The working sessions last seen, with their names; none before the list's first answer. */
	const working = useRef<Map<WorkspaceId, string> | undefined>(undefined);
	/** The sessions that left the list, waiting to settle. */
	const pending = useRef(new Map<WorkspaceId, ReturnType<typeof setTimeout>>());

	const finish = useEffectEvent((session: WorkspaceId, name: string) => {
		pending.current.delete(session);
		chime();
		if (session === onScreen && document.visibilityState === "visible") return;
		const failed = failures.kind === "ready" && failures.rows.some((each) => each.row === session);
		setToasts((before) => [...before.filter((each) => each.session !== session), { session, name, failed }]);
		setTimeout(() => setToasts((before) => before.filter((each) => each.session !== session)), TOAST_MS);
	});

	useEffect(() => {
		if (rows === undefined) return;
		const now = new Map(rows.map((row) => [row.row as WorkspaceId, row.name]));
		const before = working.current;
		working.current = now;
		for (const session of now.keys()) {
			// Working again: it did not finish.
			const timer = pending.current.get(session);
			if (timer !== undefined) {
				clearTimeout(timer);
				pending.current.delete(session);
			}
		}
		// The first answer only says what works now: nothing finished yet.
		if (before === undefined) return;
		for (const [session, name] of before) {
			if (now.has(session) || pending.current.has(session)) continue;
			pending.current.set(
				session,
				setTimeout(() => finish(session, name), SETTLE_MS),
			);
		}
	}, [rows]);

	useEffect(() => {
		const timers = pending.current;
		return () => {
			for (const timer of timers.values()) clearTimeout(timer);
		};
	}, []);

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
					data-vantuh-finished-failed={toast.failed ? "" : undefined}
					key={toast.session}
				>
					{toast.failed ? (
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
						<span className={styles.line}>{t(toast.failed ? "failed" : "finished")}</span>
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

/** Two falling notes, quiet. */
function chime(): void {
	try {
		audio ??= new AudioContext();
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
	} catch {
		// No sound where the browser refuses it.
	}
}
