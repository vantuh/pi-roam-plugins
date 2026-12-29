// The board kind on the server: its tasks in the plugin's store, listed whole per board, deleted with it. The things
// layer makes, links, admits and deletes boards; the board's ticks decide who reads and writes its tasks.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { BoardKind } from "./contract.ts";
import { takeIntoWork } from "./dispatch.ts";
import { KanbanStore, serveStore } from "./store.ts";
import { CardTakers, TakenCards } from "./takers.ts";

export default defineFacet((host, self) => {
	serveStore(host);
	host.serve(CardTakers, { compose: (table) => table.map(({ value }) => value) });
	host.serve(TakenCards, (_params, self) => {
		const store = self.get(KanbanStore, {});
		return {
			title: async (card, ctx) => (await store.one(card, ctx))?.title ?? null,
			follow: (move, ctx) => store.follow(move, ctx),
		};
	});
	// A card whose session was deleted can be taken again.
	self.contribute(SessionRemoved, async (session, ctx) => {
		await (await ctx.get(KanbanStore, {})).unlink({ session }, ctx);
	});
	thingServer(host, BoardKind, {
		// A page or a worker from before `byAgent` came: it is told no more than it knows.
		accepts: {
			1: {
				state: {
					attachments: ({ rows, moreAfter }) => ({
						rows: rows.map(({ byAgent: _, ...file }) => file),
						moreAfter,
					}),
				},
				methods: { update: { args: (args) => args } },
			},
			2: { methods: { update: { args: (args) => args } } },
		},
		implement: ({ thing: board, caller, self }) => {
			const store = self.get(KanbanStore, {});
			const runtime = self.registry(ServerRuntime);
			const takers = self.registry(CardTakers);
			return {
				tasks: () => self.list("tasks", [[store.tasks.ofBoard, { board }]]).value,
				attachments: () => self.list("attachments", [[store.attachments.ofBoard, { board }]]).value,
				add: (args, ctx) => store.add({ board, ...args }, ctx),
				update: (args, ctx) => store.update({ board, ...args }, ctx),
				describe: (args, ctx) => store.describe({ board, ...args }, ctx),
				edit: (args, ctx) => store.edit({ board, ...args }, ctx),
				remove: (args, ctx) => store.remove({ board, ...args }, ctx),
				attach: (args, ctx) => store.attach({ board, ...args, byAgent: caller.kind === "agent" }, ctx),
				append: (args, ctx) => store.append({ board, ...args }, ctx),
				piece: (args, ctx) => store.piece({ board, ...args }, ctx),
				detach: (args, ctx) => store.detach({ board, ...args }, ctx),
				takeIntoWork: ({ task }, ctx) => takeIntoWork({ runtime, takers, store }, board, task, ctx),
			};
		},
		deleted: async (board, ctx) => {
			await (await ctx.get(KanbanStore, {})).clear({ board }, ctx);
		},
	});
});
