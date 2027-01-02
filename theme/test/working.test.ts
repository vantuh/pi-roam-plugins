// The sign of a working agent in a browser: the same at a session's row and before a project's count, going round, and
// still with reduced motion. Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, openPage, owner, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

/** Each sign in the sidebar: its width, how many squares it is drawn of, and how far it is turned amid each step. */
const SIGNS = `[...document.querySelectorAll('[data-coding-rail] :is([data-session-mark="working"], [data-vantuh-working])')]
	.filter((each) => each.checkVisibility())
	.map((each) => {
		const { width, backgroundImage } = getComputedStyle(each, "::before");
		const [motion] = each.getAnimations({ subtree: true }).filter(({ effect }) => effect.pseudoElement === "::before");
		motion?.pause();
		const turned = [100, 350, 600, 850].map((time) => {
			if (motion !== undefined) motion.currentTime = time;
			const { a, b } = new DOMMatrix(getComputedStyle(each, "::before").transform);
			return Math.round((Math.atan2(b, a) * 180) / Math.PI);
		});
		motion?.play();
		return [width, backgroundImage.split("linear-gradient").length - 1, ...turned].join(" ");
	})`;

it("draws four squares that go round where an agent works", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	const repository = await repositoryOf(["theme", "projects"]);
	const p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
	try {
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const make = (kind: typeof Project.name | typeof SessionWorkspace.name, name: string, workspace = things.pi) =>
			things.makeWorkspace(
				{ kind, name, workspace, input: kind === Project.name ? { folder: p.server.home } : {}, by },
				context,
			);
		const talk = await make(SessionWorkspace.name, "Talk");
		const inside = await make(SessionWorkspace.name, "Inside", await make(Project.name, "Site"));
		const all = await p.server.host.get(Things, {}, context);
		const summary = { run: "busy", busy: 1, answeredAt: 0 as EpochMs, main: "1" as ConversationKey } as const;
		for (const row of [talk, inside]) {
			const touchedAt = Date.now() as EpochMs;
			await setRowFacts(all, SessionWorkspace, { row, touchedAt, attention: "working", summary }, context);
		}
		await p.open(`/at/w/${talk}?app=${CodingApp}`);
		await p.browser.wait(`${SIGNS}.length === 2`);
		const round = "11px 4 0 90 180 -90";
		assert.deepEqual(await p.browser.evaluate(SIGNS), [round, round]);

		await p.browser.call("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "reduce" }],
		});
		const still = "11px 4 0 0 0 0";
		assert.deepEqual(await p.browser.evaluate(SIGNS), [still, still]);
	} finally {
		await p.close(context);
		await repository.remove();
	}
});
