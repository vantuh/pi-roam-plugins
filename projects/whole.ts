// A paged list read to its end, for what counts everything below a place.

import { type PagedHold, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";

/**
 * Reads every page of `list` (each next one once the last is in): who counts what is anywhere below a place would
 * undercount with a page short of the whole. Answers `list` itself, ready only once whole.
 */
export function useWhole<R>(list: PagedHold<R>): PagedHold<R> {
	const { run, pending } = useAction();
	const ready = list.kind === "ready" ? list : undefined;
	useEffect(() => {
		// One page at a time: the next once the last is in (`more` answers when its rows are).
		if (ready?.moreAfter && !pending) void run((ctx) => ready.more(ctx));
	}, [ready, pending, run]);
	return ready?.moreAfter ? LOADING : list;
}

const LOADING = { kind: "loading" } as const;
