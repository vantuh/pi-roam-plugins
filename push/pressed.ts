// A pressed notification on the page: the session it names opens here. The service worker (`sw.ts`) says so over
// `OPEN_CHANNEL`, which a page that runs hears, and leaves the press in the cache for one that loads or wakes later.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef } from "react";
import { OPEN_CACHE, OPEN_CHANNEL, OPEN_KEY } from "./contract.ts";

/** A pressed notification: its session and when the worker saw the press. */
type Press = { readonly session: WorkspaceId; readonly at: number };

/** How recent a press must be to follow it: a cold start of the phone's app is slow, an old one never. */
const PRESS_FRESH_MS = 60_000;

/** Opens the session of each notification pressed, once. */
export function usePressed(): void {
	const links = useLinks();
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
}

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
