// What other plugins' pages use of dictation: `DictationMic`, the mic to put beside a text field of theirs. A token, so
// recording, the model and the preferences stay here: the page draws this plugin's mic wherever the token stands.

import { plugin } from "@earendil-works/pi-roam/v1/web";

const dictationWeb = plugin("vantuh.dictation");

/**
 * What a mic does with its field: put the words in at the caret, and give it the keyboard back. `place` names the field
 * for good: a recording whose words didn't come yet waits in the browser for the mic of its own place.
 */
export type DictationMicProps = {
	readonly place: string;
	readonly insert: (text: string) => void;
	readonly focus: () => void;
};

/** The mic; nothing where this plugin is off, or for anyone but an owner. */
export const DictationMic = dictationWeb.component<DictationMicProps>("mic");
