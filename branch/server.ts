// `Branches { session }` on the server: for a person or an agent present in the session, with Use (a person) or Work
// (an agent) on the machine where the conversation works. Every call reaches the machine anew and runs git there
// (`git.ts`) in the folder as placed in the machine's spelling.

import {
	type Admission,
	type AdmitSelf,
	allow,
	type Caller,
	type Context,
	type Ctx,
	defineFacet,
	deny,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	PluginError,
	type Reference,
	type SessionId,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, givesTo, placedFolder, Things } from "@earendil-works/pi-roam/v1/server";
import {
	MachineConnections,
	type MachineHost,
	type MachineKeep,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { Branches } from "./contract.ts";
import { branchesOf, checkedName, Git, mustRepository } from "./git.ts";
import { messages } from "./messages.ts";
import { branchPlugin } from "./plugin.ts";

export default defineFacet((host) => {
	serveBranches(host);
});

function serveBranches(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		Branches,
		({ session }, principal, _admitted, self) => {
			const caller = callerOfPrincipal(principal);
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			/** Git in `at`'s folder, the machine rule checked first. */
			const gitAt = (at: LocationInput, ctx: Ctx) => repositoryAt(things, keep.value, session, at, caller, ctx);
			return {
				current: async ({ at }, ctx) => {
					const git = await gitAt(at, ctx).catch((error: unknown) =>
						error instanceof Unreachable ? "unreachable" : null,
					);
					if (!(git instanceof Git)) return git;
					// Throws where there is no repository at all.
					if ((await git.run(["rev-parse", "--git-dir"], ctx)).exitCode !== 0) return null;
					// No name: a detached HEAD. A repository with no commit yet still names its HEAD's reference.
					const named = await git.run(["symbolic-ref", "--short", "-q", "HEAD"], ctx);
					const name = named.exitCode === 0 ? named.stdout.trim() : "";
					return { branch: name === "" ? "HEAD" : name };
				},
				list: async ({ at }, ctx) => branchesOf(await mustRepository(await gitAt(at, ctx), ctx), ctx),
				checkout: async ({ at, branch }, ctx) => {
					const git = await mustRepository(await gitAt(at, ctx), ctx);
					// Only an existing local branch: a name never reaches git as an option.
					const found = (await branchesOf(git, ctx)).find((each) => each.name === branch);
					if (found === undefined) {
						throw invalid("args", `branch: no local branch ${branch}`, {
							message: messages.message("noBranch", branch),
						});
					}
					if (found.worktree === null) await git.must(["switch", found.name], ctx);
					return { branch: found.name, worktree: found.worktree };
				},
				create: async ({ at, branch }, ctx) => {
					const git = await mustRepository(await gitAt(at, ctx), ctx);
					const wanted = await checkedName(git, branch, ctx);
					// At the current commit: uncommitted changes stay, an existing branch is git's refusal, never an overwrite.
					await git.must(["switch", "-c", wanted], ctx);
					return { branch: wanted };
				},
			};
		},
		{ admit: admitPresent },
	);
}

/**
 * Git in `at`'s folder for `caller` in `session`: Use (a person) or Work (an agent) on its machine, read now, then the
 * machine reached and the folder placed in its spelling.
 */
async function repositoryAt(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	session: SessionId,
	at: LocationInput,
	caller: Caller,
	ctx: Ctx,
): Promise<Git> {
	const machine: MachineId = at.machine;
	const reach = await placeReachNow(things, { workspace: session, machine }, caller, ctx);
	if (reach.kind === "none") throw forbidden(reach.denial.text, { message: reach.denial.message });
	if (reach.kind !== "use")
		throw forbidden("branch: Use on the machine is needed", { message: messages.message("noUse") });
	const on = await reached(things, keep, session, machine, ctx);
	const placed = await placedFolder(on.env, at.folder, ctx);
	if (!placed.ok) throw invalid("args", `branch: no folder ${at.folder}`, { message: messages.message("noFolder") });
	return new Git(on.env, placed.value);
}

/** The refusal of a machine that can't be reached now. */
class Unreachable extends PluginError {
	constructor(words: string) {
		super(branchPlugin.id("unreachable"), words, { message: messages.message("unreachable") });
	}
}

/** Machine `machine`'s host as the server reaches it in `session` now; refused when it can't. */
async function reached(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	session: SessionId,
	machine: MachineId,
	context: Context,
): Promise<MachineHost> {
	let host: MachineHost | undefined;
	try {
		host = await reachMachine(things, keep, session, machine, context);
	} catch (error) {
		context.abortSignal?.throwIfAborted();
		throw new Unreachable(`branch: machine ${machine} can't be reached: ${String(error)}`);
	}
	if (host === undefined) throw new Unreachable(`branch: no machine ${machine}`);
	return host;
}

const NOT_HERE: Admission<never> = deny("branch: not present in this session", messages.message("notPresent"));
const PRESENT: Admission<Record<string, never>> = allow({});

/** A person or an agent present in the session (`givesTo`). */
function admitPresent(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	const answers = givesTo(self, session, callerOfPrincipal(principal));
	return self.derive([answers], ([given]) => (Object.hasOwn(given, session) ? PRESENT : NOT_HERE));
}
