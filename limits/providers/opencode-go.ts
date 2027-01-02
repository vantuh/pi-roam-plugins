// OpenCode Go's windows, read with Pi's own login for it.

import type { Bucket, ProviderUsage } from "../contract.ts";
import { type Auth, add, getJson, recordOf, tokenOf } from "./common.ts";

export const OPENCODE = "https://opencode.ai";

const OPENCODE_WINDOWS: Record<string, string> = { rolling: "5 hours", weekly: "7 days", monthly: "Month" };

export async function readOpencodeGo(auth: Auth, signal: AbortSignal): Promise<ProviderUsage | undefined> {
	const token = tokenOf(auth);
	if (token === undefined) return undefined;
	const body = await getJson(`${OPENCODE}/zen/go/v1/usage`, { authorization: `Bearer ${token}` }, signal);
	const buckets: Bucket[] = [];
	for (const [id, value] of Object.entries(recordOf(body.usage) ?? {})) {
		const window = recordOf(value);
		add(buckets, OPENCODE_WINDOWS[id] ?? id, window?.percent, window?.resetsAt);
	}
	return { id: "opencode-go", name: "OpenCode Go", buckets };
}
