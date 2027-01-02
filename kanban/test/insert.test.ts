// Dictated words put into a field at its caret.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { insertAtCaret } from "../task/insert.ts";

/** A field holding `value`, the selection from `start` to `end`; what it holds after `text` is put in. */
function inserted(value: string, start: number, end: number, text: string): { value: string; events: string[] } {
	const events: string[] = [];
	const field = {
		value,
		selectionStart: start,
		selectionEnd: end,
		setRangeText(words: string, from = 0, to = 0) {
			field.value = field.value.slice(0, from) + words + field.value.slice(to);
		},
		dispatchEvent(event: Event) {
			events.push(event.type);
			return true;
		},
	};
	insertAtCaret(field, text);
	return { value: field.value, events };
}

describe("dictated words", () => {
	it("go in at the caret, told as typing", () => {
		assert.deepEqual(inserted("", 0, 0, "Fix login"), { value: "Fix login", events: ["input"] });
	});
	it("get a space where they touch other words, none where one is there", () => {
		assert.equal(inserted("one three", 3, 3, "two").value, "one two three");
		assert.equal(inserted("onethree", 3, 3, "two").value, "one two three");
		assert.equal(inserted("line\n", 5, 5, "next").value, "line\nnext");
	});
	it("replace the selection", () => {
		assert.equal(inserted("one bad three", 4, 7, "two").value, "one two three");
	});
});
