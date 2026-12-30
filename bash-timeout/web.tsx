// The Bash limits kind on the page: its Settings part and make form (Override here), one body for Global and a place's
// Settings, as code mode's (`plugins/harness/codemode-settings.tsx`). Each pick changes only its own field, so another
// person's change of the other meanwhile stays. A lock from the files withholds Edit: then both are read only.

import { Stack } from "@earendil-works/elanor-react";
import { defineFacet, type ThingId, Translations } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type MakeProps,
	RowList,
	RowNote,
	TerminalIcon,
	type ThingSettingsProps,
	thingPage,
	useAction,
	useMakeState,
	useMessages,
	useOverriddenStart,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { LimitRow } from "@earendil-works/pi-roam/v1/web/harness";
import { useState } from "react";
import { guarded, Stopped } from "../projects/wrap.tsx";
import { BashLimitsKind, DEFAULT_LIMITS, type Limits } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, BashLimitsKind, {
		title: messages.message("kindTitle"),
		icon: TerminalIcon,
		views: [],
		configuration: true,
		make: { component: guarded("bash-timeout: make form", BashLimitsMake, Stopped) },
		settings: { component: guarded("bash-timeout: settings", BashLimitsSettings, Stopped) },
		hiddenLine: messages.message("hiddenLine"),
	});
	self.contribute(Translations, messages.translations);
});

/** The longest runs offered, in minutes. */
const MINUTES = [1, 2, 5, 10, 15, 20, 30, 60, 120] as const;

/** The longest silences offered, in seconds. */
const IDLE = [30, 60, 120, 300, 600, 1800] as const;

/** What the form starts from of the limits it overrides. */
const READ = ["minutes", "idleSeconds"] as const;

type Props = MakeProps<Limits>;

/** The make form: starting from the limits it overrides when given (Override here), else the defaults. */
function BashLimitsMake({ overrides, ...props }: Props) {
	return overrides === undefined ? (
		<MakeForm {...props} start={DEFAULT_LIMITS} />
	) : (
		<FromThing {...props} thing={overrides} />
	);
}

/** The make form starting from `thing`'s limits, as `useOverriddenStart` keeps them. */
function FromThing({ thing, ...props }: Props & { readonly thing: ThingId }) {
	const { start } = useOverriddenStart(
		BashLimitsKind,
		props.workspace,
		thing,
		READ,
		(data) => ({ minutes: data.minutes, idleSeconds: data.idleSeconds }),
		DEFAULT_LIMITS,
	);
	return start === undefined ? null : <MakeForm {...props} start={start} />;
}

/** The make form over `start`, each pick telling the frame. */
function MakeForm({ blocked, onState, prefill, start }: Props & { readonly start: Limits }) {
	const [fields, setFields] = useState<Limits>({ ...start, ...prefill });
	useMakeState(onState, () => ({ kind: "ready", input: fields }), [fields]);
	return (
		<LimitsRows
			limits={fields}
			pending={blocked}
			onMinutes={blocked ? undefined : (minutes) => setFields({ ...fields, minutes })}
			onIdle={blocked ? undefined : (idleSeconds) => setFields({ ...fields, idleSeconds })}
		/>
	);
}

/** The Settings part: shown to a reader (Read), changed by a caller with Edit unless the screen shows it from above. */
function BashLimitsSettings({ held, readOnly }: ThingSettingsProps<typeof BashLimitsKind>) {
	const minutes = useWatch(held.can.read?.minutes);
	const idleSeconds = useWatch(held.can.read?.idleSeconds);
	const edit = readOnly ? undefined : held.can.edit;
	const ceiling = useAction(held);
	const idle = useAction(held);
	if (minutes === undefined || idleSeconds === undefined) return null;
	return (
		<Stack aria-busy={ceiling.pending || idle.pending} data-bash-limits-settings gap="xxSmall">
			<LimitsRows
				limits={{ minutes, idleSeconds }}
				pending={ceiling.pending || idle.pending}
				onMinutes={
					edit === undefined
						? undefined
						: (picked) => ceiling.run((ctx) => edit.configure({ minutes: picked }, ctx))
				}
				onIdle={
					edit === undefined
						? undefined
						: (picked) => idle.run((ctx) => edit.configure({ idleSeconds: picked }, ctx))
				}
			/>
			<ErrorLine text={ceiling.error ?? idle.error} />
		</Stack>
	);
}

/** The note and the two limits; read only without the handlers. */
function LimitsRows({
	limits,
	pending,
	onMinutes,
	onIdle,
}: {
	readonly limits: Limits;
	readonly pending: boolean;
	readonly onMinutes: ((minutes: number) => void) | undefined;
	readonly onIdle: ((seconds: number) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList data={{ "data-bash-limits-rows": "" }}>
				<LimitRow
					data={{ "data-bash-limits-minutes": "" }}
					description={t("minutesLine")}
					format={(minutes) => t("minutesValue", minutes)}
					label={t("minutes")}
					onPick={onMinutes}
					pending={pending}
					presets={MINUTES}
					value={limits.minutes}
				/>
				<LimitRow
					data={{ "data-bash-limits-idle": "" }}
					description={t("idleLine")}
					format={(seconds) => t("secondsValue", seconds)}
					label={t("idle")}
					onPick={onIdle}
					pending={pending}
					presets={IDLE}
					value={limits.idleSeconds}
				/>
			</RowList>
		</>
	);
}
