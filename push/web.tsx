// Push on the page, for the Pi's owners. A page hold answers the server, which asks as a run ends, that somebody is at
// this page (`Push.here`), so nothing is sent; it shows the session a pressed notification names (the service worker
// asks over `OPEN_CHANNEL`). Notifications in the person's settings turns pushes on for this device: the permission
// (asked first, in the press: Safari drops the gesture after an await), the plugin's own service worker under its
// folder, the Pi's VAPID key and the browser's subscription, kept on the server; off forgets it on both sides.

import { defineFacet, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	InboxIcon,
	InputRow,
	pageHold,
	RowList,
	RowNote,
	SwitchRow,
	useAction,
	useEvents,
	useHeld,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { OPEN_CACHE, OPEN_CHANNEL, OPEN_KEY, Push, WORKER_SCOPE, WORKER_URL } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	pageHold(self, PushHold);
	preferenceSection(self, {
		name: "notifications",
		title: messages.message("section"),
		icon: InboxIcon,
		component: NotificationsSection,
	});
	self.contribute(Translations, messages.translations);
});

const NO_READ = [] as const;

/** How long a page in front may go untouched until whoever opened it counts as gone. */
const AWAY_MS = 2 * 60_000;

/** What a person does on a page. */
const TOUCHES = ["pointerdown", "pointermove", "wheel", "touchmove", "keydown"] as const;

function PushHold() {
	const hold = useHeld(Push, {}, NO_READ);
	const push = hold.kind === "ready" ? hold.held.plain : undefined;
	const { overlap } = useAction(push);
	const links = useLinks();

	/** When somebody last touched this page; opening it is the first time. */
	const touched = useRef(performance.timeOrigin);
	useEffect(() => {
		const touch = () => {
			touched.current = Date.now();
		};
		for (const type of TOUCHES) window.addEventListener(type, touch, { capture: true, passive: true });
		return () => {
			for (const type of TOUCHES) window.removeEventListener(type, touch, { capture: true });
		};
	}, []);

	useEvents(push?.asked, () => {
		if (push === undefined || document.visibilityState !== "visible" || !document.hasFocus()) return;
		if (Date.now() - touched.current < AWAY_MS) void overlap((ctx) => push.here(ctx));
	});

	/** The press this page followed last (its `at`): the channel and the cache may both bring it. */
	const pressed = useRef<number | undefined>(undefined);
	const follow = useEffectEvent((press: Press) => {
		if (press.at === pressed.current) return;
		pressed.current = press.at;
		links.open({ kind: "workspace", workspace: press.session });
	});

	// A notification pressed: over the channel while this page runs, else left in the cache (a cold start, which iOS
	// opens at the start address; a page that loaded or woke after the worker spoke), taken once.
	useEffect(() => {
		const take = () => {
			void takePress().then((press) => {
				if (press !== undefined && Date.now() - press.at < PRESS_FRESH_MS) follow(press);
			});
		};
		const woke = () => {
			if (document.visibilityState === "visible") take();
		};
		take();
		document.addEventListener("visibilitychange", woke);
		window.addEventListener("pageshow", take);
		const channel = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(OPEN_CHANNEL);
		if (channel !== undefined)
			channel.onmessage = (event: MessageEvent<unknown>) => {
				const press = pressOf(event.data);
				if (press === undefined) return;
				void takePress();
				follow(press);
			};
		return () => {
			document.removeEventListener("visibilitychange", woke);
			window.removeEventListener("pageshow", take);
			channel?.close();
		};
	}, []);

	// A newer script replaces the worker at the next load, not only at the next Enable.
	useEffect(() => {
		if (!("serviceWorker" in navigator)) return;
		void navigator.serviceWorker
			.getRegistration(WORKER_SCOPE)
			.then((registration) => registration?.update())
			.catch(() => undefined);
	}, []);

	return null;
}

type Phase =
	| { readonly kind: "checking" }
	| { readonly kind: "blocked"; readonly why: "insecure" | "unsupported" | "denied" }
	| { readonly kind: "ready"; readonly on: boolean };

