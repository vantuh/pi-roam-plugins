// What dictation gives the page: a mic beside Send in every composer, the same mic (`mic.tsx`) for other plugins' fields
// (`DictationMic`), and its rows in "Your settings". Only the Pi's owners see a mic: `Dictation` admits nobody else.

import { Composer } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, defineFacet, reportError, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import { guarded } from "../projects/wrap.tsx";
import { AutoSend, ChosenModel, SpokenLanguage } from "./contract.ts";
import { DictationMic } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { Mic } from "./mic.tsx";
import { dictationPlugin } from "./plugin.ts";
import { AutoSendRow, LanguageRow, ModelRow } from "./settings.tsx";
import { endPlace } from "./takes.ts";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "controls",
		part: dictationPlugin.id("mic"),
		component: guarded("dictation: mic", ComposerMic),
	});
	self.contribute(Components, [componentOf(DictationMic, guarded("dictation: mic beside a field", Mic))]);
	const group = messages.message("group");
	preferenceView(self, {
		preference: SpokenLanguage,
		title: messages.message("language"),
		group,
		description: messages.message("languageLine"),
		component: LanguageRow,
	});
	preferenceView(self, {
		preference: ChosenModel,
		title: messages.message("model"),
		group,
		description: messages.message("modelLine"),
		component: ModelRow,
	});
	preferenceView(self, {
		preference: AutoSend,
		title: messages.message("autoSend"),
		group,
		description: messages.message("autoSendLine"),
		component: AutoSendRow,
	});
	self.contribute(Translations, messages.translations);
});

/** The new chat's composer that was emptied last, as its message goes, and when: the chat made of it takes what waits. */
let sent: { readonly from: string; readonly at: number } | undefined;
/** How far the clocks of this device and the server may be apart. */
const CLOCKS_APART_MS = 10_000;
/** When a workspace was made: Pi's ids are UUIDs of version 7, which begin with the time. */
const madeAt = (workspace: string) => Number.parseInt(workspace.replace("-", "").slice(0, 12), 16);

/** The mic beside Send, which also sends what it wrote, and takes what waits for a new chat to the chat made of it. */
function ComposerMic({ where, insert, focus }: ComposerButtonProps) {
	const actions = Composer.useActions();
	const send = (mic: HTMLElement) => {
		// While the agent works, the send-modes plugin's button stands for Send: pressed, it sends as the person picked.
		const modes = mic
			.closest("[data-composer-field]")
			?.querySelector<HTMLButtonElement>("[data-vantuh-send-modes] > button");
		if (modes) modes.click();
		else actions.submit();
	};
	// A new chat's composer stays where the page put it, whatever project is picked in it.
	const [start] = useState(`start ${where.workspace}`);
	const { session, workspace, conversation = "" } = where;
	const place = session === undefined ? start : `chat ${workspace} ${conversation}`;
	const { empty } = Composer.useStatus();
	const wasEmpty = useRef(empty);
	useEffect(() => {
		if (session !== undefined) return;
		if (empty !== wasEmpty.current) sent = empty ? { from: start, at: Date.now() } : undefined;
		wasEmpty.current = empty;
	}, [session, start, empty]);
	useEffect(() => {
		if (session === undefined) return;
		if (sent !== undefined && madeAt(workspace) > sent.at - CLOCKS_APART_MS)
			void endPlace(sent.from, place).catch((error) =>
				reportError("dictation: a new chat", error, BACKGROUND_CONTEXT),
			);
		sent = undefined;
	}, [session, workspace, place]);
	return <Mic focus={focus} insert={insert} place={place} send={send} />;
}
