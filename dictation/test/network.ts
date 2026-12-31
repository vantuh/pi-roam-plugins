// A stand-in for the page's connection, to run in it before its own scripts: `net.down()` ends what is open and lets
// nothing new through until `net.up()`; `net.cut(n)` does so as the `n`th part from now is sent, which never arrives.
// `net.parts` counts the parts sent (far longer than anything else a page sends here), `net.again` those of them that were
// sent before.

export const NETWORK = `{
	const Native = WebSocket;
	const open = new Set();
	let isDown = false;
	let cutAt = 0;
	const seen = new Set();
	window.net = {
		parts: 0,
		again: 0,
		down() { isDown = true; for (const each of [...open]) each.close(); },
		up() { isDown = false; window.dispatchEvent(new Event("online")); },
		cut(n) { cutAt = this.parts + n; },
	};
	window.WebSocket = class extends Native {
		constructor(...given) {
			super(...given);
			open.add(this);
			this.addEventListener("close", () => open.delete(this));
			if (isDown) this.close();
		}
		send(data) {
			if ((data.byteLength ?? data.length) > 8000) {
				const sound = String(new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength).slice(-4000));
				if (seen.has(sound)) net.again++;
				seen.add(sound);
				if (++net.parts === cutAt) return net.down();
			}
			super.send(data);
		}
	};
}`;
