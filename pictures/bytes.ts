// A picture's bytes for as long as something shows it: read from the conversation with the reader's own right, so they are
// there when the file is long gone. Near the screen only, and a small one is drawn from a small copy (after Ultimate's
// `tool-pictures.tsx`, MIT, https://github.com/HazAT/ultimate).

import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { AgentConversation, ImageReference } from "@earendil-works/pi-roam/v1/sessions";
import { type Held, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";

export type Shown = { readonly src?: string; readonly failed?: true };

type Size = { readonly width: number; readonly height: number };

const LOADING: Shown = {};

/** `image`, once `wanted`; `small`: as a copy that covers so many CSS pixels. */
export function usePicture(
	held: Held<typeof AgentConversation> | undefined,
	image: ImageReference,
	{ wanted = true, small }: { readonly wanted?: boolean; readonly small?: Size } = {},
): Shown {
	const [shown, setShown] = useState(LOADING);
	const { overlap } = useAction(held);
	const read = held?.can.read;
	const load = useEffectEvent((signal: AbortSignal) =>
		overlap((ctx) => read!.image(image.ref, withAbortSignal(signal, ctx))),
	);
	const ready = wanted && read !== undefined;
	useEffect(() => {
		if (!ready) return;
		const abort = new AbortController();
		let src: string | undefined;
		void load(abort.signal).then(async (answer) => {
			if (abort.signal.aborted) return;
			if (answer.kind === "failed") return setShown({ failed: true });
			const whole = new Blob([answer.value as Uint8Array<ArrayBuffer>], { type: image.mimeType });
			const blob = small === undefined ? whole : await copy(whole, small);
			if (abort.signal.aborted) return;
			src = URL.createObjectURL(blob);
			setShown({ src });
		});
		return () => {
			abort.abort();
			setShown(LOADING);
			if (src !== undefined) URL.revokeObjectURL(src);
		};
	}, [ready, image, small]);
	return shown;
}

/** A copy of `blob` that covers `small` CSS pixels on this screen, or `blob` itself where the browser can't make one (an SVG). */
async function copy(blob: Blob, { width, height }: Size): Promise<Blob> {
	const full = await createImageBitmap(blob).catch(() => undefined);
	if (full === undefined) return blob;
	const scale = Math.min(1, Math.min(devicePixelRatio, 3) * Math.max(width / full.width, height / full.height));
	const canvas = new OffscreenCanvas(Math.ceil(full.width * scale), Math.ceil(full.height * scale));
	const drawing = canvas.getContext("2d")!;
	drawing.imageSmoothingQuality = "high";
	drawing.drawImage(full, 0, 0, canvas.width, canvas.height);
	full.close();
	return canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
}
