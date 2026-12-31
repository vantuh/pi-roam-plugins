// The worker's way in: Pi Roam loads this file in the process of each session, where its agents run. A session right in a
// project with a memory gets that in its instructions, with the tools to read it and, where it may, to write it. Who may
// is decided on the server. To every other session nothing here shows.

import { contribute, defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	type HarnessPart,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type Keeper, MemoryKind } from "./contract.ts";
import { memoryPlugin } from "./plugin.ts";
import { introFor, memorySection } from "./section.ts";
import { readTool, rememberTool } from "./tools.ts";

const keeperKey = (keeper: Keeper | null) => JSON.stringify(keeper);

export default defineFacet((host) => {
	// Pi Roam lets only an object it knows by name read its registries (`part.registry`), so everything stands in one.
	contribute(host, memoryPlugin.id("agent"), (part) => {
		const { session } = part.registry(WorkerRuntime).value;
		const settings = part.registry(SessionSettings);
		const harness = part.registry(SessionHarness);
		thingHarness(part, MemoryKind, (things): HarnessPart => {
			// One step up is the project the session is in. What stands further up is that place's own.
			const held = things.find(({ depth }) => depth === 1);
			const read = held && withTicks(held.ref, "read");
			if (held === undefined || read === undefined) return {};
			const { thing: memory, ref } = held;
			const keeper = read.keeper.value;
			const writes = keeper === null || keeper.session === session;
			return {
				again: againWhen([read.keeper], keeperKey),
				tools: [...(writes ? [rememberTool(memory)] : []), readTool(memory)],
				prompt: [
					memorySection(
						introFor(keeper, writes),
						() => withTicks(ref, "read")?.notes.value ?? undefined,
						(id) => settings.value?.known === true && settings.value.main === conversationKey(id),
						() => harness.value,
					),
				],
			};
		});
	});
});
