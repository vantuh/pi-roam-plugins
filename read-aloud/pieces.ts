// An answer's Markdown as what is worth hearing of it, in pieces the speech server says one by one: whole sentences of
// one language each. Code blocks, tables and Markdown's signs are left out; a link is read by its words, a bare address
// as "link". After Ultimate's `aloud` (`speech.ts`) and pi-roam-voice's `voice/speech-text.ts`.

import { PIECE_MAX, type SpokenLanguage } from "./contract.ts";

/** A text to say and the language it is in. */
export type Piece = { readonly text: string; readonly language: SpokenLanguage };

/** Sentences go together up to this length: fewer requests, and the first is still said at once. */
const TOGETHER = 240;

/** Stands for a bare address until its sentence's language is known. */
const ADDRESS = "\uE000";
const ADDRESS_WORD: Readonly<Record<SpokenLanguage, string>> = { uk: "посилання", en: "link" };

/** A sentence's end: its punctuation, closing quotes and brackets, then a space (so "package.json" is no end). */
const SENTENCE_END = /(?<=[.!?…]["'»”)\]]*)\s+/u;

/** The answer's words, a line for each of its lines. */
function spoken(markdown: string): string {
	return (
		markdown
			// Code blocks, an unclosed one to the end.
			.replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(^[ \t]*\1[^\n]*$|$(?![\s\S]))/gm, "")
			.replace(/^[ \t]*\|.*$/gm, "")
			.replace(/^[ \t]*[-*_=]{3,}[ \t]*$/gm, "")
			.replace(/<!--[\s\S]*?-->/g, "")
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/<https?:\/\/[^>]+>|https?:\/\/[^\s)]+[^\s).,!?:;]/g, ADDRESS)
			.replace(/`([^`\n]*)`/g, "$1")
			.replace(/^[ \t]*(?:>[ \t]?)*(?:#{1,6}[ \t]+|(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/gm, "")
			.replace(/(\*\*|__|\*|~~)(?=\S)(.+?)(?<=\S)\1/g, "$2")
			.replace(/[*#`|]+/g, " ")
	);
}

/** Whether there is anything to say in `text`. */
const sayable = (text: string) => /[\p{L}\p{N}\uE000]/u.test(text);

/** The language of `sentence` by its letters: any Cyrillic one makes it Ukrainian; none at all, `before`'s. */
function languageOf(sentence: string, before: SpokenLanguage): SpokenLanguage {
	if (/\p{Script=Cyrillic}/u.test(sentence)) return "uk";
	return /\p{L}/u.test(sentence) ? "en" : before;
}

/** `sentence` in parts no longer than a piece may be, cut at spaces where there are any. */
function parts(sentence: string): string[] {
	const found: string[] = [];
	let rest = sentence;
	while (rest.length > PIECE_MAX) {
		const space = rest.lastIndexOf(" ", PIECE_MAX);
		const at = space > 0 ? space : PIECE_MAX;
		found.push(rest.slice(0, at).trim());
		rest = rest.slice(at).trim();
	}
	return [...found, rest];
}

/** The answer in pieces, in order; `language` is every piece's, or `auto`: each sentence's own. */
export function piecesOf(markdown: string, language: SpokenLanguage | "auto"): Piece[] {
	const pieces: Piece[] = [];
	// What a sentence without letters before any other is said in: the answer's language.
	let before: SpokenLanguage = language === "auto" ? languageOf(markdown, "en") : language;
	for (const line of spoken(markdown).split("\n")) {
		const words = line.replace(/\s+/g, " ").trim();
		if (!sayable(words)) continue;
		// A heading or a list's item ends as a sentence does, or it would run into the next line.
		const ended = /[.!?…:;,]["'»”)\]]*$/u.test(words) ? words : `${words}.`;
		for (const sentence of ended.split(SENTENCE_END)) {
			if (!sayable(sentence)) continue;
			const said = language === "auto" ? languageOf(sentence, before) : language;
			before = said;
			for (const text of parts(sentence.replaceAll(ADDRESS, ADDRESS_WORD[said]))) {
				const last = pieces.at(-1);
				if (last?.language === said && last.text.length + 1 + text.length <= TOGETHER)
					pieces[pieces.length - 1] = { text: `${last.text} ${text}`, language: said };
				else pieces.push({ text, language: said });
			}
		}
	}
	return pieces;
}
