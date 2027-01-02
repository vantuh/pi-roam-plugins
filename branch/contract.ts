// `Branches { session }` on the server: the git branch where a session's conversation works (`at`, its location as
// typed), the repository's local branches, a switch and a new branch. Data only: every facet imports it.

import { arr, lit, method, nul, obj, Server, SessionId, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { branchPlugin } from "./plugin.ts";

/** A branch name as git takes it. */
const BranchName = str({ min: 1, max: 250 });

/**
 * Where `at`'s folder is checked out: its branch (`HEAD` when detached); `null` outside a repository, or for somebody
 * who may not use the machine.
 */
export const Checkout = union([nul(), lit("unreachable"), obj({ branch: str() })]);
export type Checkout = Static<typeof Checkout>;

/** A local branch, and the folder of another worktree that has it checked out (`null`: none, or the folder's own). */
export const Branch = obj({ name: str(), worktree: union([nul(), str()]) });
export type Branch = Static<typeof Branch>;

/** What a checkout did: the branch, and the worktree folder the conversation should move to (`null`: switched in place). */
export const Moved = obj({ branch: str(), worktree: union([nul(), str()]) });
export type Moved = Static<typeof Moved>;

export const Branches = branchPlugin.remote("branches", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	// A present caller's admission carries no data.
	admission: obj({}),
	state: {},
	methods: {
		/** The branch `at`'s folder has checked out. */
		current: method(obj({ at: LocationInput }), Checkout),
		/** The local branches of `at`'s repository. */
		list: method(obj({ at: LocationInput }), arr(Branch)),
		/**
		 * Puts `at`'s folder on local branch `branch` (`git switch`), unless another worktree has it checked out: then
		 * nothing is switched and that worktree's folder is answered, for the page to move the conversation there.
		 */
		checkout: method(obj({ at: LocationInput, branch: BranchName }), Moved),
		/** A new branch `branch` at the current commit, switched to in `at`'s folder (`git switch -c`). */
		create: method(obj({ at: LocationInput, branch: BranchName }), obj({ branch: str() })),
	},
});
