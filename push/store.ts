// The keys, the contact and the devices, in `vantuh.push.json` of the Pi's data directory (mode 0600). Nothing of a
// conversation is kept. Each read looks at the file and changes run one at a time; a file that can't be read is an error,
// never replaced (that would lose every device). The contact is the VAPID subject push services use to reach the Pi's
// owner.

import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { invalid } from "@earendil-works/pi-roam/v1";
import { LOCAL_HOST } from "./contract.ts";

export type Device = { readonly endpoint: string; readonly keys: { readonly p256dh: string; readonly auth: string } };
export type Vapid = { readonly publicKey: string; readonly privateKey: string };

type PushFile = {
	readonly version: 1;
	readonly contact: string | null;
	readonly vapid: Vapid | null;
	readonly devices: readonly Device[];
};

const EMPTY: PushFile = { version: 1, contact: null, vapid: null, devices: [] };

/** One device per endpoint, and no more than this many: the oldest goes. */
const MAX_DEVICES = 20;

/**
 * The browsers' push services. The device names the endpoint and the server posts to it, so any other host would let
 * a caller aim the server at addresses only it reaches.
 */
const PUSH_HOSTS = [
	/^fcm\.googleapis\.com$/,
	/^android\.googleapis\.com$/,
	/(^|\.)push\.services\.mozilla\.com$/,
	/(^|\.)notify\.windows\.com$/,
	/(^|\.)push\.apple\.com$/,
];

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const EMAIL = /^[^\s@<>,;:]+@[^\s@<>,;:]+\.[^\s@<>,;:]+$/;

/** `contact` as a VAPID subject: `mailto:` an email, or an https address on a public name; else refused. */
export function contactOf(contact: string): string {
	const text = contact.trim();
	const mail = text.replace(/^mailto:/i, "");
	if (EMAIL.test(mail)) return `mailto:${mail}`;
	const url = URL.parse(text);
	if (
		url === null ||
		url.protocol !== "https:" ||
		url.username !== "" ||
		url.password !== "" ||
		LOCAL_HOST.test(url.hostname)
	)
		throw invalid("args", "push: the contact must be an email address or an https address on a public name");
	return url.href;
}

/** `endpoint` when it is a browser's push service; else refused. */
export function endpointOf(endpoint: string): string {
	const url = URL.parse(endpoint);
	if (
		url === null ||
		url.protocol !== "https:" ||
		url.port !== "" ||
		url.username !== "" ||
		url.password !== "" ||
		url.hash !== "" ||
		!PUSH_HOSTS.some((host) => host.test(url.hostname))
	)
		throw invalid("args", "push: the endpoint is not a known browser push service");
	return endpoint;
}

/** A device from a subscription's parts: a 65-byte uncompressed P-256 `p256dh` and a 16-byte `auth`; else refused. */
export function deviceOf(endpoint: string, p256dh: string, auth: string): Device {
	if (!BASE64URL.test(p256dh) || !BASE64URL.test(auth))
		throw invalid("args", "push: the subscription's keys must be base64url");
	const point = Buffer.from(p256dh, "base64url");
	if (point.length !== 65 || point[0] !== 0x04)
		throw invalid("args", "push: p256dh must be an uncompressed P-256 point of 65 bytes");
	if (Buffer.from(auth, "base64url").length !== 16) throw invalid("args", "push: auth must be 16 bytes");
	return { endpoint: endpointOf(endpoint), keys: { p256dh, auth } };
}

/** One store per data directory: its changes run one at a time, whoever makes them. */
const stores = new Map<string, PushStore>();

export function storeOf(dataDir: string): PushStore {
	let store = stores.get(dataDir);
	if (store === undefined) {
		store = new PushStore(dataDir);
		stores.set(dataDir, store);
	}
	return store;
}

/** The file with what is kept; see the head above. */
export class PushStore {
	readonly #path: string;
	#turn: Promise<unknown> = Promise.resolve();

	constructor(dataDir: string) {
		this.#path = join(dataDir, "vantuh.push.json");
	}

	async read(): Promise<PushFile> {
		let text: string;
		try {
			text = await readFile(this.#path, "utf8");
		} catch (error) {
			if (error instanceof Error && Reflect.get(error, "code") === "ENOENT") return EMPTY;
			throw new Error("push: vantuh.push.json cannot be read", { cause: error });
		}
		return parse(text);
	}

	/** Runs `change` on the file as it is now and saves what it gives, after the changes before it. */
	update<T>(change: (file: PushFile) => { readonly file: PushFile; readonly result: T }): Promise<T> {
		const run = this.#turn.then(async () => {
			const { file, result } = change(await this.read());
			await this.#write(file);
			return result;
		});
		this.#turn = run.catch(() => undefined);
		return run;
	}

	async #write(file: PushFile): Promise<void> {
		const temporary = `${this.#path}.${randomUUID()}.tmp`;
		await writeFile(temporary, `${JSON.stringify(file, null, "\t")}\n`, { mode: 0o600 });
		await rename(temporary, this.#path);
	}
}

/** `file` with `device` added, replacing the one with its endpoint; the oldest past the limit goes. */
export function withDevice(file: PushFile, device: Device): PushFile {
	const others = file.devices.filter((each) => each.endpoint !== device.endpoint);
	return { ...file, devices: [...others, device].slice(-MAX_DEVICES) };
}

/** `file` without the devices whose endpoints are in `gone`. */
export function withoutDevices(file: PushFile, gone: ReadonlySet<string>): PushFile {
	return { ...file, devices: file.devices.filter((each) => !gone.has(each.endpoint)) };
}

function parse(text: string): PushFile {
	const raw: unknown = JSON.parse(text);
	if (!isRecord(raw) || raw.version !== 1) throw new Error("push: vantuh.push.json has an unknown shape");
	const { contact, vapid, devices } = raw;
	const kept: Device[] = [];
	for (const item of Array.isArray(devices) ? (devices as unknown[]) : []) {
		const keys = isRecord(item) ? item.keys : undefined;
		if (
			isRecord(item) &&
			typeof item.endpoint === "string" &&
			isRecord(keys) &&
			typeof keys.p256dh === "string" &&
			typeof keys.auth === "string"
		)
			kept.push({ endpoint: item.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
	}
	return {
		version: 1,
		contact: typeof contact === "string" ? contact : null,
		vapid:
			isRecord(vapid) && typeof vapid.publicKey === "string" && typeof vapid.privateKey === "string"
				? { publicKey: vapid.publicKey, privateKey: vapid.privateKey }
				: null,
		devices: kept,
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
