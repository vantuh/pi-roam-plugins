// The board kind on a session's worker: the agents' tools (`agents/tools.ts`) and a prompt section with the open tasks of
// each board the session's agents hold (`agents/boards-section.ts`; a project's board reaches every session in it). Where
// no board reaches the session, neither: the part withholds the kind's tools and gives no section, so a project without a
// board costs the agent nothing.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { MachineUploads } from "@earendil-works/pi-roam/v1/worker/environments";
import { type HarnessPart, thingHarness, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { boardsPart, sessionOf } from "./agents/boards-section.ts";
import { boardTools, DESCRIPTION, INSTRUCTIONS, type Machine } from "./agents/tools.ts";
import { BoardKind } from "./contract.ts";
import { kanbanPlugin } from "./plugin.ts";

/** No board reaches the session: no tools, no section. */
const WITHHELD: HarnessPart = { kindTools: "withheld" };

export default defineFacet((host, self) => {
	// Registries are read from an object's `self`, once the environments plugin serves its own: only the tools for files
	// wait.
	const machine: Machine = {};
	contribute(host, kanbanPlugin.id("uploads"), (self) => {
		const uploads = self.registry(MachineUploads);
		const { session, images } = self.registry(WorkerRuntime).value;
		machine.images = images;
		machine.folder = async (env, context) => `${await uploads.value.folder(env, context)}/${session}`;
	});
	thingTools(self, BoardKind, {
		description: DESCRIPTION,
		instructions: INSTRUCTIONS,
		tools: () => boardTools(machine),
	});
	thingHarness(self, BoardKind, (things, objects) =>
		things.length === 0 ? WITHHELD : boardsPart(things, sessionOf(objects.here)),
	);
});
