// The mic beside a field, a composer's or another plugin's: what it looks like, what a press does, and what stands beside
// it. A press records (`use-microphone.ts`), a second one ends that, and what was said goes on to its words in the field
// (`use-takes.ts`). Without a model on the server's machine a press opens the sheet to download one instead.

import { IconButton } from "@earendil-works/elanor-react";
import {
	CloudOffIcon,
	DeleteIcon,
	PageConnection,
	RefreshIcon,
	useAction,
	useHeld,
	useMessages,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useRef, useState } from "react";
import { AutoSend, ChosenModel, Dictation, MAX_SECONDS, SpokenLanguage } from "./contract.ts";
import type { DictationMicProps } from "./contract.web.ts";
import styles from "./dictation.module.css";
import { messages } from "./messages.ts";
import { MicIcon } from "./mic-icon.tsx";
import { ModelsSheet } from "./models-sheet.tsx";
import { useMicrophone } from "./use-microphone.ts";
import { useTakes } from "./use-takes.ts";

const MODELS = ["models"] as const;

/** A warm-up that answers sooner than this found the model loaded: saying so would only flicker. */
const LOADING_SHOWN_AFTER_MS = 300;
/** How long a failure stays said. */
const NOTICE_MS = 6000;

type Mode = "idle" | "waiting" | "recording" | "transcribing" | "offline" | "failed";

type MicProps = DictationMicProps & {
	/** Sends the message `mic` stands beside; none: the field is no message. */
	readonly send?: (mic: HTMLElement) => void;
};

/** The mic; nothing for anyone but an owner. Each field has its own, so no words go to another. */
export function Mic(props: MicProps) {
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
	const [loading, setLoading] = useState(false);
	const [notice, setNotice] = useState<string | undefined>(undefined);
	const root = useRef<HTMLSpanElement>(null);
	const { overlap } = useAction(dictation);
	const tooLong = t("tooLong", MAX_SECONDS / 60);

	useEffect(() => {
		// Said while nobody may be looking, so it stays until the next press.
		if (notice === undefined || notice === tooLong) return;
		const timer = setTimeout(() => setNotice(undefined), NOTICE_MS);
		return () => clearTimeout(timer);
	}, [notice, tooLong]);

	const { capture, unseen, start, stop } = useMicrophone({
		place,
		root,
		say: setNotice,
		said: (kept) => add(kept),
	});
	const { take, failure, add, tryAgain, throwAway } = useTakes({
		place,
		dictation,
		connected,
		overlap,
		language,
		model,
		insert,
		say: setNotice,
		wordsCame: () => {
			// Gone or hidden meanwhile (another chat or tab opened): the message isn't sent unseen.
			if (autoSend && !unseen.current && send !== undefined && root.current !== null) send(root.current);
			else focus();
		},
	});
	/** The model as it is picked by the time the microphone is there. */
	const wanted = useRef(model);
	wanted.current = model;

	// While it records there is a button to stop it, whatever becomes of the rest.
	if (dictation === undefined && capture === "idle") return null;

	const record = async () => {
		if (!(await start()) || dictation === undefined || !connected) return;
		// The model loads while the person speaks. If that fails, the take will say so, and can be tried again.
		const showing = setTimeout(() => setLoading(true), LOADING_SHOWN_AFTER_MS);
		await overlap((ctx) => dictation.warm({ model: wanted.current }, ctx));
		clearTimeout(showing);
		setLoading(false);
	};

	const press = () => {
		// Nothing would hear the take: first a model.
		if (mode === "idle" && noModel) setGetting(true);
		else if (mode === "idle") void record();
		else stop();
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
