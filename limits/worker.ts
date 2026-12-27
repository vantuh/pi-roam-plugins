// On a session's worker: asks Anthropic with the login Pi Roam gives the session's agents for a request (`authorize`,
// their Use tick). Reads the windows when the server says a reading is due, and spends a limit reset an owner confirmed
// (`PiLogin`). The token goes to Anthropic alone and stays in this worker; only the outcome is reported.

import { type Context, defineFacet, type Reference, reportError } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { hold } from "@earendil-works/pi-roam/v1/worker";
import { type InterfaceHeld, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { PiLogin, type WaitingSpend } from "./own.ts";
import { ANTHROPIC, type Auth, readAnthropic, spendAnthropicReset } from "./readers.ts";

/** How often a worker asks whether a reading is due (the server spaces them, for all workers together). */
const LOOK_MS = 60_000;
const READ_TIMEOUT_MS = 20_000;
const SPEND_TIMEOUT_MS = 30_000;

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
						// Nearest last: the login the agents get first.
						const login = held.findLast(usable);
						if (login !== undefined && (await server.due({}, context))) await report(server, login, context);
						failed = false;
					} catch (error) {
						// Once until it works again: the last reading stays, with its age.
						if (failed || context.abortSignal?.aborted === true) return;
						failed = true;
						reportError("limits: Anthropic's limits with Pi's login", error, context);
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

/** Whether the agents may use `held`, and it is a working Anthropic subscription. */
function usable({ granted, ref }: Held): boolean {
	const { providerType, method, status } = ref.info.value;
	return granted.has("use") && providerType === "anthropic" && method === "oauth" && status === "signedIn";
}

/** `login`'s auth for one request; refused for another address (a gateway's): it isn't Anthropic's to see. */
async function authOf({ ref }: Held, context: Context): Promise<Auth> {
	if (ref.authorize === undefined) throw new Error("Pi's login is not given with Use");
	const { auth } = await ref.authorize({}, context);
	if (auth.baseUrl !== undefined && new URL(auth.baseUrl).origin !== ANTHROPIC)
		throw new Error("Pi's login is for another address");
	return auth;
}

function within(ms: number, { abortSignal }: Context): AbortSignal {
	const timeout = AbortSignal.timeout(ms);
	return abortSignal === undefined ? timeout : AbortSignal.any([abortSignal, timeout]);
}

async function report(server: Server, login: Held, context: Context): Promise<void> {
	const auth = await authOf(login, context);
	const usage = await readAnthropic(async () => auth, within(READ_TIMEOUT_MS, context));
	if (usage !== undefined) await server.report({ ...usage, login: login.thing }, context);
}

async function followSpends(server: Server, held: () => readonly Held[], context: Context): Promise<void> {
	const spendOne = async (waiting: WaitingSpend) => {
		if (waiting === null) return;
		// The very login whose grant was shown: another session's may be another account's.
		const login = held().find((each) => each.thing === waiting.login && usable(each));
		if (login === undefined) return;
		const grant = await server.takeSpend({ id: waiting.id }, context);
		if (grant === null) return;
		let error: string | undefined;
		try {
			const auth = await authOf(login, context);
			await spendAnthropicReset(async () => auth, within(SPEND_TIMEOUT_MS, context), grant);
		} catch (thrown) {
			error = thrown instanceof Error ? thrown.message : String(thrown);
		}
		// Spent or not, the figures may have changed: new ones first, so the page reads them with the outcome.
		await report(server, login, context).catch(() => undefined);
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
