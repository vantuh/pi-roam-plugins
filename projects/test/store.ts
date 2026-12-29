// A store file opened by one facet alone, for a test that writes with an old version of a table and reads with today's.

import assert from "node:assert/strict";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	type Facet,
	type Host,
	openStore,
	type PiRoamPrincipal,
	Server,
	sqliteBackend,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";

/** A host on the store file at `path` with `facet` alone, for `work`. */
export async function onStore(
	path: string,
	facet: Facet<PiRoamPrincipal>,
	work: (host: Host<PiRoamPrincipal>) => Promise<unknown>,
): Promise<void> {
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context);
	const host = createHost<PiRoamPrincipal>({
		address: Server(),
		principal: { kind: "server" },
		principalKey: callerKey,
		store,
		onError: (error) => assert.fail(error.kind),
	});
	try {
		await host.load([{ name: "plugin", facet }], context);
		await work(host);
	} finally {
		await host.close(context);
		await store.close(context);
	}
}
