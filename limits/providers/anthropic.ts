// Anthropic's windows and limit resets, read and spent with Pi's own login for a Claude subscription.

import { randomUUID } from "node:crypto";
import type { Bucket, ProviderUsage, ResetGrant } from "../contract.ts";
import { type Auth, add, getJson, recordOf, tokenOf, toMs } from "./common.ts";

export const ANTHROPIC = "https://api.anthropic.com";

/** Anthropic reports limit resets only to the Claude Code CLI surface. */
const CLAUDE_CLI_UA = "claude-cli/2.19.1 (external, cli)";

const ANTHROPIC_WINDOWS: [string, string][] = [
	["five_hour", "5 hours"],
	["seven_day", "7 days"],
	["seven_day_opus", "7 days Opus"],
	["seven_day_sonnet", "7 days Sonnet"],
];

export async function readAnthropic(auth: Auth, signal: AbortSignal): Promise<ProviderUsage | undefined> {
	const token = subscriptionToken(auth);
	if (token === undefined) return undefined;
	const headers = anthropicHeaders(token);
	const [body, plan] = await Promise.all([
		// `cedar_ember=1` adds the limit-reset grants, as Claude Code's `/limit-reset` asks.
		getJson(`${ANTHROPIC}/api/oauth/usage?cedar_ember=1&skip_spend=1`, headers, signal),
		// The plan only decorates the name: a failing profile read must not fail the usage row.
		getJson(`${ANTHROPIC}/api/oauth/profile`, headers, signal).then(anthropicPlan, () => undefined),
	]);
	const buckets: Bucket[] = [];
	for (const [id, label] of ANTHROPIC_WINDOWS) {
		const window = recordOf(body[id]);
		add(buckets, label, window?.utilization, window?.resets_at);
	}
	return {
		id: "anthropic",
		name: plan === undefined ? "Anthropic" : `Anthropic (${plan})`,
		buckets,
		resets: resetGrants(body.cedar_ember),
	};
}

/**
 * Spends one reset of a grant, as Claude Code's `/limit-reset` does. Irreversible: the request id lets the server drop
 * a repeat of this same request, never a second click.
 */
export async function spendAnthropicReset(auth: Auth, signal: AbortSignal, grantId: string): Promise<void> {
	const token = subscriptionToken(auth);
	if (token === undefined) throw new Error("Anthropic is not signed in with a subscription");
	const headers = anthropicHeaders(token);
	const profile = await getJson(`${ANTHROPIC}/api/oauth/profile`, headers, signal);
	const org = recordOf(profile.organization)?.uuid;
	if (typeof org !== "string" || !/^[0-9a-f-]{36}$/i.test(org))
		throw new Error("The Anthropic profile has no organization");
	const answer = await getJson(`${ANTHROPIC}/api/organizations/${org}/reset_rate_limits`, headers, signal, {
		program: "cedar_ember",
		grant_id: grantId,
		request_id: randomUUID(),
	});
	if (answer.result !== "reset") {
		const result = typeof answer.result === "string" ? answer.result : "no answer";
		const reason = typeof answer.reason === "string" ? ` (${answer.reason})` : "";
		throw new Error(`Not reset: ${result}${reason}`);
	}
}

function anthropicHeaders(token: string): Record<string, string> {
	return { authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", "user-agent": CLAUDE_CLI_UA };
}

function subscriptionToken(auth: Auth): string | undefined {
	const token = tokenOf(auth);
	// Usage limits belong to a subscription: an API key has none.
	return token?.startsWith("sk-ant-oat") === true ? token : undefined;
}

/** The `cedar_ember` block's grants; a malformed one is dropped, a missing block is no grants. */
function resetGrants(value: unknown): ResetGrant[] {
	const grants = recordOf(value)?.grants;
	return (Array.isArray(grants) ? grants : []).flatMap((each): ResetGrant[] => {
		const grant = recordOf(each);
		const id = grant?.id;
		const label = grant?.label;
		const left = grant?.resets_left;
		const total = grant?.resets_total;
		const reason = grant?.unavailable_reason;
		if (typeof id !== "string" || typeof label !== "string" || typeof left !== "number" || typeof total !== "number")
			return [];
		return [
			{
				id,
				label,
				left,
				total,
				endsAt: toMs(grant?.ends_at),
				usable: grant?.usable_now === true && grant.paused !== true,
				reason: typeof reason === "string" ? reason : null,
			},
		];
	});
}

/** `claude_max` + `default_claude_max_5x` → `Max 5x`; `claude_pro` → `Pro`. */
function anthropicPlan(profile: Record<string, unknown>): string | undefined {
	const org = recordOf(profile.organization);
	const type = org?.organization_type;
	const tier = org?.rate_limit_tier;
	const kind = typeof type === "string" ? /^claude_([a-z]+)$/.exec(type)?.[1] : undefined;
	if (kind === undefined) return undefined;
	const multiplier = typeof tier === "string" ? /_(\d+x)$/.exec(tier)?.[1] : undefined;
	return `${kind[0]?.toUpperCase() ?? ""}${kind.slice(1)}${multiplier === undefined ? "" : ` ${multiplier}`}`;
}
