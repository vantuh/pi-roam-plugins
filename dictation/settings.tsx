// Dictation's rows in "Your settings": the language spoken, the model with the way to the ones to download, and whether a
// dictation is sent by itself.

import { ErrorLine, SwitchRow, useAction, useHeld, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { useState } from "react";
import { AutoSend, ChosenModel, Dictation, type Language, SpokenLanguage } from "./contract.ts";
import { messages } from "./messages.ts";
import { ModelsSheet } from "./models-sheet.tsx";

const MODELS = ["models"] as const;

const LANGUAGES: readonly Language[] = ["uk", "en", "auto"];

export function LanguageRow(named: PreferenceControlProps) {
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
export function ModelRow(named: PreferenceControlProps) {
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

export function AutoSendRow({ label, description }: PreferenceControlProps) {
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
