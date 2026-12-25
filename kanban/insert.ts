// Words put into a text field at its caret, as if typed.

/** The part of an input or a text area this uses. */
type Field = Pick<HTMLInputElement, "value" | "selectionStart" | "selectionEnd" | "setRangeText" | "dispatchEvent">;

/** Puts `text` in place of `field`'s selection, a space between it and the words around; React hears it as typing. */
export function insertAtCaret(field: Field, text: string): void {
	const { value } = field;
	const from = field.selectionStart ?? value.length;
	const to = field.selectionEnd ?? from;
	const before = /\S$/.test(value.slice(0, from)) ? " " : "";
	const after = /^\S/.test(value.slice(to)) ? " " : "";
	field.setRangeText(before + text + after, from, to, "end");
	field.dispatchEvent(new Event("input", { bubbles: true }));
}
