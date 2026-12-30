// Answers of the providers' usage addresses, in the shape they have for our readers, every figure made up; `fetch`
// answers with them.

import { mock } from "node:test";

export const ANSWERS: Readonly<Record<string, unknown>> = {
	"https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1": {
		five_hour: { utilization: 12, resets_at: "2027-01-04T15:00:00Z" },
		seven_day: { utilization: 95.4, resets_at: "2027-01-08T09:00:00Z" },
		seven_day_opus: null,
		cedar_ember: {
			grants: [
				{
					id: "made_up_grant",
					label: "Made-up reset",
					resets_left: 1,
					resets_total: 2,
					ends_at: "2027-02-01T00:00:00Z",
					usable_now: true,
					paused: false,
				},
				{ id: "half a grant" },
			],
		},
	},
	"https://api.anthropic.com/api/oauth/profile": {
		organization: { organization_type: "claude_max", rate_limit_tier: "default_claude_max_5x" },
	},
	"https://opencode.ai/zen/go/v1/usage": {
		usage: {
			rolling: { percent: 3, resetsAt: "2027-01-04T15:00:00Z" },
			weekly: { percent: 40, resetsAt: "2027-01-08T09:00:00Z" },
			monthly: { percent: 20 },
		},
	},
};

/** From now on `fetch` gives `answers` by address and refuses any other; what was asked, with which token. */
export function answering(answers: Readonly<Record<string, unknown>>) {
	const asked: { url: string; token: string | null }[] = [];
	mock.method(globalThis, "fetch", async (address: string | URL | Request, options?: RequestInit) => {
		const url = address instanceof Request ? address.url : String(address);
		if (!(url in answers)) throw new Error(`Nothing recorded for ${url}`);
		asked.push({ url, token: new Headers(options?.headers).get("authorization") });
		return Response.json(answers[url]);
	});
	return asked;
}
