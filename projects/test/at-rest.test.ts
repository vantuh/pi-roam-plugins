// When something may change its height in a chat: not under a moving finger or while a flick glides, unless it stands below
// the list's upper edge. The page's elements are stand-ins, as only their events and places matter.

import assert from "node:assert/strict";
import { beforeEach, it, type TestContext } from "node:test";
import { watchRest } from "../at-rest.ts";

const list = Object.assign(new EventTarget(), { onscrollend: null, getBoundingClientRect: () => ({ top: 100 }) });
const at = (top: number) => ({ closest: () => list, getBoundingClientRect: () => ({ top }) }) as unknown as Element;
const heard = (type: string, touches = 0) =>
	list.dispatchEvent(Object.assign(new Event(type), { touches: { length: touches } }));

let changed = 0;
const change = () => void changed++;
beforeEach(() => {
	changed = 0;
});
const clock = (t: TestContext) => t.mock.timers.enable({ apis: ["setTimeout"] });

it("changes at once in a list that stands still", () => {
	const rest = watchRest(at(0));
	rest.when(change);
	assert.equal(changed, 1);
	rest.stop();
});

it("waits for the finger to lift and the glide to end", (t) => {
	clock(t);
	const rest = watchRest(at(0));
	heard("touchstart", 1);
	rest.when(change);
	t.mock.timers.tick(1000);
	heard("scroll");
	heard("touchend");
	t.mock.timers.tick(1000);
	// A finger that holds the glide still: no event of its own, and no scroll.
	assert.equal(changed, 0);
	heard("scrollend");
	t.mock.timers.tick(149);
	assert.equal(changed, 0);
	t.mock.timers.tick(1);
	assert.equal(changed, 1);
	rest.stop();
});

it("changes at once what stands below the list's edge, and nothing after its stop", (t) => {
	clock(t);
	const [below, above] = [watchRest(at(100)), watchRest(at(99))];
	heard("scroll");
	below.when(change);
	assert.equal(changed, 1);
	above.when(change);
	above.stop();
	below.stop();
	t.mock.timers.tick(10_000);
	assert.equal(changed, 1);
});
