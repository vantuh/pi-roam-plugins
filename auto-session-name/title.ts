// The title's text work: what the title model reads, the name out of its answer, and the name Pi Roam gives a session
// from its first message.

const MAX_TITLE_LENGTH = 80;

// The first message carries the goal, the last answer what came of it.
const SAID_CHARS = 800;
const ANSWER_CHARS = 600;

/** Truncates by code point so a clip never splits a surrogate pair. */
function clip(text: string, max: number): string {
	const characters = Array.from(text);
	return characters.length <= max ? text : `${characters.slice(0, max).join("")}…`;
}

/** What the title model reads: the first message and the last answer (`""`: none). */
export function titleTranscript(said: string, answer: string): string {
	const user = `User: ${clip(said.trim(), SAID_CHARS)}`;
	return answer.trim() === "" ? user : `${user}\n\nAssistant: ${clip(answer.trim(), ANSWER_CHARS)}`;
}

/** The model's free text as a one-line name, without a fence, a label, quotes around it or a full stop; or throws. */
export function titleFrom(raw: string): string {
	const text = raw.replace(/```\w*/g, "").trim();
	const value = (text.split(/\r?\n/, 1)[0] ?? "")
		.replace(/^(?:session\s+title|title|назва|заголовок)\s*[:：-]\s*/i, "")
		.replace(/^(["'`“«])(.+)["'`”»]$/, "$2")
		.replace(/\s+/g, " ")
		.replace(/[.!]+$/, "")
		.trim();
	if (!/[\p{L}\p{N}]/u.test(value)) throw new Error("The model did not return a usable session title");
	return Array.from(value).slice(0, MAX_TITLE_LENGTH).join("").trim();
}

/** How many characters a name from a first message keeps (the sessions plugin's `FIRST_MESSAGE_NAME_MAX`). */
const FIRST_MESSAGE_NAME_MAX = 100;

/** The name the sessions plugin gives a session whose first message said `said` (its `nameFrom`, copied). */
export function firstMessageName(said: string): string {
	const words = said.replace(/[\s\p{Cc}]+/gu, " ").trim();
	if (words.length <= FIRST_MESSAGE_NAME_MAX) return words;
	// A high surrogate at the cut would leave half a character.
	const end = /[\uD800-\uDBFF]/.test(words[FIRST_MESSAGE_NAME_MAX - 1]!)
		? FIRST_MESSAGE_NAME_MAX - 1
		: FIRST_MESSAGE_NAME_MAX;
	return words.slice(0, end).trimEnd();
}
