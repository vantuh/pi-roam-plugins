// The task kind on the server: its status and priority in the plugin's store, its description a live text kept by the
// base (one per task, retired with it). The things layer makes, links, admits and deletes tasks.

import {
	allow,
	BACKGROUND_CONTEXT,
	constant,
	defineFacet,
	deny,
	forbidden,
	invalid,
	Locate,
	NOT_ASKED,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { makeThing, ServerRuntime, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { DESCRIPTION_BYTES_MAX, TaskKind, TaskText } from "./contract.ts";
import { placeTask } from "./done-place.ts";
import { placeFor, TaskMaking } from "./making.ts";
import { messages } from "./messages.ts";
import { tasksPlugin } from "./plugin.ts";
import { serveStore, TaskStore } from "./store.ts";

const Text = tasksPlugin.textServer(TaskKind, TaskText, { maxLength: DESCRIPTION_BYTES_MAX, check: checkSize });

export default defineFacet((host) => {
	serveStore(host);
	host.serve(
		TaskMaking,
		(_params, _principal, { session }, self) => {
			const things = self.get(Things, {});
			return {
				make: async ({ workspace, name, ...input }, ctx) => {
					// The session's path as its own worker sees it: the places it may make a task at.
					const { located } = await ctx.get(Locate, { ...NOT_ASKED, workspace: session });
					const at = located.value;
					if (at.kind !== "ready") throw forbidden(`tasks: session ${session} can't be found`);
					const target = placeFor(at.path, session, workspace);
					if (target === undefined)
						throw forbidden(
							`tasks: ${workspace} is not your session or a place above it; tasks are made only there`,
						);
					const by = { kind: "agent", session } as const;
					const { thing } = await makeThing(things, TaskKind, { workspace: target, name, input, by }, ctx);
					return { task: thing, workspace: target };
				},
			};
		},
		{ admit: workerOnly },
	);
	thingServer(host, TaskKind, {
		texts: [Text],
		implement: ({ thing, caller, self }) => {
			const text = Text.at(self, thing, caller);
			const store = self.get(TaskStore, {});
			const runtime = self.registry(ServerRuntime);
			// One read of the task's row, declared by whichever of status and priority is built first.
			let row: ReturnType<typeof read> | undefined;
			const read = () => self.liveQuery(store.rows.one, { task: thing }, { first: 1 });
			const theRow = () => {
				row ??= read();
				return row;
			};
			return {
				...text.members,
				status: () => self.derive([theRow()], ([{ rows }]) => rows[0]?.status ?? "todo"),
				priority: () => self.derive([theRow()], ([{ rows }]) => rows[0]?.priority ?? "medium"),
				setStatus: async ({ status }, ctx) => {
					await store.set({ task: thing, status }, ctx);
					// Done goes to the project's "Done" subproject, and back up when reopened (`done-place.ts`): after this
					// call answered, since the caller's hold on the task may go with the move.
					const host = runtime.value.host;
					void placeTask((fn) => host.root(fn, BACKGROUND_CONTEXT), thing, status, caller, BACKGROUND_CONTEXT);
					return null;
				},
				setPriority: async ({ priority }, ctx) => store.set({ task: thing, priority }, ctx),
				readText: async (_args, ctx) => ({ markdown: (await text.read(ctx)).text }),
				writeText: async ({ markdown }, ctx) => {
					await text.setText(markdown, ctx);
					return null;
				},
				edit: async ({ edits }, ctx) => {
					await text.replace(edits, ctx);
					return null;
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			await Text.start(thing, input.description ?? "", ctx);
			await (await ctx.get(TaskStore, {})).set(
				{ task: thing, status: input.status ?? "todo", priority: input.priority ?? "medium" },
				ctx,
			);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(TaskStore, {})).clear({ task: thing }, ctx);
		},
	});
});

function workerOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(
		principal.kind === "worker" ? allow({ session: principal.session }) : deny("tasks: a session's worker only"),
	);
}

function checkSize(text: string): void {
	const bytes = Buffer.byteLength(text, "utf8");
	if (bytes <= DESCRIPTION_BYTES_MAX) return;
	throw invalid("args", `tasks: the description is ${bytes} bytes of UTF-8; at most ${DESCRIPTION_BYTES_MAX}`, {
		message: messages.message("tooLarge"),
	});
}
