// Dictation on the page: a mic beside Send in every composer (the owner's: `Dictation` admits only them), and the same
// mic as `DictationMic` for other plugins' fields. A press asks the browser for the microphone, and what it gives late is
// recorded only if the mic still waits; then it records (a rising tone; the model loads meanwhile). A second press, or
// another tab over the chat on a phone, stops it (a falling tone): the take is resampled to 16 kHz mono PCM, sent in parts and transcribed on the
// server, and the words go in at the caret. A composer's mic then sends the message, if the person turned that on
// (`AutoSend`). Without a model on the server's machine a press opens the sheet to download one (`models-sheet.tsx`). A
// failure says why above the mic for a few seconds. "Your settings" gets the language spoken, the model
// and that switch.

import { Composer, IconButton } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	Components,
	componentOf,
	ErrorLine,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { guarded } from "../projects/wrap.tsx";
import { AutoSend, ChosenModel, Dictation, type Language, SpokenLanguage } from "./contract.ts";
import { DictationMic, type DictationMicProps } from "./contract.web.ts";
import styles from "./dictation.module.css";
import { messages } from "./messages.ts";
import { MicIcon } from "./mic-icon.tsx";
import { ModelsSheet } from "./models-sheet.tsx";
import { dictationPlugin } from "./plugin.ts";
import { beep, keepScreenOn, microphone, partsOf, recorderType, supportsRecording, toPcm } from "./record.ts";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "controls",
		part: dictationPlugin.id("mic"),
		component: guarded("dictation: mic", ComposerMic),
	});
	self.contribute(Components, [componentOf(DictationMic, guarded("dictation: mic beside a field", Mic))]);
	preferenceView(self, {
		preference: SpokenLanguage,
		title: messages.message("language"),
		group: messages.message("group"),
		description: messages.message("languageLine"),
		component: LanguageRow,
	});
	preferenceView(self, {
		preference: ChosenModel,
		title: messages.message("model"),
		group: messages.message("group"),
		description: messages.message("modelLine"),
		component: ModelRow,
	});
	preferenceView(self, {
		preference: AutoSend,
		title: messages.message("autoSend"),
		group: messages.message("group"),
		description: messages.message("autoSendLine"),
		component: AutoSendRow,
	});
	self.contribute(Translations, messages.translations);
});

const MODELS = ["models"] as const;

/** A warm-up that answers sooner than this found the model loaded: saying so would only flicker. */
const LOADING_SHOWN_AFTER_MS = 300;
/** How long a failure stays said. */
const NOTICE_MS = 6000;

type Mode = "idle" | "waiting" | "recording" | "transcribing";

/** The composer's mic, which can also send what it wrote. */
function ComposerMic({ insert, focus }: ComposerButtonProps) {
	const actions = Composer.useActions();
	const send = (mic: HTMLElement) => {
		// While the agent works, the send-modes plugin's button stands for Send: pressed, it sends as the person picked.
		const modes = mic
			.closest("[data-composer-field]")
			?.querySelector<HTMLButtonElement>("[data-vantuh-send-modes] > button");
		if (modes) modes.click();
		else actions.submit();
	};
	return <Mic focus={focus} insert={insert} send={send} />;
}

type MicProps = DictationMicProps & {
	/** Sends the message `mic` stands beside; none: the field is no message. */
	readonly send?: (mic: HTMLElement) => void;
};

