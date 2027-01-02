// A paged list read to its end, for what counts everything below a place.

import { type PagedHold, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";

/**
 * Reads every page of `list` (each next one once the last is in): who counts what is anywhere below a place would
 * undercount with a page short of the whole. Answers `list` itself, ready only once whole; a page refused is a failure
 * until the list changes, and is asked for again only then.
 */
export function useWhole<R>(list: PagedHold<R>): PagedHold<R> {
	const { run, pending, error } = useAction();
	const ready = list.kind === "ready" ? list : undefined;
	const asked = useRef<typeof ready>(undefined);
	useEffect(() => {
		// One page at a time: the next once the last is in (`more` answers when its rows are).
		if (!ready?.moreAfter || pending || asked.current === ready) return;
		asked.current = ready;
		void run((ctx) => ready.more(ctx));
	}, [ready, pending, run]);
	if (!ready?.moreAfter) return list;
	return error === undefined ? LOADING : { kind: "failed", error };
}

const LOADING = { kind: "loading" } as const;
