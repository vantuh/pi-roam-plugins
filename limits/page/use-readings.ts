// The page's readings, for the look that is shown: read as it shows and every minute.
// The server answers from memory and asks Kiro less often, so a session's new reading shows soon and costs nothing.

import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useState } from "react";
import { Limits } from "../contract.ts";
import { keep, kept, withKept } from "./kept.ts";

const REFRESH_MS = 60_000;
const NO_READ = [] as const;

export function useReadings() {
	const hold = useHeld(Limits, {}, NO_READ);
	/** None for who isn't an owner. */
	const limits = hold.kind === "ready" ? hold.held.plain : undefined;
	const [providers, setProviders] = useState(() => kept().providers);
	const { overlap, pending, error } = useAction(limits);
	const read = useCallback(
		(fresh: boolean) => {
			if (limits === undefined) return;
			void overlap((ctx) => limits.read(fresh ? { fresh } : {}, ctx)).then((answer) => {
				if (answer.kind !== "done") return;
				const next = withKept(answer.value.providers, kept().providers ?? [], Date.now());
				setProviders(next);
				keep({ providers: next });
			});
		},
		[limits, overlap],
	);
	useEffect(() => {
		read(false);
		const timer = setInterval(() => read(false), REFRESH_MS);
		return () => clearInterval(timer);
	}, [read]);
	const refresh = useCallback(() => read(true), [read]);
	return { limits, providers, refresh, pending, error };
}

/** The time, a step a minute. */
export function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}
