// Where the limits show, by the person's pick: rings at the foot of the sidebar (`page/rings.tsx`) or a meter in the
// composer's footer (`page/meter.tsx`), and the row in the preferences that picks.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { RowNote, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { guarded } from "../projects/wrap.tsx";
import { LimitsLook, type Look } from "./contract.ts";
import { messages } from "./messages.ts";
import { ComposerMeter } from "./page/meter.tsx";
import { Rings } from "./page/rings.tsx";
import { limitsPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "footer",
		part: limitsPlugin.id("meter"),
		component: guarded("limits: meter", ComposerMeter),
	});
	// The rings: a rail section drawing nothing in place, only into the rail's foot (`page/rings.tsx`).
	self.contribute(CodingRailSections, [
		{ slot: "body", part: limitsPlugin.id("rings"), order: 1001, component: guarded("limits: rings", Rings) },
	]);
	preferenceView(self, {
		preference: LimitsLook,
		title: messages.message("look"),
		group: messages.message("group"),
		description: messages.message("lookLine"),
		component: LookRow,
	});
	self.contribute(Translations, messages.translations);
});

const LOOKS: readonly Look[] = ["rail", "composer"];

function LookRow(named: PreferenceControlProps) {
	const [look, set] = usePreference(LimitsLook);
	const { t } = useMessages(messages);
	const me = useMe();
	if (me?.kind === "person" && !me.owner) return <RowNote>{t("ownersOnly")}</RowNote>;
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": LimitsLook.name }}
			onPick={set}
			options={LOOKS.map((value) => ({ value, label: t(value) }))}
			value={look}
			{...named}
		/>
	);
}
