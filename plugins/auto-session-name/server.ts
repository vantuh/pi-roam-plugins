// `Namer` served on the server: a session's name read and compare-and-set renamed as the server (every tick on every
// workspace), for that session's own worker only, as the sessions plugin names a session from its first message.

import {
	allow,
	type Ctx,
	constant,
	defineFacet,
	deny,
	type Host,
	type PiRoamPrincipal,
	type SessionId,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Namer } from "./own.ts";

export default defineFacet((host) => {
	host.serve(
		Namer,
		({ session }, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				name: async (_args, ctx) => (await read(runtime.value.host, session, ctx)) ?? "",
				rename: ({ from, to }, ctx) => rename(runtime.value.host, session, from, to, ctx),
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("auto-session-name: a session's own worker only"),
				),
		},
	);
});

/** Session `session`'s name, as the server on `host`. */
async function read(host: Host<PiRoamPrincipal>, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	let name = "";
	await host.root(async (server) => {
		const ref = await server.get(Workspace, { workspace: session });
		try {
			name = ref.info.value.name;
		} finally {
			ref.release();
		}
	}, ctx);
	return name;
}

/** Renames session `session` to `to` while its name is `from`, as the server on `host`. */
async function rename(
	host: Host<PiRoamPrincipal>,
	session: SessionId,
	from: string,
	to: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<boolean> {
	let renamed = false;
	await host.root(async (server) => {
		const ref = await server.get(Workspace, { workspace: session });
		try {
			if (ref.info.value.name !== from) return;
			// The server's Rename gives `setName`.
			await withTicks(ref, "rename")!.setName({ name: to }, server);
			renamed = true;
		} finally {
			ref.release();
		}
	}, ctx);
	return renamed;
}
