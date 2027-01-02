// A response's body: read up to a limit, or let go unread.

/** The most bytes read of a page or a text file: past it it is refused, never read in part. */
export const TEXT_BYTES_MAX = 5 * 1024 * 1024;

/** The body, or undefined once it passes `max` bytes: reading stops there instead of buffering the rest. */
export async function readBody({ body }: Response, max = TEXT_BYTES_MAX): Promise<Uint8Array | undefined> {
	if (body === null) return new Uint8Array();
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return Buffer.concat(chunks, size);
		size += value.length;
		if (size > max) {
			await reader.cancel().catch(() => {});
			return undefined;
		}
		chunks.push(value);
	}
}

/** Releases a response not read, so its socket goes back to the pool. */
export async function discard(res: Response): Promise<void> {
	await res.body?.cancel().catch(() => {});
}
