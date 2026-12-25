// How a session's agents make a task at a place above their session (a project), where they have no role: the
// worker's make tool asks the plugin's server, which makes it as trusted code once it found the place on the session's
// own path. Only tasks, only on that path: a session's agents never reach a place their session isn't in.

import { method, obj, opt, Server, SessionId, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Description, Priority, Status, TaskId } from "./contract.ts";
import { tasksPlugin } from "./plugin.ts";

/** The workspace kind a task goes to when the make names no place: the nearest project above the session. */
export const PROJECT_KIND = "pi.coding.project";

export const MakeArgs = obj({
	/** A place on the session's path, the session itself included; left out: the nearest project, else the session. */
	workspace: opt(WorkspaceId),
	name: str({ min: 1, max: 200 }),
	status: opt(Status),
	priority: opt(Priority),
	description: opt(Description),
});

/** A session worker's makes of tasks on its session's path (only a worker may hold it; the server adds its session). */
export const TaskMaking = tasksPlugin.remote("making", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	methods: { make: method(MakeArgs, obj({ task: TaskId, workspace: WorkspaceId })) },
});

/** A path row as `Locate` answers it: the place and its workspace kind. */
type PathRow = { readonly workspace: WorkspaceId; readonly kind: string };

/**
 * Where a task asked of `session` goes on its path (root first, the session last): `asked` when it is on it, else the
 * nearest project above, else the session; `undefined` for an asked place off the path.
 */
export function placeFor(
	path: readonly PathRow[],
	session: WorkspaceId,
	asked: WorkspaceId | undefined,
): WorkspaceId | undefined {
	if (asked !== undefined) return path.some((row) => row.workspace === asked) ? asked : undefined;
	const project = path.findLast((row) => row.kind === PROJECT_KIND && row.workspace !== session);
	return project?.workspace ?? session;
}
