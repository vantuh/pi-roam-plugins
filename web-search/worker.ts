// The web tools on a session's worker: `web_search` and `web_fetch` given to the model directly through the nearest
// web tools thing held with Use, each while its switch is on, as the coding tools are (`plugins/tools/worker.ts`). A
// switch is followed, not only the grant: a flip gives the part again, so the next request lacks a tool switched off;
// a call is checked again (its thing still the nearest given, its reference live with Use, its switch on now), so a
// call the model emitted before the harness dropped a tool is refused. The kind's own tools (make, config, switch) are
// the harness's, in the namespace `vantuh__web_search__tools`, while `manage` is on.

import { type Context, defineFacet, forbidden, until, withTicks } from "@earendil-works/pi-roam/v1";
import { MANAGE } from "@earendil-works/pi-roam/v1/harness";
import {
	againWhen,
	type DirectTool,
	type HeldThing,
	managedPart,
	switchesTools,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { WEB_SWITCHES, type WebToolsId, WebToolsKind } from "./contract.ts";
import { webTools } from "./tools.ts";

/** A web tools thing the agent holds. */
type Held = HeldThing<typeof WebToolsKind>;

export default defineFacet((_host, self) => {
	const tools = webTools();
	// The thing the part was last given as the nearest: a nearer one made since (or none held any more) calls the part
	// again, and a tool built from the one before refuses its call from then on.
	let nearestNow: WebToolsId | undefined;
	const inEffect = (thing: WebToolsId) => thing === nearestNow;
	thingHarness(self, WebToolsKind, (things) => {
		const nearest = things.at(-1);
		nearestNow = nearest?.thing;
		const use = nearest === undefined ? undefined : withTicks(nearest.ref, "use");
		if (nearest === undefined || use === undefined) return {};
		const off: readonly string[] = use.disabled.value;
		return {
			tools: tools.filter((tool) => !off.includes(tool.name)).map((tool) => guarded(tool, nearest, inEffect)),
			...managedPart(off),
			// The switches off as one string in the kind's order, compared with `===` (a rare flip), as the coding tools do.
			again: againWhen([use.disabled], (now: readonly string[]) =>
				[...WEB_SWITCHES, MANAGE].filter((name) => now.includes(name)).join(","),
			),
		};
	});
	switchesTools(self, WebToolsKind, {
		description:
			"Web tools: whether the agents at and below their place get web_search and web_fetch (both offered directly).",
		names: WEB_SWITCHES,
		seed: "Web search",
	});
});

/** `tool`, refusing a call once `held` is no longer in effect, no longer gives the agents Use, or switches it off. */
function guarded(tool: DirectTool, held: Held, inEffect: (thing: WebToolsId) => boolean): DirectTool {
	return {
		...tool,
		execute: async (args, api, context) => {
			// Loading (a link down a moment, a reload) says nothing about access: the call waits until it settles. In every
			// other state but live the grant and the switches are only their last values: refused, on purpose.
			if (held.ref.state.value.kind === "loading") await settled(held, context);
			if (!inEffect(held.thing)) throw forbidden(`web: ${tool.name} comes from web tools no longer in effect`);
			const use = held.ref.state.value.kind === "live" ? withTicks(held.ref, "use") : undefined;
			if (use === undefined) throw forbidden(`web: ${tool.name} is no longer given here`);
			if ((use.disabled.value as readonly string[]).includes(tool.name))
				throw forbidden(`web: ${tool.name} is switched off here`);
			return tool.execute(args, api, context);
		},
	};
}

/** Waits until `held`'s reference leaves `loading`; rejects only with `context`'s abort reason. */
async function settled(held: Held, context: Context): Promise<void> {
	try {
		await until(held.ref.state, (now) => now.kind !== "loading", context);
	} catch {
		context.abortSignal?.throwIfAborted();
	}
}
