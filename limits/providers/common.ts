// What the readers share: a request with a login, the figures taken out of an answer, and a failure as a reading. Ported,
// as the readers beside it, from pi-durable-agent's `usage-limits` (itself from Pi Pocket's).
//
// The endpoints are undocumented: a change on the provider's side shows as an error row, never a crash. Tokens come in
// through `Auth` and are never logged or answered.

import { type Bucket, PROVIDERS, type ProviderKey, type ProviderUsage } from "../contract.ts";

const TIMEOUT_MS = 15_000;

/** A login's auth for one request, as Pi gives it (`authorize`): an API key, or headers carrying a Bearer. */
export type Auth = { readonly apiKey?: string; readonly headers?: Readonly<Record<string, string | null>> };

/** The token a request would carry: the Bearer of the headers, else the API key. */
export function tokenOf(auth: Auth): string | undefined {
	for (const [key, value] of Object.entries(auth.headers ?? {})) {
		if (key.toLowerCase() === "authorization" && value !== null) return value.replace(/^Bearer\s+/i, "");
	}
	return auth.apiKey;
}

/** GET, or POST with `post` as the JSON body. */
export async function getJson(
	url: string,
	headers: Record<string, string>,
	signal: AbortSignal,
	post?: unknown,
): Promise<Record<string, unknown>> {
	const response = await fetch(url, {
		...(post === undefined
			? { headers }
			: { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(post) }),
		redirect: "error",
		signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
	});
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(response.status === 429 ? "Rate limited (HTTP 429)" : `HTTP ${String(response.status)}`);
	}
	const body = recordOf(await response.json());
	if (body === undefined) throw new Error("Unexpected response");
	return body;
}

/** Adds a window to `buckets`, unless the provider gave no share for it. */
export function add(buckets: Bucket[], label: string, pct: unknown, resetsAt: unknown): void {
	if (typeof pct === "number" && Number.isFinite(pct)) buckets.push({ label, pct, resetsAt: toMs(resetsAt) });
}

/** ISO strings from the usage endpoints, epoch seconds or milliseconds elsewhere. */
export function toMs(value: unknown): number | null {
	if (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))) {
		const numeric = Number(value);
		return numeric > 0 ? (numeric < 1e12 ? numeric * 1000 : numeric) : null;
	}
	if (typeof value === "string") {
		const parsed = Date.parse(value);
		return Number.isNaN(parsed) ? null : parsed;
	}
	return null;
}

/** `value` if it is an object. */
export function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

/** What `read` answers for provider `id`; when it fails, a reading with the reason and no figures. */
export async function tried(
	id: ProviderKey,
	read: () => Promise<ProviderUsage | undefined>,
): Promise<ProviderUsage | undefined> {
	try {
		return await read();
	} catch (error) {
		const name = PROVIDERS.find((each) => each.id === id)?.name ?? id;
		return { id, name, buckets: [], error: error instanceof Error ? error.message : "Unavailable" };
	}
}
