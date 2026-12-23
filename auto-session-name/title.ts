// The title's text work, ported from pi-durable-agent's `auto-session-name` (`server/lib.ts`): the bounded transcript
// the title model reads, the parse of its answer, and the name Pi Roam gives a session from its first message.

const MAX_TITLE_LENGTH = 80;

// User turns carry the goal; older replies need less detail. Tools add cost without naming the goal.
const USER_CHARS = 800;
const ASSISTANT_CHARS = 300;
const LAST_ASSISTANT_CHARS = 600;
// Keep naming cost bounded regardless of session length.
const TRANSCRIPT_CHARS = 6000;
// Reserve the opening goal so routine follow-ups do not displace it.
const TRANSCRIPT_HEAD_CHARS = Math.round(TRANSCRIPT_CHARS * 0.4);

const ELISION = "[…]";

/** One turn of the transcript: a person's said text or an assistant's text. */
export type Turn = { readonly role: "user" | "assistant"; readonly text: string };

/** Truncates by code point so a clip never splits a surrogate pair. */
function clip(text: string, max: number): string {
	const characters = Array.from(text);
	return characters.length <= max ? text : `${characters.slice(0, max).join("")}…`;
}

/** Keeps both ends of a long session and drops its middle: cost and latency then stop tracking its length. */
function boundTranscript(lines: readonly string[]): string {
	const joined = lines.join("\n\n");
	if (joined.length <= TRANSCRIPT_CHARS || lines.length < 2) return joined;

	const head: string[] = [];
	let used = ELISION.length + 4;
	let next = 0;
	// The first line always survives, however long the session is.
	for (; next < lines.length; next += 1) {
		const line = lines[next] ?? "";
		const size = used + line.length + 2;
		if (head.length > 0 && size > TRANSCRIPT_HEAD_CHARS) break;
		head.push(line);
		used = size;
	}

	const tail: string[] = [];
	for (let index = lines.length - 1; index >= next; index -= 1) {
		const line = lines[index] ?? "";
		const size = used + line.length + 2;
		if (size > TRANSCRIPT_CHARS) break;
		tail.unshift(line);
		used = size;
	}

	if (next + tail.length >= lines.length) return joined;
	return [...head, ELISION, ...tail].join("\n\n");
}

/** Flattens the turns into the plain-text transcript the title model reads. */
export function buildTitleTranscript(turns: readonly Turn[]): string {
	const kept = turns.map((turn) => ({ ...turn, text: turn.text.trim() })).filter((turn) => turn.text !== "");
	const last = kept.findLast((turn) => turn.role === "assistant");
	return boundTranscript(
		kept.map((turn) =>
			turn.role === "user"
				? `User: ${clip(turn.text, USER_CHARS)}`
				: `Assistant: ${clip(turn.text, turn === last ? LAST_ASSISTANT_CHARS : ASSISTANT_CHARS)}`,
		),
	);
}

/** Removes the one outer quote pair a chatty model may have wrapped the title in. */
function stripWrappingQuotes(value: string): string {
	const pairs: ReadonlyArray<readonly [string, string]> = [
		['"', '"'],
		["'", "'"],
		["`", "`"],
		["\u201c", "\u201d"],
		["\u300c", "\u300d"],
		["\u300e", "\u300f"],
	];
	for (const [start, end] of pairs) {
		if (value.startsWith(start) && value.endsWith(end) && value.length > 2)
			return value.slice(start.length, -end.length).trim();
	}
	return value;
}

/** Converges the model's free text into a single-line session name, or throws. */
export function parseGeneratedSessionTitle(raw: string): string {
	let value = raw.trim();
	const fenced = value.match(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i);
	if (fenced) value = (fenced[1] ?? "").trim();

	if (value.startsWith("{")) {
		const parsed: unknown = JSON.parse(value);
		const title: unknown = typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "title") : undefined;
		if (typeof title !== "string") throw new Error("The model did not return a usable session title");
		value = title.trim();
	}

	value = value.split(/\r?\n/, 1)[0] ?? "";
	value = value.replace(/^(?:session\s+title|title|标题|назва|заголовок)\s*[:：-]\s*/i, "");
	value = stripWrappingQuotes(value).replace(/\s+/g, " ").trim();
	value = value.replace(/[。.!]+$/u, "").trim();

	if (!/[\p{L}\p{N}]/u.test(value)) throw new Error("The model did not return a usable session title");

	const characters = Array.from(value);
	if (characters.length > MAX_TITLE_LENGTH) value = characters.slice(0, MAX_TITLE_LENGTH).join("").trim();
	return value;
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
