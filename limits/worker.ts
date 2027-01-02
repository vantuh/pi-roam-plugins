// On a session's worker: asks Anthropic and OpenCode Go with the logins Pi gives the session's agents for a request
// (`authorize`, their Use tick). Reads the windows when the server says a reading is due, and spends a limit reset an
// owner confirmed (`PiLogin`). A token goes to its provider alone and stays in this worker; only the outcome is reported.

import { type Context, defineFacet, type Reference, reportError } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { hold } from "@earendil-works/pi-roam/v1/worker";
import { type InterfaceHeld, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { PiLogin, type WaitingSpend } from "./own.ts";
import { ANTHROPIC, readAnthropic, spendAnthropicReset } from "./providers/anthropic.ts";
import { type Auth, tried } from "./providers/common.ts";
import { OPENCODE, readOpencodeGo } from "./providers/opencode-go.ts";

/** How often a worker asks whether a reading is due (the server spaces them, for all workers together). */
const LOOK_MS = 60_000;
const READ_TIMEOUT_MS = 20_000;
const SPEND_TIMEOUT_MS = 30_000;

/** What a login of Pi's reads: its provider, how it has to be signed in, and the one address it may be sent to. */
const BY_LOGIN = {
	// Usage limits belong to a subscription: an API key has none.
	anthropic: { id: "anthropic", method: "oauth", origin: ANTHROPIC, read: readAnthropic },
	opencode: { id: "opencode-go", method: "api_key", origin: OPENCODE, read: readOpencodeGo },
} as const;
type Reader = (typeof BY_LOGIN)[keyof typeof BY_LOGIN];

type Held = InterfaceHeld<typeof ModelProvider>;
type Server = Reference<typeof PiLogin>;

export default defineFacet((_host, self) => {
	let held: readonly Held[] = [];
	thingHarness(self, ModelProvider, (things) => {
		held = things;
		return {
			effect: async (_harness, context) => {
				const server = hold(PiLogin, {}, context);
				let failed = false;
				const look = async () => {
					try {
						for (const reader of Object.values(BY_LOGIN)) {
							// Nearest last: the login the agents get first.
							const login = held.findLast((each) => usable(each, reader));
							if (login !== undefined && (await server.due({ id: reader.id }, context)))
								await report(server, reader, login, context);
						}
						failed = false;
					} catch (error) {
						// Once until it works again: the last reading stays, with its age.
						if (failed || context.abortSignal?.aborted === true) return;
						failed = true;
						reportError("limits: reporting the limits", error, context);
					}
				};
				// Neither is awaited: the agent's work never waits for this.
				void look();
				followSpends(server, () => held, context).catch((error: unknown) => {
					if (context.abortSignal?.aborted !== true) reportError("limits: following limit resets", error, context);
				});
				const timer = setInterval(look, LOOK_MS);
				timer.unref();
				context.abortSignal?.addEventListener("abort", () => clearInterval(timer), { once: true });
			},
		};
	});
});

/** Whether the agents may use the login, it works, and `reader` reads with it. */
function usable({ granted, ref }: Held, reader: Reader): boolean {
	const { providerType, method, status } = ref.info.value;
	return granted.has("use") && providerType === reader.id && method === reader.method && status === "signedIn";
}

/** The login's auth for one request; refused for another address (a gateway's): it isn't the provider's to see. */
async function authOf({ ref }: Held, { origin }: Reader, context: Context): Promise<Auth> {
	if (ref.authorize === undefined) throw new Error("Pi's login is not given with Use");
	const { auth } = await ref.authorize({}, context).catch((error: unknown) => {
		// Pi's words name the login by its id: for the log, not for the card.
		if (context.abortSignal?.aborted !== true) reportError("limits: using Pi's login", error, context);
		throw new Error("Pi's login can't be used now. Look at it in Pi's Settings");
	});
	if (auth.baseUrl !== undefined && new URL(auth.baseUrl).origin !== origin)
		throw new Error("Pi's login is for another address");
	return auth;
}

function within(ms: number, { abortSignal }: Context): AbortSignal {
	const timeout = AbortSignal.timeout(ms);
	return abortSignal === undefined ? timeout : AbortSignal.any([abortSignal, timeout]);
}

async function report(server: Server, reader: Reader, login: Held, context: Context): Promise<void> {
	const usage = await tried(reader.id, async () =>
		reader.read(await authOf(login, reader, context), within(READ_TIMEOUT_MS, context)),
	);
	if (usage !== undefined) await server.report({ ...usage, login: login.thing }, context);
}

async function followSpends(server: Server, held: () => readonly Held[], context: Context): Promise<void> {
	const { anthropic } = BY_LOGIN;
	const spendOne = async (waiting: WaitingSpend) => {
		if (waiting === null) return;
		// The very login whose grant was shown: another session's may be another account's.
		const login = held().find((each) => each.thing === waiting.login && usable(each, anthropic));
		if (login === undefined) return;
		const grant = await server.takeSpend({ id: waiting.id }, context);
		if (grant === null) return;
		let error: string | undefined;
		try {
			await spendAnthropicReset(await authOf(login, anthropic, context), within(SPEND_TIMEOUT_MS, context), grant);
		} catch (thrown) {
			error = thrown instanceof Error ? thrown.message : String(thrown);
		}
		// Spent or not, the figures may have changed: new ones first, so the page reads them with the outcome.
		await report(server, anthropic, login, context).catch(() => undefined);
		await server.endSpend({ id: waiting.id, ...(error === undefined ? {} : { error }) }, context);
	};
	const each = (waiting: WaitingSpend) =>
		spendOne(waiting).catch((error: unknown) => {
			if (context.abortSignal?.aborted !== true) reportError("limits: a limit reset", error, context);
		});
	const watch = await server.spend.watch(context);
	void each(watch.value);
	watch.start(async (call) => {
		if (call.kind === "value") await each(call.value);
	});
}
