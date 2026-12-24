// Web Push with Node's crypto alone (the `web-push` package's proxy agents don't bundle into a plugin): the VAPID keys
// and token (RFC 8292: an ES256 JWT for the push service's origin), the payload encrypted for the device (RFC 8291's
// `aes128gcm`, one record), and the POST to the device's endpoint.

import {
	createCipheriv,
	createECDH,
	createPrivateKey,
	generateKeyPairSync,
	hkdfSync,
	randomBytes,
	sign,
} from "node:crypto";

export type VapidKeys = { readonly publicKey: string; readonly privateKey: string };
export type PushTarget = {
	readonly endpoint: string;
	readonly keys: { readonly p256dh: string; readonly auth: string };
};

/** A new P-256 key pair: the public key uncompressed (65 bytes) and the private scalar, both base64url. */
export function generateVapidKeys(): VapidKeys {
	const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
	const jwk = privateKey.export({ format: "jwk" });
	if (jwk.x === undefined || jwk.y === undefined || jwk.d === undefined) throw new Error("push: no P-256 key made");
	const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
	return { publicKey: point.toString("base64url"), privateKey: jwk.d };
}

/** The `Authorization` header for `endpoint`: a VAPID token for its origin, valid twelve hours, from `subject`. */
export function vapidAuthorization(endpoint: string, subject: string, keys: VapidKeys, now = Date.now()): string {
	const point = Buffer.from(keys.publicKey, "base64url");
	const key = createPrivateKey({
		format: "jwk",
		key: {
			kty: "EC",
			crv: "P-256",
			x: point.subarray(1, 33).toString("base64url"),
			y: point.subarray(33, 65).toString("base64url"),
			d: keys.privateKey,
		},
	});
	const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
	const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: subject };
	const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
	const signature = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" });
	return `vapid t=${unsigned}.${signature.toString("base64url")}, k=${keys.publicKey}`;
}

/**
 * `payload` encrypted for the device whose public key is `p256dh` and secret `auth` (base64url), as one `aes128gcm`
 * record: the salt, the record size, the server's one-time public key, then the ciphertext. `salt` and `serverKey`
 * (a private scalar) are for tests; each push otherwise makes its own.
 */
export function encryptPayload(
	payload: Uint8Array,
	p256dh: string,
	auth: string,
	salt: Uint8Array = randomBytes(16),
	serverKey?: string,
): Buffer {
	const device = Buffer.from(p256dh, "base64url");
	const ecdh = createECDH("prime256v1");
	if (serverKey === undefined) ecdh.generateKeys();
	else ecdh.setPrivateKey(Buffer.from(serverKey, "base64url"));
	const server = ecdh.getPublicKey();
	const shared = ecdh.computeSecret(device);
	const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), device, server]);
	const ikm = Buffer.from(hkdfSync("sha256", shared, Buffer.from(auth, "base64url"), keyInfo, 32));
	const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
	const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
	const cipher = createCipheriv("aes-128-gcm", cek, nonce);
	// The last (and only) record ends with its delimiter, 2, and no padding.
	const body = Buffer.concat([
		cipher.update(payload),
		cipher.update(Buffer.from([2])),
		cipher.final(),
		cipher.getAuthTag(),
	]);
	const size = Buffer.alloc(4);
	size.writeUInt32BE(4096);
	return Buffer.concat([salt, size, Buffer.from([server.length]), server, body]);
}

/** Posts `payload` to `target`'s push service; answers its HTTP status, or throws on a network fault or a timeout. */
export async function sendPush(
	target: PushTarget,
	payload: string,
	options: {
		readonly subject: string;
		readonly vapid: VapidKeys;
		readonly ttlSeconds: number;
		readonly timeoutMs: number;
	},
): Promise<number> {
	const body = encryptPayload(Buffer.from(payload), target.keys.p256dh, target.keys.auth);
	const response = await fetch(target.endpoint, {
		method: "POST",
		headers: {
			Authorization: vapidAuthorization(target.endpoint, options.subject, options.vapid),
			"Content-Encoding": "aes128gcm",
			"Content-Type": "application/octet-stream",
			TTL: String(options.ttlSeconds),
			Urgency: "high",
		},
		body: new Uint8Array(body),
		signal: AbortSignal.timeout(options.timeoutMs),
	});
	await response.body?.cancel();
	return response.status;
}
