// An attachment's bytes between the board and those who hold it, in pieces a link carries: read whole (a page, an
// agent's worker) and sent from either, a large picture shrunk first.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import { ATTACHMENT_BYTES_MAX, type Attachment, PIECE_BYTES_MAX } from "./contract.ts";
import { messages } from "./messages.ts";

/** The call of a held board that gives an attachment's bytes. */
export type Reads = {
	piece(args: { attachment: string; offset: number }, ctx: Context): Promise<{ readonly bytes: Uint8Array }>;
};

/** The calls of a held board that attach a file. */
type Attaches = {
	attach(
		args: { task: string; name: string; type: string; size: number },
		ctx: Context,
	): Promise<{ readonly attachment: string }>;
	append(args: { attachment: string; offset: number; bytes: Uint8Array }, ctx: Context): Promise<unknown>;
	detach(args: { attachment: string }, ctx: Context): Promise<unknown>;
};

/** Every byte of `file`, which arrived whole. */
export async function bytesOf(
	board: Reads,
	file: Pick<Attachment, "attachment" | "size">,
	ctx: Context,
): Promise<Uint8Array<ArrayBuffer>> {
	const whole = new Uint8Array(file.size);
	let offset = 0;
	while (offset < file.size) {
		const { bytes } = await board.piece({ attachment: file.attachment, offset }, ctx);
		whole.set(bytes, offset);
		offset += bytes.length;
	}
	return whole;
}

/** Attaches a copy of `file` to `task` and answers its id; one that did not arrive whole is taken off again. */
export async function attachFile(board: Attaches, task: string, file: File, ctx: Context): Promise<string> {
	const { name, type, size } = file;
	if (size > ATTACHMENT_BYTES_MAX)
		throw invalid("args", `kanban: ${name} is ${size} bytes; at most ${ATTACHMENT_BYTES_MAX}`, {
			message: messages.message("tooBig", name, ATTACHMENT_BYTES_MAX),
		});
	const { attachment } = await board.attach({ task, name, type, size }, ctx);
	try {
		for (let offset = 0; offset < size; offset += PIECE_BYTES_MAX) {
			const bytes = new Uint8Array(await file.slice(offset, offset + PIECE_BYTES_MAX).arrayBuffer());
			await board.append({ attachment, offset, bytes }, ctx);
		}
	} catch (error) {
		// The upload's own failure is the one to tell; a rest left behind goes at the next file a day later.
		await board.detach({ attachment }, ctx).catch(() => undefined);
		throw error;
	}
	return attachment;
}

/** The name of `file` once it is written as `type`, a picture's: the extension follows a change. */
export function nameAs(type: string, file: File): string {
	return type === file.type ? file.name : `${file.name.replace(/\.[^.]*$/, "")}.${type.slice(6)}`;
}

/** The longest side Pi fits a picture into for a model by default: more pixels would only take room. */
export const SIDE_MAX = 2000;

/** The pictures worth shrinking: a GIF would lose its motion, an SVG has no pixels. */
export const SHRINKS = ["image/png", "image/jpeg", "image/webp"];

/**
 * `file` as it is attached: a picture with a side over `SIDE_MAX` drawn smaller, upright, as JPEG (a JPEG) or WebP (it
 * keeps transparency). Any other file, one the browser can't draw, or one that would not get smaller stays as it is.
 */
export async function shrunk(file: File): Promise<File> {
	if (!SHRINKS.includes(file.type)) return file;
	const picture = await createImageBitmap(file).catch(() => undefined);
	if (picture === undefined) return file;
	try {
		const scale = SIDE_MAX / Math.max(picture.width, picture.height);
		if (scale >= 1) return file;
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(picture.width * scale);
		canvas.height = Math.round(picture.height * scale);
		const drawing = canvas.getContext("2d");
		if (drawing === null) return file;
		drawing.imageSmoothingQuality = "high";
		drawing.drawImage(picture, 0, 0, canvas.width, canvas.height);
		const wanted = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, wanted, 0.9));
		if (blob === null || blob.size >= file.size) return file;
		// A browser that writes no WebP answers a PNG.
		return new File([blob], nameAs(blob.type, file), { type: blob.type });
	} finally {
		picture.close();
	}
}
