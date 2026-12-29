// The mic on a machine without a speech model, in a browser: a press offers the models instead of recording.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, openPage, owner, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../attention/test/repository.ts";

const MIC = "[data-composer-field] [data-vantuh-dictation]";
const SHEET = "[data-vantuh-dictation-models]";

it("offers the models to download instead of recording", { skip: BROWSER_SKIP }, async () => {
	const home = mkdtempSync(join(tmpdir(), "vantuh-dictation-test-"));
	process.env.HOME = home;
	// It takes the download from read-aloud.
	const repository = await repositoryOf(["dictation", "read-aloud"]);
	const p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
	try {
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const session = await things.makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: {}, by },
			context,
		);
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		await p.browser.settled(`${MIC} button`);
		await p.browser.click(`${MIC} button`);
		await p.browser.settled(SHEET);
		assert.match(
			await p.browser.text(SHEET),
			/Parakeet Ultra[\s\S]*Download 740 MB[\s\S]*Whisper[\s\S]*Download 886 MB/,
		);
		assert.equal(await p.browser.evaluate(`document.querySelector('${MIC}').dataset.vantuhDictation`), "idle");
		assert.deepEqual(p.browser.errors, []);
	} finally {
		await p.close(context);
		await repository.remove();
		rmSync(home, { recursive: true, force: true });
	}
});
