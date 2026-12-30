// Reading aloud on the page: a speaker after Quote in the row under every finished answer, for the Pi's owners. A press
// reads the answer, another one stops. Until the voices are on the machine, a press opens the sheet that asks to
// download them (`set-up.tsx`). "Your settings" gets the language, the speed, the voice, and a sample of them.

import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import { defineFacet, Translations, withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	StopCircleIcon,
	useAction,
	useHeld,
	useMessages,
	useNarrowViewport,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { AnswerFoot, type AnswerFootProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { wrapPart } from "../projects/wrap.tsx";
import {
	ReadingLanguage,
	ReadingSpeed,
	ReadingVoice,
	SPEED_MAX,
	SPEED_MIN,
	Voice,
	type VoiceName,
} from "./contract.ts";
import { SpeakerIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { piecesOf } from "./pieces.ts";
import { Blocked, read, readingOf, setSpeed, stop, watchPlayer } from "./player.ts";
import { readAloudPlugin } from "./plugin.ts";
import styles from "./read-aloud.module.css";
import { SetUpSheet } from "./set-up.tsx";

export default defineFacet((host, self) => {
	wrapPart(host, readAloudPlugin.id("foot"), AnswerFoot, Foot);
	const group = messages.message("group");
	preferenceView(self, {
		preference: ReadingLanguage,
		title: messages.message("language"),
		group,
		description: messages.message("languageLine"),
		component: LanguageRow,
	});
	preferenceView(self, { preference: ReadingSpeed, title: messages.message("speed"), group, component: SpeedRow });
	preferenceView(self, { preference: ReadingVoice, title: messages.message("voice"), group, component: VoiceRows });
	self.contribute(Translations, messages.translations);
});

const STATUS = ["status"] as const;

/** How long a failure stays said. */
const NOTICE_MS = 6000;

/** The built-in row with the speaker after Quote. */
function Foot({ BuiltIn, ...props }: AnswerFootProps) {
	const quoteButton = (
		<>
			{props.quoteButton}
			<Speaker markdown={props.answer.markdown} />
		</>
	);
	return <BuiltIn {...props} BuiltIn={BuiltIn} quoteButton={quoteButton} />;
}

/** A press leaves the focus where it is (the composer: on a phone the keyboard stays up), as Copy's and Quote's. */
const keepFocus = (event: { preventDefault(): void }) => event.preventDefault();

/** Reads `markdown` as the person's preferences say; nothing for anyone but an owner, or without a speech server. */
function Speaker({ markdown }: { readonly markdown: string }) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const hold = useHeld(Voice, {}, STATUS);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(held);
	const [language] = usePreference(ReadingLanguage);
	const [voice] = usePreference(ReadingVoice);
	const [speed] = usePreference(ReadingSpeed);
	const [me] = useState<object>(() => ({}));
	const reading = useSyncExternalStore(watchPlayer, () => readingOf(me));
	const [asking, setAsking] = useState(false);
	const [notice, setNotice] = useState<string>();

	useEffect(() => {
		if (notice === undefined) return;
		const timer = setTimeout(() => setNotice(undefined), NOTICE_MS);
		return () => clearTimeout(timer);
	}, [notice]);
	// Leaving the chat, or the settings, ends its reading: nothing is left to stop it with.
	useEffect(() => () => stop(me), [me]);

	if (held === undefined || held.data.status.phase === "unsupported") return null;

	const press = () => {
		setNotice(undefined);
		if (reading !== undefined) return stop(me);
		if (held.data.status.phase !== "ready") return setAsking(true);
		const pieces = piecesOf(markdown, language);
		if (pieces.length === 0) return setNotice(t("empty"));
		read(
			me,
			pieces,
			speed,
			async (piece, signal) => {
				const said = await overlap((ctx) => held.plain.say({ ...piece, voice }, withAbortSignal(signal, ctx)));
				if (said.kind === "failed") throw new Error(said.error);
				return said.value;
			},
			(error) =>
				setNotice(
					error instanceof Blocked
						? t("reload")
						: t("failed", error instanceof Error ? error.message : String(error)),
				),
		);
	};

	const name = reading === undefined ? t("read") : t("stop");
	return (
		<span className={styles.wrap} data-vantuh-read-aloud={reading ?? "idle"}>
			<Tooltip.Root disabled={narrow}>
				<Tooltip.Trigger
					render={
						<IconButton
							aria-label={name}
							className={reading === "loading" ? styles.loading : undefined}
							onClick={press}
							onMouseDown={keepFocus}
							onPointerDown={keepFocus}
						>
							{reading === undefined ? <SpeakerIcon /> : <StopCircleIcon />}
						</IconButton>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner>
						<Tooltip.Popup>{name}</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
			{notice === undefined ? null : (
				<span className={styles.notice} role="alert">
					{notice}
				</span>
			)}
			{asking ? <SetUpSheet onClose={() => setAsking(false)} voice={held} /> : null}
		</span>
	);
}

const LANGUAGES = ["auto", "uk", "en"] as const;

function LanguageRow(named: PreferenceControlProps) {
	const [language, set] = usePreference(ReadingLanguage);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": ReadingLanguage.name }}
			onPick={set}
			options={LANGUAGES.map((value) => ({ value, label: t(value) }))}
			value={language}
			{...named}
		/>
	);
}

/**
 * The speed on a slider: what is being read follows it while it moves, and it is saved once let go. Elanor has no slider,
 * so it is the browser's own.
 */
function SpeedRow({ label, description }: PreferenceControlProps) {
	const [saved, set] = usePreference(ReadingSpeed);
	const { t } = useMessages(messages);
	const { overlap, error } = useAction();
	/** Where the slider is until that is saved. */
	const [moved, setMoved] = useState<number>();
	const slider = useRef<HTMLInputElement>(null);
	const save = useEffectEvent(async () => {
		const speed = Number(slider.current?.value);
		await overlap((ctx) => set(speed, ctx));
		// Moved again meanwhile: that one is saved next.
		setMoved((now) => (now === speed ? undefined : now));
	});
	// React's `onChange` is every move; the browser's own `change` is the letting go, and each step of a key.
	useEffect(() => {
		const element = slider.current;
		const letGo = () => void save();
		element?.addEventListener("change", letGo);
		return () => element?.removeEventListener("change", letGo);
	}, []);
	const speed = moved ?? saved;
	return (
		<>
			<ValueRow
				control={
					<span className={styles.speed}>
						<input
							aria-label={label}
							aria-valuetext={t("times", speed)}
							data-vantuh-read-aloud-speed=""
							max={SPEED_MAX}
							min={SPEED_MIN}
							onChange={(event) => {
								const next = Number(event.currentTarget.value);
								setMoved(next);
								setSpeed(next);
							}}
							ref={slider}
							step={0.05}
							type="range"
							value={speed}
						/>
						<span className={styles.times}>{t("times", speed)}</span>
					</span>
				}
				description={description}
				label={label}
			/>
			{error === undefined ? null : (
				<li>
					<ErrorLine text={error} />
				</li>
			)}
		</>
	);
}

/** What the sample says: a line for each language, read as an answer would be. */
const SAMPLE = "Привіт! Я виправив помилку, усі тести пройшли.\n\nHi! I fixed the bug, and all tests pass.";

const VOICES: readonly VoiceName[] = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"];

/** The voice, and under it a speaker that says the sample as the rows are set now. */
function VoiceRows(named: PreferenceControlProps) {
	const [voice, set] = usePreference(ReadingVoice);
	const { t } = useMessages(messages);
	const nameOf = (value: VoiceName) => {
		const name = value.startsWith("F") ? t("female", value.slice(1)) : t("male", value.slice(1));
		return value === ReadingVoice.default ? t("byDefault", name) : name;
	};
	return (
		<>
			<PreferenceChoice
				data={{ "data-preference-choice": ReadingVoice.name }}
				onPick={set}
				options={VOICES.map((value) => ({ value, label: nameOf(value) }))}
				value={voice}
				{...named}
			/>
			<ValueRow
				control={<Speaker markdown={SAMPLE} />}
				data={{ "data-vantuh-read-aloud-sample": "" }}
				description={SAMPLE.split("\n\n").join(" ")}
				label={t("sample")}
			/>
		</>
	);
}