function NotificationsSection() {
	const { t } = useMessages(messages);
	const hold = useHeld(Push, {}, NO_READ);
	const push = hold.kind === "ready" ? hold.held.plain : undefined;
	const { run, overlap, pending } = useAction(push);
	const [phase, setPhase] = useState<Phase>({ kind: "checking" });
	const [contact, setContact] = useState("");
	const [failure, setFailure] = useState<string | undefined>(undefined);

	const refresh = useCallback(async () => {
		if (push === undefined) return;
		const why = blockedReason();
		if (why !== undefined) {
			setPhase({ kind: "blocked", why });
			return;
		}
		const answer = await overlap(async (ctx) =>
			push.device({ endpoint: (await subscriptionNow())?.endpoint ?? null }, ctx),
		);
		if (answer.kind === "failed") {
			setFailure(answer.error);
			return;
		}
		const { contact: saved, subscribed } = answer.value;
		setContact((typed) => (typed !== "" ? typed : (saved ?? publicOrigin() ?? "")));
		setPhase({ kind: "ready", on: subscribed });
	}, [push, overlap]);

	useEffect(() => {
		setFailure(undefined);
		void refresh();
	}, [refresh]);

	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	const why = hold.kind === "unavailable" ? "ownersOnly" : phase.kind === "blocked" ? phase.why : undefined;
	if (why !== undefined)
		return (
			<RowList>
				<RowNote>{t(why)}</RowNote>
			</RowList>
		);
	if (push === undefined || phase.kind !== "ready")
		return <ErrorLine text={failure === undefined ? undefined : t("notChecked", failure)} />;

	const turnOn = () => {
		// Asked here, before any await: Safari allows the prompt only within the press.
		const asked =
			Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission();
		setFailure(undefined);
		void run(async (ctx) => {
			if ((await asked) !== "granted") throw new Error(t("notAllowed"));
			const registration = await activeWorker(t("notActive"));
			const key = keyBytes((await push.prepare({ contact }, ctx)).publicKey);
			let existing = await registration.pushManager.getSubscription();
			// One made with an earlier key of this Pi's gets nothing that is signed with the one of now.
			if (existing !== null && String(new Uint8Array(existing.options.applicationServerKey ?? [])) !== String(key)) {
				await existing.unsubscribe();
				existing = null;
			}
			const device =
				existing ??
				(await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
			const { endpoint, keys } = device.toJSON();
			const p256dh = keys?.p256dh;
			const auth = keys?.auth;
			try {
				if (endpoint === undefined || p256dh === undefined || auth === undefined) throw new Error(t("incomplete"));
				await push.subscribe({ endpoint, p256dh, auth }, ctx);
			} catch (error) {
				if (existing === null) await device.unsubscribe().catch(() => false);
				throw error;
			}
		})
			.then((answer) => {
				if (answer.kind === "failed") setFailure(answer.error);
			})
			.catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
			.finally(() => void refresh());
	};

	const turnOff = () => {
		setFailure(undefined);
		void run(async (ctx) => {
			const device = await subscriptionNow();
			if (device === null) return;
			await push.unsubscribe({ endpoint: device.endpoint }, ctx);
			await device.unsubscribe();
		})
			.then((answer) => {
				if (answer.kind === "failed") setFailure(answer.error);
			})
			.catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
			.finally(() => void refresh());
	};

	const on = phase.on;
	return (
		<>
			<RowList>
				<SwitchRow
					checked={on}
					description={t(on ? "on" : "off")}
					disabled={pending || (!on && contact.trim() === "")}
					label={t("thisDevice")}
					onChange={(checked) => (checked ? turnOn() : turnOff())}
				/>
				{on ? null : (
					<InputRow
						description={t("contactLine")}
						label={t("contact")}
						onChange={setContact}
						placeholder="you@example.com"
						value={contact}
					/>
				)}
			</RowList>
			<ErrorLine text={failure} />
		</>
	);
}

/** Why this page can't receive pushes, as a message key; `undefined`: it can. */
function blockedReason(): "insecure" | "unsupported" | "denied" | undefined {
	if (!window.isSecureContext) return "insecure";
	if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
		return "unsupported";
	return Notification.permission === "denied" ? "denied" : undefined;
}

/** This device's subscription now, through the plugin's worker; `null`: none. */
async function subscriptionNow(): Promise<PushSubscription | null> {
	const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
	return registration === undefined ? null : await registration.pushManager.getSubscription();
}

/** The plugin's worker, registered (again: a no-op when current) and active; throws `late` past ten seconds. */
async function activeWorker(late: string): Promise<ServiceWorkerRegistration> {
	const registration = await navigator.serviceWorker.register(WORKER_URL, { scope: WORKER_SCOPE });
	if (registration.active !== null) return registration;
	const worker = registration.installing ?? registration.waiting;
	if (worker === null) throw new Error(late);
	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(late)), 10_000);
		worker.addEventListener("statechange", () => {
			if (worker.state === "activated") {
				clearTimeout(timer);
				resolve();
			} else if (worker.state === "redundant") {
				clearTimeout(timer);
				reject(new Error(late));
			}
		});
	});
	return registration;
}

/** The page's origin when it is https on a public name: a contact the push services accept. */
function publicOrigin(): string | undefined {
	const { protocol, hostname, origin } = window.location;
	if (protocol !== "https:") return undefined;
	return /(^|\.)(localhost|local|internal)$|^\d+\.\d+\.\d+\.\d+$|^\[/.test(hostname) ? undefined : origin;
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
	const binary = atob(key.replaceAll("-", "+").replaceAll("_", "/"));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** A pressed notification: its session and when the worker saw the press. */
type Press = { readonly session: WorkspaceId; readonly at: number };

/** How recent a press must be to follow it: a cold start of the phone's app is slow, an old one never. */
const PRESS_FRESH_MS = 60_000;

function pressOf(data: unknown): Press | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const session = Reflect.get(data, "session");
	const at = Reflect.get(data, "at");
	return typeof session === "string" && typeof at === "number" ? { session: session as WorkspaceId, at } : undefined;
}

/** The press the worker left in the cache, removed so no other page or wake follows it again. */
async function takePress(): Promise<Press | undefined> {
	if (typeof caches === "undefined") return undefined;
	try {
		const cache = await caches.open(OPEN_CACHE);
		const kept = await cache.match(OPEN_KEY);
		if (kept === undefined) return undefined;
		await cache.delete(OPEN_KEY);
		return pressOf(await kept.json());
	} catch {
		return undefined;
	}
}
