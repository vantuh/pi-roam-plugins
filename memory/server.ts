// The server's way in: Pi Roam loads this file. It serves a project's memory and decides who reads and who writes it. A
// memory comes down to every place below its project, as things do, but it is only for the sessions right in the project.

import { constant, defineFacet, forbidden, invalid, until, Workspace } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { thingServer, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { MemoryKind, READ_LIMIT } from "./contract.ts";
import { Standing, serveKeepers } from "./keepers.ts";
import { messages } from "./messages.ts";
import { MemoryStore, serveStore } from "./store.ts";

export default defineFacet((host) => {
	serveStore(host);
	serveKeepers(host);
	thingServer(host, MemoryKind, {
		implement: ({ thing: memory, caller, self }) => {
			const store = self.get(MemoryStore, {});
			const { project, keeper } = self.get(Standing, { memory });
			const lines = self.liveQuery(store.lines.ofMemory, { memory }, { first: READ_LIMIT });
			const here =
				caller.kind === "agent"
					? self.derive(
							[self.get(Workspace, { workspace: caller.session }).info, project],
							([session, place]) => session.parent === place,
						)
					: constant(true);
			const requireHere = () => {
				if (!here.value) throw forbidden("memory: this memory is for the sessions of the project it stands in");
			};
			return {
				notes: () => self.derive([lines, here], ([{ rows }, isHere]) => (isHere ? [...rows] : null)),
				keeper: () => keeper,
				readNotes: async ({ slugs }, ctx) => {
					requireHere();
					return store.read({ memory, slugs }, ctx);
				},
				forget: async ({ slug }, ctx) => {
					await store.remember({ memory, ops: [{ op: "delete", slug }] }, ctx);
					return null;
				},
				remember: async ({ ops }, ctx) => {
					if (caller.kind !== "agent") throw forbidden("memory: only the project's agents do this");
					requireHere();
					const only = keeper.value;
					if (only !== null && only.session !== caller.session)
						throw forbidden(`memory: only ${only.name} does this`);
					return { said: await store.remember({ memory, ops }, ctx) };
				},
			};
		},
		making: async ({ thing: memory, workspace, input }, ctx) => {
			const { kind } = await ctx.get(WorkspaceKindOf, { workspace });
			if ((await until(kind, () => true, ctx)) !== Project.name)
				throw invalid("args", "memory: a memory belongs to a project", {
					message: messages.message("projectOnly"),
				});
			await (await ctx.get(MemoryStore, {})).take({ memory, notes: input.notes ?? [] }, ctx);
		},
		deleted: async (memory, ctx) => void (await (await ctx.get(MemoryStore, {})).clear({ memory }, ctx)),
	});
});
