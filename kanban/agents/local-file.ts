// A file of the machine a conversation works on, as its agent attaches it to a task.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv, ImageProcessor } from "@earendil-works/pi-roam/v1/worker";
import { ATTACHMENT_BYTES_MAX } from "../contract.ts";
import { messages } from "../messages.ts";
import { typeOf } from "../picture.ts";
import { nameAs, SHRINKS, SIDE_MAX } from "../transfer.ts";

/** The types a name tells and the bytes don't, of files the card shows as a picture. */
const TYPES: readonly (readonly [extension: RegExp, type: string])[] = [
	[/\.svg$/i, "image/svg+xml"],
	[/\.avif$/i, "image/avif"],
];

/**
 * The file at `path` (relative: to where the conversation works), called `name` or as it is. No folder, and no symbolic
 * link: somebody else may have laid it, to a file its reader never meant to show.
 */
export async function localFile(
	env: ExecutionEnv,
	path: string,
	name: string | undefined,
	context: Context,
): Promise<File> {
	const opened = await env.openBinaryReader(path, { noFollow: true }, context);
	if (!opened.ok) throw invalid("args", `kanban: ${path} can't be attached: ${opened.error.message}`);
	const reader = opened.value;
	try {
		const { name: own, size } = got(await reader.info(context));
		if (size > ATTACHMENT_BYTES_MAX)
			throw invalid("args", `kanban: ${path} is ${size} bytes; at most ${ATTACHMENT_BYTES_MAX}`, {
				message: messages.message("tooBig", own, ATTACHMENT_BYTES_MAX),
			});
		const bytes = new Uint8Array(size);
		for (let offset = 0; offset < size; ) {
			const read = got(await reader.read(offset, size - offset, context));
			if (read.length === 0) throw invalid("args", `kanban: ${path} got shorter while it was read; try again`);
			bytes.set(read, offset);
			offset += read.length;
		}
		const type = typeOf(bytes, TYPES.find(([extension]) => extension.test(own))?.[1] ?? "");
		return new File([bytes], name ?? own, { type });
	} finally {
		await reader.close(context);
	}
}

/**
 * `shrunk` (`transfer.ts`) where there is no browser: `images` is the worker's own processor, which writes a JPEG as JPEG
 * and the others as PNG.
 */
export async function shrunkBy(images: ImageProcessor, file: File): Promise<File> {
	if (!SHRINKS.includes(file.type)) return file;
	const limits = { maxWidth: SIDE_MAX, maxHeight: SIDE_MAX, maxBytes: 2 * ATTACHMENT_BYTES_MAX };
	const picture = await images.prepare(new Uint8Array(await file.arrayBuffer()), file.type, limits);
	// One that can't be read as a picture goes as it is, too.
	if (picture?.resized === undefined) return file;
	const bytes = new Uint8Array(Buffer.from(picture.data, "base64"));
	return bytes.length < file.size
		? new File([bytes], nameAs(picture.mimeType, file), { type: picture.mimeType })
		: file;
}

function got<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Error }): T {
	if (result.ok) return result.value;
	throw result.error;
}