/** The mic; nothing for anyone but an owner. */
function Mic({ insert, focus, send }: MicProps) {
	const { t } = useMessages(messages);
	const hold = useHeld(Dictation, {}, MODELS);
	const dictation = hold.kind === "ready" ? hold.held.plain : undefined;
	const noModel = hold.kind === "ready" && hold.held.data.models.length === 0;
	const [getting, setGetting] = useState(false);
	const [language] = usePreference(SpokenLanguage);
	const [model] = usePreference(ChosenModel);
	const [autoSend] = usePreference(AutoSend);
	const [mode, setMode] = useState<Mode>("idle");
	const [loading, setLoading] = useState(false);
	const [notice, setNotice] = useState<string | undefined>(undefined);
	const root = useRef<HTMLSpanElement>(null);
	/** The press that may still have the microphone once the browser gives it; none: nobody waits for it any more. */
	const asked = useRef<object | null>(null);
	/** Whether another tab hid the mic since the last press to record: that take isn't sent by itself. */
	const hidden = useRef(false);
	const recorder = useRef<MediaRecorder | null>(null);
	const stream = useRef<MediaStream | null>(null);
	const chunks = useRef<Blob[]>([]);
	const letScreenOff = useRef<(() => void) | undefined>(undefined);
	const { overlap } = useAction(dictation);
	const shown = usePaneShown();
	// The field's handlers of the moment: a take that ends after a re-render writes to the field as it is now.
	const live = useRef({ insert, focus, send, language, model, autoSend });
	live.current = { insert, focus, send, language, model, autoSend };

	useEffect(() => {
		if (notice === undefined) return;
		const timer = setTimeout(() => setNotice(undefined), NOTICE_MS);
		return () => clearTimeout(timer);
	}, [notice]);

	const endCapture = () => {
		for (const track of stream.current?.getTracks() ?? []) track.stop();
		stream.current = null;
		letScreenOff.current?.();
		letScreenOff.current = undefined;
	};

	// Leaving drops a take in flight: nothing comes back to a mic that is gone.
	// biome-ignore lint/correctness/useExhaustiveDependencies: on unmount only.
	useEffect(
		() => () => {
			asked.current = null;
			const current = recorder.current;
			recorder.current = null;
			if (current !== null) {
				current.onstop = null;
				current.stop();
			}
			endCapture();
		},
		[],
	);

	/** Ends what runs: a recording goes on to its words, a wait for the microphone is called off. */
	const stop = () => {
		asked.current = null;
		const current = recorder.current;
		recorder.current = null;
		if (current === null) setMode((now) => (now === "waiting" ? "idle" : now));
		else {
			beep(false);
			current.stop();
		}
	};

	// A phone keeps the chat behind another tab, and its button with it: nobody could stop it there.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as the pane hides only.
	useEffect(() => {
		if (shown) return;
		hidden.current = true;
		stop();
	}, [shown]);

	if (dictation === undefined) return null;

	const fail = (error: unknown) => {
		setMode("idle");
		setLoading(false);
		setNotice(error instanceof Error ? error.message : String(error));
	};

	/** The take, sent and transcribed; its words in at the caret and, if wanted, sent. Throws why it failed. */
	const finish = async () => {
		const taken = chunks.current;
		chunks.current = [];
		const first = taken[0];
		if (first === undefined) throw new Error(t("nothing"));
		const pcm = await toPcm(new Blob(taken, { type: first.type }));
		if (pcm === undefined) throw new Error(t("tooShort"));
		const id = crypto.randomUUID();
		const { language: said, model: chosen } = live.current;
		const answer = await overlap(async (ctx) => {
			for (const [seq, part] of partsOf(pcm).entries()) await dictation.audio({ id, seq, pcm: part }, ctx);
			return dictation.transcribe({ id, language: said, model: chosen }, ctx);
		});
		if (answer.kind === "failed") throw new Error(answer.error);
		const text = answer.value.text;
		if (text === "") return;
		const { insert, focus, send, autoSend } = live.current;
		// Rendered at once: the button `send` may press is disabled until the field has words.
		flushSync(() => insert(text));
		// Gone or hidden meanwhile (another chat or tab opened): the message isn't sent unseen.
		if (autoSend && !hidden.current && send !== undefined && root.current !== null) send(root.current);
		else focus();
	};

	const start = async () => {
		if (!supportsRecording()) {
			setNotice(t("unsupported"));
			return;
		}
		const press = {};
		asked.current = press;
		hidden.current = false;
		setMode("waiting");
		setNotice(undefined);
		try {
			const media = await microphone();
			// Called off, or the chat left, before the browser gave it: no button would stop it.
			if (asked.current !== press) {
				for (const track of media.getTracks()) track.stop();
				return;
			}
			stream.current = media;
			chunks.current = [];
			const type = recorderType();
			const next = new MediaRecorder(media, type === undefined ? undefined : { mimeType: type });
			next.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.current.push(event.data);
			};
			next.onstop = () => {
				recorder.current = null;
				endCapture();
				setMode("transcribing");
				finish()
					.then(() => setMode("idle"))
					.catch(fail);
			};
			next.start();
			recorder.current = next;
		} catch (error) {
			if (asked.current !== press) return;
			endCapture();
			setMode("idle");
			setNotice(t("noMic", error instanceof Error ? error.message : String(error)));
			return;
		}
		letScreenOff.current = keepScreenOn();
		beep(true);
		setMode("recording");
		// The model loads while the person speaks.
		const showing = setTimeout(() => setLoading(true), LOADING_SHOWN_AFTER_MS);
		const wanted = live.current.model;
		void overlap((ctx) => dictation.warm({ model: wanted }, ctx)).then((answer) => {
			clearTimeout(showing);
			setLoading(false);
			if (answer.kind === "failed") setNotice(answer.error);
		});
	};

	const press = () => {
		// Nothing would hear the take: first a model.
		if (mode === "idle" && noModel) setGetting(true);
		else if (mode === "idle") void start();
		else stop();
	};

	const name =
		mode === "recording"
			? t("stop")
			: mode === "waiting"
				? t("waiting")
				: mode === "transcribing"
					? t("transcribing")
					: loading
						? t("loading")
						: t("start");
	const busy = mode === "waiting" || mode === "transcribing" || loading;
	return (
		<span className={styles.wrap} data-vantuh-dictation={mode} ref={root}>
			<IconButton
				aria-label={name}
				aria-pressed={mode === "recording"}
				// As big as Send, Stop and Attach (Elanor gives them `density="default"`).
				density="default"
				className={mode === "recording" ? styles.recording : busy ? styles.waiting : undefined}
				disabled={mode === "transcribing"}
				hierarchy="tertiary"
				onClick={press}
				semantic={mode === "recording" ? "negative" : "neutral"}
				title={name}
			>
				<MicIcon />
			</IconButton>
			{notice === undefined ? null : (
				<span className={styles.notice} role="alert">
					{notice}
				</span>
			)}
			{getting ? <ModelsSheet onClose={() => setGetting(false)} /> : null}
		</span>
	);
}

