// Every component our plugins give Pi Roam stands in a net, by their sources: Pi Roam's own, or `guarded` or `wrapPart`
// (`../wrap.tsx`). What the net does is in `throws.test.ts`.

import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../../", import.meta.url));

/** Our nets, what stands in one of Pi Roam's, and a command, which draws nothing. */
const NETS = /\b(?:guarded|wrapPart|pageHold|preferenceView|preferenceSection|appView|command)\(/;

/** The components a plugin's `web.tsx` hands over as they are: made in it, or in a `.tsx` beside it. */
function naked(source: string): string[] {
	const made = [
		...source.matchAll(/^(?:export )?(?:function ([A-Z]\w*)|const ([A-Z]\w*)[^=\n]* = (?:memo|forwardRef)?\()/gm),
	].map(([, name, other]) => name ?? other);
	const imported = [...source.matchAll(/^import \{([^}]*)\} from "\.[^"]*\.tsx";/gm)].flatMap(([, names = ""]) =>
		names.split(",").map((name) => name.trim()),
	);
	const components = new Set([...made, ...imported]);
	const facet = source.search(/\bdefineFacet\((?!\))/);
	let given = source.slice(facet, endOf(source, source.indexOf("(", facet)));
	for (let at = given.search(NETS); at >= 0; at = given.search(NETS))
		given = given.slice(0, at) + given.slice(endOf(given, given.indexOf("(", at)));
	return (given.match(/\b[A-Z]\w*/g) ?? []).filter((name) => components.has(name));
}

/** Where the bracket opened at `from` is closed. */
function endOf(text: string, from: number): number {
	let open = 0;
	for (let at = from; at < text.length; at++) {
		if (text[at] === "(") open++;
		else if (text[at] === ")" && --open === 0) return at + 1;
	}
	throw new Error("a bracket stays open");
}

it("gives Pi Roam no component without a net", () => {
	const pages = globSync("*/web.tsx", { cwd: REPOSITORY });
	assert.ok(pages.length > 10);
	const found = pages.map((page) => [page, naked(readFileSync(`${REPOSITORY}${page}`, "utf8"))] as const);
	assert.deepEqual(
		found.filter(([, names]) => names.length > 0),
		[],
	);
});

it("tells one that has none", () => {
	const page = (given: string) =>
		`import { Rings } from "./rings.tsx";\nexport default defineFacet((_host, self) => {\n${given}\n});\nfunction Speed() {}\nconst Rate = memo(function Rate() {});\nconst Meter = () => null;\n`;
	assert.deepEqual(naked(page(`composerPart(self, { slot: "footer", component: Speed });`)), ["Speed"]);
	for (const name of ["Rate", "Meter"])
		assert.deepEqual(naked(page(`composerPart(self, { component: ${name} });`)), [name]);
	assert.deepEqual(naked(page(`self.contribute(CodingRailSections, [{ order: 1, component: Rings }]);`)), ["Rings"]);
	assert.deepEqual(
		naked(page(`composerPart(self, { component: guarded("speed", Speed) }); pageHold(self, Rings);`)),
		[],
	);
});
