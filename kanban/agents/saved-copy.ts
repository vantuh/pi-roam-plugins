// An attachment's copy on the machine a conversation works on: where the agent's `read` and `bash` reach it.

import { type Context, PluginError } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { Attachment } from "../contract.ts";
import { kanbanPlugin } from "../plugin.ts";

/** The longest name a machine takes, in UTF-8 bytes. */
const NAME_BYTES_MAX = 255;

/** The file name of an attachment's copy: the end of its id (random) before its name, cut to fit, the extension kept. */
export function copyName({ attachment, name }: Pick<Attachment, "attachment" | "name">): string {
	const extension = /.(\.[^.]{1,20})$/.exec(name)?.[1] ?? "";
	const stem = [...name.slice(0, name.length - extension.length)];
	const whole = () => `${attachment.slice(-8)}-${stem.join("")}${extension}`;
	while (Buffer.byteLength(whole()) > NAME_BYTES_MAX) stem.pop();
	return whole();
}

/** Writes `bytes` as `file`'s copy into `folder` (made when missing) through `env`; answers its full path. */
export async function saveCopy(
	env: ExecutionEnv,
	folder: string,
	file: Pick<Attachment, "attachment" | "name">,
	bytes: Uint8Array,
	context: Context,
): Promise<string> {
	written(await env.createDir(folder, { recursive: true }, context));
	const path = written(await env.joinPath([folder, copyName(file)], context));
	written(await env.writeFile(path, bytes, context));
	return path;
}

function written<T>(
	result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Error },
): T {
	if (result.ok) return result.value;
	throw new PluginError(
		kanbanPlugin.id("not-written"),
		`kanban: the attachment could not be written: ${result.error.message}`,
	);
}