const LANGUAGES: readonly Language[] = ["uk", "en", "auto"];

function LanguageRow(named: PreferenceControlProps) {
	const [language, set] = usePreference(SpokenLanguage);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": SpokenLanguage.name }}
			onPick={set}
			options={LANGUAGES.map((value) => ({ value, label: t(value) }))}
			value={language}
			{...named}
		/>
	);
}

/** The first found, then every model on the server's machine (an owner's list; anyone else sees the default alone). */
const FIRST = "";

/** Which model hears, and the way to the ones to download. */
function ModelRow(named: PreferenceControlProps) {
	const [model, set] = usePreference(ChosenModel);
	const { t } = useMessages(messages);
	const hold = useHeld(Dictation, {}, MODELS);
	const found = hold.kind === "ready" ? hold.held.data.models : [];
	const [getting, setGetting] = useState(false);
	const options = [
		{ value: FIRST, label: found.length === 0 ? t("noModels") : t("firstFound") },
		...found.map((each) => ({ value: each.path, label: t("size", each.name, each.megabytes) })),
	];
	return (
		<>
			<PreferenceChoice
				data={{ "data-preference-choice": ChosenModel.name }}
				onPick={(value, ctx) => set(value === FIRST ? null : value, ctx)}
				options={options}
				value={model ?? FIRST}
				{...named}
			/>
			{/* There from the start, or it would push the rows below down as it came. */}
			{hold.kind === "ready" || hold.kind === "loading" ? (
				<ValueRow
					data={{ "data-vantuh-dictation-get": "" }}
					label={t("getModel")}
					onChoose={() => setGetting(true)}
				/>
			) : null}
			{getting ? <ModelsSheet onClose={() => setGetting(false)} /> : null}
		</>
	);
}

function AutoSendRow({ label, description }: PreferenceControlProps) {
	const [autoSend, set] = usePreference(AutoSend);
	const { overlap, error } = useAction();
	return (
		<>
			<SwitchRow
				checked={autoSend}
				data={{ "data-vantuh-dictation-auto-send": "" }}
				description={description}
				label={label}
				onChange={(next) => overlap((ctx) => set(next, ctx))}
			/>
			<ErrorLine text={error} />
		</>
	);
}
