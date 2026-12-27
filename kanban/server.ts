// The board kind on the server: its tasks in the plugin's store, listed whole per board, deleted with it. The things
// layer makes, links, admits and deletes boards; the board's ticks decide who reads and writes its tasks.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { BoardKind } from "./contract.ts";
import { takeIntoWork } from "./dispatch.ts";
import { KanbanStore, serveStore } from "./store.ts";

export default defineFacet((host) => {
	serveStore(host);
	thingServer(host, BoardKind, {
		implement: ({ thing: board, self }) => {
			const store = self.get(KanbanStore, {});
			const runtime = self.registry(ServerRuntime);
			return {
				tasks: () => self.list("tasks", [[store.tasks.ofBoard, { board }]]).value,
				attachments: () => self.list("attachments", [[store.attachments.ofBoard, { board }]]).value,
				add: (args, ctx) => store.add({ board, ...args }, ctx),
				update: (args, ctx) => store.update({ board, ...args }, ctx),
				describe: (args, ctx) => store.describe({ board, ...args }, ctx),
				edit: (args, ctx) => store.edit({ board, ...args }, ctx),
				remove: (args, ctx) => store.remove({ board, ...args }, ctx),
				attach: (args, ctx) => store.attach({ board, ...args }, ctx),
				append: (args, ctx) => store.append({ board, ...args }, ctx),
				piece: (args, ctx) => store.piece({ board, ...args }, ctx),
				detach: (args, ctx) => store.detach({ board, ...args }, ctx),
				takeIntoWork: ({ task }, ctx) => takeIntoWork(runtime, store, board, task, ctx),
			};
		},
		deleted: async (board, ctx) => {
			await (await ctx.get(KanbanStore, {})).clear({ board }, ctx);
		},
	});
});
