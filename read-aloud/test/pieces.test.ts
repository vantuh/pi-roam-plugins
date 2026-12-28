// What of an answer is read, and in which language.

import assert from "node:assert/strict";
import { it } from "node:test";
import { PIECE_MAX } from "../contract.ts";
import { piecesOf } from "../pieces.ts";

it("reads the words, without code blocks, tables and Markdown's signs", () => {
	const answer = [
		"## Готово",
		"",
		"Я виправив **помилку** в `package.json`. Дивись [зміни](https://example.com/a) або https://example.com/b.",
		"",
		"```ts",
		"const secret = 1;",
		"```",
		"| a | b |",
		"|---|---|",
		"",
		"- [x] перше",
		"1. друге_слово",
	].join("\n");
	assert.deepEqual(piecesOf(answer, "auto"), [
		{
			text: "Готово. Я виправив помилку в package.json. Дивись зміни або посилання. перше. друге_слово.",
			language: "uk",
		},
	]);
});

it("reads each sentence in its own language, or all in the one picked", () => {
	const answer = "Усі тести пройшли. All tests pass. See https://example.com. 42.";
	assert.deepEqual(piecesOf(answer, "auto"), [
		{ text: "Усі тести пройшли.", language: "uk" },
		{ text: "All tests pass. See link. 42.", language: "en" },
	]);
	assert.deepEqual(
		piecesOf(answer, "uk").map((piece) => piece.language),
		["uk"],
	);
});

it("cuts what is longer than a piece, losing nothing", () => {
	const words = Array.from({ length: 300 }, (_, at) => `слово${at}`).join(" ");
	const pieces = piecesOf(words, "auto");
	assert.ok(pieces.every((piece) => piece.text.length <= PIECE_MAX));
	assert.equal(pieces.map((piece) => piece.text).join(" "), `${words}.`);
});

it("says nothing of an answer that is only code, also when its block never closes", () => {
	assert.deepEqual(piecesOf("```sh\nls\n```", "auto"), []);
	assert.deepEqual(piecesOf("```sh\nls", "auto"), []);
	assert.deepEqual(piecesOf("---\n\n***", "auto"), []);
});
