// The service worker's script, served at `WORKER_URL` (`server.ts`), adapted from pi-durable-agent's push extension
// (`assets/sw.js`). It only shows pushes and opens them: Pi Roam's own worker (`/sw.js`, scope `/`) keeps the app, so
// this one is registered under the plugin's folder and never controls a page. A pressed notification focuses an open
// window and asks it to show the session over `OPEN_CHANNEL` (a worker that doesn't control a page can't navigate it),
// or opens the session's address in a new one.

import { OPEN_CHANNEL } from "./contract.ts";

export const WORKER_SOURCE = `"use strict";
(() => {
	const ICON = "/icons/icon-192.png";
	const TITLE_MAX = 80;
	const BODY_MAX = 200;
	const SESSION = /^[A-Za-z0-9_-]{1,64}$/;

	function text(value, fallback, max) {
		return typeof value === "string" && value !== "" ? value.slice(0, max) : fallback;
	}

	function sessionOf(value) {
		return typeof value === "string" && SESSION.test(value) ? value : null;
	}

	self.addEventListener("install", () => self.skipWaiting());
	self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

	self.addEventListener("push", (event) => {
		let data = null;
		try {
			data = event.data ? event.data.json() : null;
		} catch {
			data = null;
		}
		const payload = data !== null && typeof data === "object" ? data : {};
		const session = sessionOf(payload.session);
		// A push must always show something (Safari revokes a subscription whose pushes show nothing).
		event.waitUntil(
			self.registration.showNotification(text(payload.title, "Pi", TITLE_MAX), {
				body: text(payload.body, "Open Pi to see.", BODY_MAX),
				icon: ICON,
				tag: session === null ? "pi" : "session-" + session,
				data: { session },
			}),
		);
	});

	self.addEventListener("notificationclick", (event) => {
		event.notification.close();
		const data = event.notification.data;
		const session = sessionOf(data !== null && typeof data === "object" ? data.session : null);
		const url = session === null ? "/" : "/at/w/" + session;
		event.waitUntil(
			(async () => {
				const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
				const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
				if (open !== undefined) {
					try {
						await open.focus();
						if (session !== null) {
							const channel = new BroadcastChannel(${JSON.stringify(OPEN_CHANNEL)});
							channel.postMessage({ session });
							channel.close();
						}
						return;
					} catch {
						// A window that can't take the focus: a new one instead.
					}
				}
				await self.clients.openWindow(url);
			})(),
		);
	});
})();
`;
