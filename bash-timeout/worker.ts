// The bash timers on a session's worker: one always-installed extension (`guard.ts`) whose hooks and wrap read, at each
// call, the nearest Bash limits thing the agent holds (as code mode reads its own: `plugins/harness/codemode-choice.ts`).
// Its limits apply only while that thing's reference gives the agents Use; none held (a place that disabled it), no Use,
// or its reference gone: the call runs as the model sent it. A reference only `loading` (a link down a moment, a
// reload) keeps its last values. Read at each call, so a change applies from the next command.

import { contribute, defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import {
	HarnessPlugins,
	type HeldThing,
	HeldThings,
	type Holding,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { BashLimitsKind } from "./contract.ts";
import { type BashLimits, bashTimeoutExtension } from "./guard.ts";
import { bashTimeoutPlugin } from "./plugin.ts";

export default defineFacet((host, self) => {
	// The kind registered with an empty part: a kind with a part gets a slot in the holding, which the extension reads.
	thingHarness(self, BashLimitsKind, () => ({}));
	// The extension reads the holding: a registry is read from an object's `self`, so it comes from an object of its own.
	contribute(host, bashTimeoutPlugin.id("agent"), (part) => {
		const held = part.registry(HeldThings);
		part.contribute(HarnessPlugins, [
			bashTimeoutExtension(bashTimeoutPlugin.id("timers"), () => limitsIn(held.value)),
		]);
	});
});

/** The limits the nearest Bash limits thing of `holding` gives the agents now; `undefined`: none. */
function limitsIn(holding: Holding | null | undefined): BashLimits | undefined {
	// The holding lists a kind's slot with things of that kind only.
	const nearest = holding?.things.get(BashLimitsKind.name)?.at(-1) as HeldThing<typeof BashLimitsKind> | undefined;
	if (nearest === undefined) return undefined;
	const state = nearest.ref.state.value.kind;
	const use = state === "live" || state === "loading" ? withTicks(nearest.ref, "use") : undefined;
	if (use === undefined) return undefined;
	return { minutes: use.minutes.value, idleSeconds: use.idleSeconds.value };
}
