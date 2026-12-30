// A session's terminals as Pi Roam's terminals plugin serves them: the only place that says who opened a terminal and how
// its program ended. That plugin keeps its declaration to itself (its `own.ts`), so this is a copy, and Chord takes it
// only while it is the same in every member, also those not used here. Once Pi Roam changes its own, there are no rows
// here, and a terminal that ended just stays open: compare the two files then.

import {
	bool,
	Caller,
	EpochMs,
	int,
	listOf,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	plugin,
	Server,
	SessionId,
	type Static,
	str,
	TypedPath,
	union,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Location } from "@earendil-works/pi-roam/v1/harness";
import { TerminalId } from "@earendil-works/pi-roam/v1/terminals";
import { useHeld } from "@earendil-works/pi-roam/v1/web";

const SIZE = { cols: int({ min: 1, max: 1000 }), rows: int({ min: 1, max: 1000 }) };
const COLOR = int({ min: 0, max: 0xffffff });
const Name = str({ min: 1, max: 60, pattern: "^[^\\n\\r]+$" });

const TerminalRow = obj({
	terminal: TerminalId,
	number: int({ min: 1 }),
	name: str(),
	location: Location,
	opener: Caller,
	openedAt: EpochMs,
	run: union([
		obj({ kind: lit("running") }),
		obj({ kind: lit("ended"), at: EpochMs, exitCode: union([int(), nul()]) }),
	]),
});
export type TerminalRow = Static<typeof TerminalRow>;

export const Terminals = plugin("pi.terminals").remote("terminals", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		terminals: listOf(TerminalRow),
		screens: listOf(obj({ terminal: TerminalId, title: str(), reachable: bool(), outputAt: EpochMs })),
	},
	methods: {
		open: method(
			obj({
				at: obj({ machine: MachineId, folder: opt(TypedPath) }),
				name: opt(Name),
				size: obj(SIZE),
				scheme: opt(oneOf("light", "dark")),
			}),
			obj({ terminal: TerminalId }),
		),
		attach: method(obj({ terminal: TerminalId }), obj({ url: str() })),
		close: method(
			obj({ terminal: TerminalId, force: opt(bool()) }),
			union([obj({ kind: lit("closed") }), obj({ kind: lit("busy"), program: str() })]),
		),
		rename: method(obj({ terminal: TerminalId, name: union([Name, lit("")]) })),
		resize: method(
			obj({
				terminal: TerminalId,
				...SIZE,
				by: union([obj({ kind: lit("drive"), drive: int({ min: 1 }) }), obj({ kind: lit("fit") })]),
			}),
		),
		theme: method(obj({ terminal: TerminalId, foreground: COLOR, background: COLOR })),
	},
});

const READ = ["terminals"] as const;

/** Session `session`'s terminals, oldest first; none while they aren't known. */
export function useTerminals(session: SessionId): readonly TerminalRow[] | undefined {
	const hold = useHeld(Terminals, { session }, READ);
	return hold.kind === "ready" ? hold.held.data.terminals.rows : undefined;
}
