// Dictation on the page: a mic beside Send in every composer (the owner's: `Dictation` admits only them), and the same
// mic as `DictationMic` for other plugins' fields. A press asks the browser for the microphone, and what it gives late is
// recorded only if the mic still waits; then it records (a rising tone; the model loads meanwhile). A second press,
// fifteen minutes, another tab over the chat on a phone, or leaving the chat ends it (a falling tone). What was said is
// kept in the browser for its field (`takes.ts`) until its words stand there: resampled to 16 kHz mono PCM, sent in parts
// and transcribed on the server, then in at the caret. If the connection breaks it waits and goes on by itself; if it
// fails otherwise, a line beside the mic says why, with a button to try again and one to throw it away. A composer's mic
// also sends the message, if the person turned that on (`AutoSend`) and nothing held the words up. Without a model on the
// server's machine a press opens the sheet to download one (`models-sheet.tsx`). "Your settings" gets the language spoken,
// the model and that switch.

import { Composer, IconButton } from "@earendil-works/elanor-react";
import {
	BACKGROUND_CONTEXT,
	type Context,
	defineFacet,
	reportError,
	Translations,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
	CloudOffIcon,
	Components,
	componentOf,
	DeleteIcon,
	ErrorLine,
	PageConnection,
	RefreshIcon,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
	useRegistry,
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
import { AutoSend, ChosenModel, Dictation, type Language, MAX_SECONDS, SpokenLanguage } from "./contract.ts";
import { DictationMic, type DictationMicProps } from "./contract.web.ts";
import styles from "./dictation.module.css";
import { messages } from "./messages.ts";
import { MicIcon } from "./mic-icon.tsx";
import { ModelsSheet } from "./models-sheet.tsx";
import { dictationPlugin } from "./plugin.ts";
import {
	beep,
	keepScreenOn,
	MIN_SECONDS,
	microphone,
	partsOf,
	recorderType,
	supportsRecording,
	toPcm,
} from "./record.ts";
import { dropTake, endPlace, saveTake, saying, spendTake, TAKES_CAME, type Take, takesOf } from "./takes.ts";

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

type Mode = "idle" | "waiting" | "recording" | "transcribing" | "offline" | "failed";

/** A take whose words aren't in yet; `stored`: a reload finds it again. */
type Kept = Take & { readonly stored: boolean };

/** The new chat's composer that was emptied last, as its message goes, and when: the chat made of it takes what waits. */
let sent: { readonly from: string; readonly at: number } | undefined;
/** How far the clocks of this device and the server may be apart. */
const CLOCKS_APART_MS = 10_000;
/** When a workspace was made: Pi's ids are UUIDs of version 7, which begin with the time. */
const madeAt = (workspace: string) => Number.parseInt(workspace.replace("-", "").slice(0, 12), 16);

/** The composer's mic, which can also send what it wrote. */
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

type MicProps = DictationMicProps & {
	/** Sends the message `mic` stands beside; none: the field is no message. */
	readonly send?: (mic: HTMLElement) => void;
};

/** The mic; nothing for anyone but an owner. Each field has its own, so no words go to another. */
function Mic(props: MicProps) {
	return <PlacedMic key={props.place} {...props} />;
}

function PlacedMic({ place, insert, focus, send }: MicProps) {
	const { t } = useMessages(messages);
	const hold = useHeld(Dictation, {}, MODELS);
	const dictation = hold.kind === "ready" ? hold.held.plain : undefined;
	const noModel = hold.kind === "ready" && hold.held.data.models.length === 0;
	const connected = useRegistry(PageConnection) === "connected";
	const [getting, setGetting] = useState(false);
	const [language] = usePreference(SpokenLanguage);
	const [model] = usePreference(ChosenModel);
	const [autoSend] = usePreference(AutoSend);
	const [capture, setCapture] = useState<"idle" | "waiting" | "recording" | "saving">("idle");
	/** What was said and isn't in the field, the oldest first; the first one is on its way. */
	const [takes, setTakes] = useState<readonly Kept[]>([]);
	/** Why the first one isn't on its way: it waits for a press. */
	const [failure, setFailure] = useState<string | undefined>(undefined);
	const [loading, setLoading] = useState(false);
	const [notice, setNotice] = useState<string | undefined>(undefined);
	const root = useRef<HTMLSpanElement>(null);
	/** The press that may still have the microphone once the browser gives it; none: nobody waits for it any more. */
	const asked = useRef<object | null>(null);
	/** Whether another tab hid the mic since the last press to record, or no press ended it: not sent by itself then. */
	const unseen = useRef(false);
	/** The take whose words come without a break since the press that ended it: only that one may be sent by itself. */
	const prompt = useRef<string | undefined>(undefined);
	const recorder = useRef<MediaRecorder | null>(null);
	const stream = useRef<MediaStream | null>(null);
	/** Takes back what lasts as long as the recording: the screen kept on, the wait for the longest one. */
	const letGo = useRef<(() => void) | undefined>(undefined);
	const { overlap } = useAction(dictation);
	const shown = usePaneShown();
	// The field's handlers of the moment: a take that ends after a re-render writes to the field as it is now.
	const live = useRef({ insert, focus, send, language, model, autoSend, connected, dictation, overlap });
	live.current = { insert, focus, send, language, model, autoSend, connected, dictation, overlap };
	const tooLong = t("tooLong", MAX_SECONDS / 60);
	const take = takes[0];
	const ready = dictation !== undefined;

	useEffect(() => {
		// Said while nobody may be looking, so it stays until the next press.
		if (notice === undefined || notice === tooLong) return;
		const timer = setTimeout(() => setNotice(undefined), NOTICE_MS);
		return () => clearTimeout(timer);
	}, [notice, tooLong]);

	const endCapture = () => {
		for (const track of stream.current?.getTracks() ?? []) track.stop();
		stream.current = null;
		letGo.current?.();
		letGo.current = undefined;
	};

	/** Ends what runs: a recording goes on to its words, a wait for the microphone is called off. */
	const stop = () => {
		asked.current = null;
		const current = recorder.current;
		recorder.current = null;
		if (current === null) setCapture((now) => (now === "waiting" ? "idle" : now));
		else {
			beep(false);
			current.stop();
		}
	};

	// Leaving ends the recording as a press does: what was said waits for the mic to be back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: on unmount only.
	useEffect(() => stop, []);

	// A phone keeps the chat behind another tab, and its button with it: nobody could stop it there.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as the pane hides only.
	useEffect(() => {
		if (shown) return;
		unseen.current = true;
		stop();
	}, [shown]);

	useEffect(() => {
		let current = true;
		const load = () =>
			void takesOf(place).then(
				(found) => {
					if (!current) return;
					setTakes((now) => [
						...found
							.filter(({ id }) => !now.some((each) => each.id === id))
							.map((each) => ({ ...each, stored: true })),
						...now,
					]);
				},
				// A browser that refuses its storage kept nothing in it.
				() => {},
			);
		load();
		window.addEventListener(TAKES_CAME, load);
		return () => {
			current = false;
			window.removeEventListener(TAKES_CAME, load);
		};
	}, [place]);

	// What broke with the connection is tried again with the next one.
	useEffect(() => {
		if (connected) return;
		prompt.current = undefined;
		setFailure(undefined);
	}, [connected]);

	/** Takes `kept` to its words and those into the field. Throws why it failed; the take is still there then. */
	const finish = async (kept: Kept, signal: AbortSignal, ctx: Context) => {
		const { dictation, language, model } = live.current;
		if (dictation === undefined) return;
		const { id } = kept;
		const pcm = await toPcm(new Blob([kept.sound], { type: kept.type }));
		let text = "";
		if (pcm !== undefined) {
			const parts = partsOf(pcm);
			const missing = await dictation.missing({ id, parts: parts.length }, ctx);
			for (const seq of missing.parts) await dictation.audio({ id, seq, pcm: parts[seq] ?? "" }, ctx);
			text = (await dictation.transcribe({ id, parts: parts.length, language, model }, ctx)).text;
		}
		let written = false;
		const put = () => {
			if (signal.aborted) return false;
			// Rendered at once: the button `send` may press is disabled until the field has words.
			if (text !== "") {
				flushSync(() => live.current.insert(text));
				written = true;
			}
			return true;
		};
		if (kept.stored) await spendTake(id, put);
		else put();
		// The connection broke, or the chat was left, just before the words went in: the take is still to be used.
		if (signal.aborted) return;
		setTakes((now) => now.filter((each) => each.id !== id));
		if (pcm === undefined) setNotice(t("tooShort"));
		// Late words wait in the field, and the keyboard stays where the person is by now.
		if (!written || prompt.current !== id) return;
		const { focus, send, autoSend } = live.current;
		// Gone or hidden meanwhile (another chat or tab opened): the message isn't sent unseen.
		if (autoSend && !unseen.current && send !== undefined && root.current !== null) send(root.current);
		else focus();
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: `finish` reads what is live; a render alone starts nothing.
	useEffect(() => {
		if (take === undefined || !ready || !connected || failure !== undefined) return;
		const over = new AbortController();
		void live.current
			.overlap((ctx) => finish(take, over.signal, withAbortSignal(over.signal, ctx)))
			.then((answer) => {
				if (over.signal.aborted || answer.kind !== "failed") return;
				prompt.current = undefined;
				setFailure(answer.error);
			});
		return () => over.abort();
	}, [take, ready, connected, failure]);

	// While it records there is a button to stop it, whatever becomes of the rest.
	if (!ready && capture === "idle") return null;

	const start = async () => {
		if (!supportsRecording()) {
			setNotice(t("unsupported"));
			return;
		}
		const press = {};
		asked.current = press;
		unseen.current = false;
		setCapture("waiting");
		setNotice(undefined);
		try {
			const media = await microphone();
			// Called off, or the chat left, before the browser gave it: no button would stop it.
			if (asked.current !== press) {
				for (const track of media.getTracks()) track.stop();
				return;
			}
			stream.current = media;
			const chunks: Blob[] = [];
			let began = 0;
			let over = () => {};
			const type = recorderType();
			const next = new MediaRecorder(media, type === undefined ? undefined : { mimeType: type });
			next.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};
			next.onstop = async () => {
				if (recorder.current !== null) unseen.current = true;
				const long = Date.now() - began;
				recorder.current = null;
				endCapture();
				setCapture("saving");
				try {
					const sound = await new Blob(chunks).arrayBuffer();
					// A tap is nothing to keep: browsers can't even open what they made of it.
					if (long < MIN_SECONDS * 1000) return setNotice(t("tooShort"));
					if (sound.byteLength === 0) return setNotice(t("nothing"));
					const said = { id: crypto.randomUUID(), place, sound, type: next.mimeType };
					const stored = await saveTake(said).then(
						() => true,
						() => false,
					);
					if (live.current.connected) prompt.current = said.id;
					setTakes((now) => [...now, { ...said, stored }]);
					// An Apply put another mic here before this was saved.
					if (root.current === null) window.dispatchEvent(new Event(TAKES_CAME));
				} finally {
					over();
					setCapture("idle");
				}
			};
			next.start();
			over = saying(place);
			began = Date.now();
			recorder.current = next;
		} catch (error) {
			if (asked.current !== press) return;
			endCapture();
			setCapture("idle");
			setNotice(t("noMic", error instanceof Error ? error.message : String(error)));
			return;
		}
		const letScreenOff = keepScreenOn();
		const longest = setTimeout(() => {
			unseen.current = true;
			stop();
			setNotice(tooLong);
		}, MAX_SECONDS * 1000);
		letGo.current = () => {
			clearTimeout(longest);
			letScreenOff();
		};
		beep(true);
		setCapture("recording");
		if (dictation === undefined || !connected) return;
		// The model loads while the person speaks. If that fails, the take will say so, and can be tried again.
		const showing = setTimeout(() => setLoading(true), LOADING_SHOWN_AFTER_MS);
		const wanted = live.current.model;
		void overlap((ctx) => dictation.warm({ model: wanted }, ctx)).then(() => {
			clearTimeout(showing);
			setLoading(false);
		});
	};

	const press = () => {
		// Nothing would hear the take: first a model.
		if (mode === "idle" && noModel) setGetting(true);
		else if (mode === "idle") void start();
		else stop();
	};

	const tryAgain = () => {
		setFailure(undefined);
		// The page asks for its connection at once when the browser says that it is back, else every few seconds.
		if (!connected) window.dispatchEvent(new Event("online"));
	};

	const throwAway = async ({ id, stored }: Kept) => {
		if (stored) {
			const dropped = await overlap(() => dropTake(id));
			if (dropped.kind === "failed") return setNotice(dropped.error);
		}
		setTakes((now) => now.filter((each) => each.id !== id));
		setFailure(undefined);
		// Without a connection the server drops its parts by itself.
		if (connected && dictation !== undefined) void overlap((ctx) => dictation.forget({ id }, ctx));
	};

	const mode: Mode =
		capture === "saving"
			? "transcribing"
			: capture !== "idle"
				? capture
				: take === undefined
					? "idle"
					: !connected
						? "offline"
						: failure !== undefined
							? "failed"
							: "transcribing";
	const names = {
		idle: loading ? t("loading") : t("start"),
		waiting: t("waiting"),
		recording: t("stop"),
		transcribing: t("transcribing"),
		offline: t("offlineName"),
		failed: t("failedName"),
	};
	const name = names[mode];
	const busy = mode === "waiting" || mode === "transcribing" || loading;
	const stays = mode === "offline" || mode === "failed" ? take : undefined;
	return (
		<span className={styles.wrap} data-vantuh-dictation={mode} ref={root}>
			{stays === undefined ? null : (
				<span className={styles.kept}>
					<output>
						{failure !== undefined ? t("failed", failure) : stays.stored ? t("offline") : t("offlineUnsaved")}
					</output>
					<IconButton aria-label={t("again")} density="default" onClick={tryAgain} title={t("again")}>
						<RefreshIcon />
					</IconButton>
					<IconButton
						aria-label={t("throwAway")}
						density="default"
						onClick={() => void throwAway(stays)}
						title={t("throwAway")}
					>
						<DeleteIcon />
					</IconButton>
				</span>
			)}
			<IconButton
				aria-label={name}
				aria-pressed={mode === "recording"}
				// As big as Send, Stop and Attach (Elanor gives them `density="default"`).
				density="default"
				className={mode === "recording" ? styles.recording : busy ? styles.waiting : undefined}
				data-vantuh-dictation-mic=""
				disabled={mode === "transcribing" || stays !== undefined}
				hierarchy="tertiary"
				onClick={press}
				semantic={mode === "recording" || mode === "failed" ? "negative" : "neutral"}
				title={name}
			>
				{mode === "offline" ? <CloudOffIcon /> : <MicIcon />}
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
