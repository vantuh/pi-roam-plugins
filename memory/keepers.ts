// Where another plugin's server says that one session keeps a project's memory, and gives a project a memory of its own:
// `../team` does, for its Main. With none on, the agent of every session of the project writes.

import {
	arr,
	type FacetHost,
	idOf,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	ThingPlace,
	ThingsList,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { Keeper, MemoryId, MemoryKind, Note } from "./contract.ts";
import { memoryPlugin } from "./plugin.ts";
import { MemoryStore } from "./store.ts";

/** By project, who keeps its memory. The first by plugin name counts. */
export type KeptProjects = Readonly<Record<WorkspaceId, Keeper>>;
export const Keepers = memoryPlugin.registry<KeptProjects, KeptProjects>("keepers", { version: 1 });

/** Where a memory stands, and who keeps it. The server asks for it itself, as an agent may not see its own project. */
export const Standing = memoryPlugin.local("standing", {
	version: 1,
	params: { memory: MemoryId },
	members: { project: WorkspaceId, keeper: union([Keeper, nul()]) },
});

export const GivenMemory = memoryPlugin.local("given", {
	version: 1,
	params: {},
	members: {
		/**
		 * Makes a project's memory with these notes in it, each with the date it has. Where there is one, it gets those
		 * that it doesn't have as new. Safe to repeat.
		 */
		give: method(obj({ project: WorkspaceId, notes: arr(Note) }), nul()),
	},
});

export function serveKeepers(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Keepers, { compose: (table) => Object.assign({}, ...table.toReversed().map(({ value }) => value)) });
	host.serve(Standing, ({ memory }, self) => {
		const project = self.get(ThingPlace, { thing: memory }).workspace;
		return {
			project,
			keeper: self.derive([self.registry(Keepers), project], ([kept, place]) => kept[place] ?? null),
		};
	});
	host.serve(GivenMemory, (_params, self) => {
		const store = self.get(MemoryStore, {});
		const runtime = self.registry(ServerRuntime);
		return {
			give: ({ project, notes }, ctx) =>
				runtime.value.host.root(async (root) => {
					const { list } = await root.get(ThingsList, { workspace: project, kind: MemoryKind.name, from: "here" });
					const listed = await list.watch(root);
					await listed.stop();
					const [row] = listed.value.rows;
					const memory = row && idOf(MemoryKind, row);
					if (memory !== undefined) return store.take({ memory, notes }, root);
					// With the notes from its first moment: an agent that met it empty would be told of each as new.
					const by = { kind: "plugin", plugin: memoryPlugin.name } as const;
					const args = { workspace: project, name: "Memory", input: { notes }, by };
					await makeThing(await root.get(Things, {}), MemoryKind, args, root);
					return null;
				}, ctx),
		};
	});
}
