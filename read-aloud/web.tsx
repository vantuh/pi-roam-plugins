// Reading aloud on the page: a speaker after Quote in the row under every finished answer, for the Pi's owners. A press
// reads the answer, another one stops. Until the voices are on the machine, a press opens the sheet that asks to
// download them (`set-up.tsx`). "Your settings" gets the language, the speed, the voice, and a sample of them.

import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import { defineFacet, Translations, withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
	Components,
	componentOf,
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
import { useEffect, useState, useSyncExternalStore } from "react";
import { ReadingLanguage, ReadingSpeed, ReadingVoice, Voice, type VoiceName } from "./contract.ts";
import { SpeakerIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { piecesOf } from "./pieces.ts";
import { read, readingOf, setSpeed, stop, watchPlayer } from "./player.ts";
import styles from "./read-aloud.module.css";
import { SetUpSheet } from "./set-up.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(AnswerFoot, Foot, { replaces: true })]);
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
	useEffect(() => setSpeed(me, speed), [me, speed]);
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
			(why) => setNotice(t("failed", why)),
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

const SPEEDS = [0.8, 0.9, 1, 1.05, 1.1, 1.2, 1.3, 1.5] as const;

function SpeedRow(named: PreferenceControlProps) {
	const [speed, set] = usePreference(ReadingSpeed);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": ReadingSpeed.name }}
			onPick={set}
			options={SPEEDS.map((value) => ({ value: value as number, label: t("times", value) }))}
			value={speed}
			{...named}
		/>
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
