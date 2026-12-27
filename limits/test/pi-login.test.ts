import assert from "node:assert/strict";
import { it } from "node:test";
import { signInProblem } from "../pi-auth.ts";

it("tells a refused refresh in a line, without the provider's answer", () => {
	const refused = new Error(
		'OAuth refresh failed; body={"error": "invalid_grant"}; stack=Error: at postJson (file:///x)',
	);
	assert.match(signInProblem(refused).message, /expired.*\/login/);
	const offline = signInProblem(new Error("OAuth refresh failed: fetch failed; stack=secret"));
	assert.doesNotMatch(offline.message, /expired|stack|secret/);
});
