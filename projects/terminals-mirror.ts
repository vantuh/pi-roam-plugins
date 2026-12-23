// The terminals plugin's `MachineTerminals`, declared again here word for word: the built-in keeps it in its own
// `own.ts`, no public contract, and a hold needs the declaration (Chord checks its fingerprint, so a copy that drifts
// from the built-in fails the hold, never reads wrong). Read only: this Pi's kept terminals on one machine, with the
// session each belongs to. Check it against `plugins/terminals/own.ts` after a Pi Roam update.

import {
	bool,
	EpochMs,
	FolderPath,
	int,
	listOf,
	lit,
	method,
	nul,
	obj,
	opt,
	plugin,
	Server,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";

const terminalsPlugin = plugin("pi.terminals");

const KeptId = str({ min: 1, max: 200 });

const KeptOwnerRow = union([
	obj({ kind: lit("session"), session: SessionId, live: bool() }),
	obj({ kind: lit("lost") }),
]);

const MachineTerminalRow = obj({
	kept: KeptId,
	owner: KeptOwnerRow,
	number: opt(int({ min: 1 })),
	name: str(),
	folder: opt(FolderPath),
	startedAt: EpochMs,
	exitCode: union([int(), nul()]),
});

/** A kept terminal as a machine's Settings lists it. */
export type MachineTerminalRow = Static<typeof MachineTerminalRow>;

/** This Pi's kept terminals on one machine, for a person with Use on it at `workspace`. */
export const MachineTerminals = terminalsPlugin.remote("machine-terminals", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { terminals: listOf(MachineTerminalRow) },
	methods: {
		kill: method(obj({ kept: KeptId })),
	},
});
