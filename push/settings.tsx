// Notifications in the person's settings: turns pushes on for this device, which takes the permission (asked first, in the
// press: Safari drops the gesture after an await), the plugin's own service worker under its folder, the Pi's VAPID key
// and the browser's subscription, kept on the server. Off forgets it on both sides.

import type { Context } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	InputRow,
	RowList,
	RowNote,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useState } from "react";
import { LOCAL_HOST, Push, WORKER_SCOPE, WORKER_URL } from "./contract.ts";
import { messages } from "./messages.ts";

const NO_READ = [] as const;

type Phase =
	| { readonly kind: "checking" }
	| { readonly kind: "blocked"; readonly why: "insecure" | "unsupported" | "denied" }
	| { readonly kind: "ready"; readonly on: boolean };

export function NotificationsSection() {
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

	const change = async (act: (ctx: Context) => Promise<void>) => {
		setFailure(undefined);
		const answer = await run(act);
		if (answer.kind === "failed") setFailure(answer.error);
		void refresh();
	};

	const turnOn = () => {
		// Asked here, before any await: Safari allows the prompt only within the press.
		const asked =
			Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission();
		void change(async (ctx) => {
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
		});
	};

	const turnOff = () => {
		void change(async (ctx) => {
			const device = await subscriptionNow();
			if (device === null) return;
			await push.unsubscribe({ endpoint: device.endpoint }, ctx);
			await device.unsubscribe();
		});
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
	return LOCAL_HOST.test(hostname) ? undefined : origin;
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
	const binary = atob(key.replaceAll("-", "+").replaceAll("_", "/"));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
