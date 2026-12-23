// `ContextBreakdown` on a session's worker: a conversation's context as its next request sends it, read from the open
// harness's Durable (a worker just started: the call waits for it as long as its caller's context lets it).

import { defineFacet, invalid, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { breakdownOf } from "./breakdown.ts";
import { ContextBreakdown } from "./own.ts";

export default defineFacet((host) => {
	host.serve(
		ContextBreakdown,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			return {
				breakdown: async ({ conversation }, ctx) => {
					// Defined: `until` answers the first value its test passes.
					const open = (await until(harness, (found) => found !== undefined, ctx))!;
					const found = await open.durable.conversation(conversationId(conversation), ctx);
					if (found === undefined) throw invalid("args", `context: no conversation ${conversation} here`);
					const [view, agent] = [await found.context(ctx), await found.agent(ctx)];
					return breakdownOf(view.messages, agent);
				},
			};
		},
		{ admit: admitBySessionAccess(ContextBreakdown) },
	);
});
