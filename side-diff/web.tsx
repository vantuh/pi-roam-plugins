// The edit tool's card with its Changes side by side (`side-diff.tsx`); its words as pi.tools' own card's.

import { defineFacet, lastName, type MessageData } from "@earendil-works/pi-roam/v1";
import { messages } from "@earendil-works/pi-roam/v1/tools";
import { type CardCall, type Label, type ToolCall, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { guarded, Stopped } from "../projects/wrap.tsx";
import { targetOf } from "./changes.ts";
import { EditDetail } from "./side-diff.tsx";

export default defineFacet((_host, self) => {
	toolCard(self, "edit", {
		describe: (call) => fileLabel(call, "cardEdited", "cardEditedNothing"),
		running: (call) => fileLabel(call, "cardEditing", "cardEditingNothing"),
		description: (call) => failureLine(call) ?? targetOf(call),
		file: targetOf,
		summary: (count, place) => ({ message: messages.message("editedFiles", count, place), count }),
		input: () => null,
		detail: guarded("side-diff", EditDetail, Stopped),
	});
});

/** "Edited README.md", or "Edited a file" for a call naming none. */
function fileLabel(
	call: CardCall,
	verb: "cardEdited" | "cardEditing",
	unnamed: "cardEditedNothing" | "cardEditingNothing",
): Label {
	const path = targetOf(call);
	const name = path === undefined ? undefined : lastName(path) || undefined;
	return name === undefined
		? { kind: "edit", verb: messages.message(unnamed) }
		: { kind: "edit", verb: messages.message(verb, name), object: name };
}

/** A failed call's first line of its output, else of its error diagnostic. */
function failureLine(call: ToolCall): MessageData | string | undefined {
	if (call.status !== "error" && call.status !== "interrupted") return undefined;
	const first = (text: string) =>
		text
			.split("\n")
			.find((line) => line.trim() !== "")
			?.trim();
	return first(call.output) ?? first(call.diagnostics.findLast((each) => each.severity === "error")?.message ?? "");
}
