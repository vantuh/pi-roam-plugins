// The Team page's settings of how work lands: the branches, the checks, the setup of a new worktree. Changes are saved
// together, as the server checks them against the repository together.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, InputRow, PickRow, RowList, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Settings } from "../contract.ts";
import { messages } from "../messages.ts";
import { type Edit, Part } from "./part.tsx";
import styles from "./team.module.css";

const linesOf = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "");

export function Landing({ settings, edit }: { readonly settings: Settings; readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [now, setNow] = useState({
		...settings,
		setup: settings.setup.join("\n"),
		checks: settings.checks.join("\n"),
	});
	const set = (change: Partial<typeof now>) => setNow((before) => ({ ...before, ...change }));
	const { folder, mode, target, base, pattern, remote, setup, checks } = now;
	const wanted = { folder, mode, target, base, pattern, remote, setup: linesOf(setup), checks: linesOf(checks) };
	const { models: _, ...stored } = settings;
	const changed = JSON.stringify(wanted) !== JSON.stringify({ ...wanted, ...stored });
	return (
		<Part title={t("landing")}>
			<RowList>
				<PickRow
					label={t("mode")}
					onPick={edit === undefined ? undefined : (mode) => set({ mode })}
					options={[
						{ value: "main", label: t("modeMain") },
						{ value: "feature", label: t("modeFeature") },
					]}
					value={mode}
				/>
				<InputRow label={t("folder")} onChange={(folder) => set({ folder })} value={folder} />
				{mode === "main" ? (
					<InputRow label={t("target")} onChange={(target) => set({ target })} value={target} />
				) : (
					<>
						<InputRow label={t("base")} onChange={(base) => set({ base })} value={base} />
						<InputRow
							description={t("patternHint")}
							label={t("pattern")}
							onChange={(pattern) => set({ pattern })}
							value={pattern}
						/>
						<InputRow label={t("remote")} onChange={(remote) => set({ remote })} value={remote} />
					</>
				)}
			</RowList>
			<Commands
				hint={t("checksHint")}
				label={t("checks")}
				onChange={(checks) => set({ checks })}
				value={checks}
				warning={wanted.checks.length === 0 ? t("noChecks") : undefined}
			/>
			<Commands hint={t("setupHint")} label={t("setup")} onChange={(setup) => set({ setup })} value={setup} />
			<ErrorLine text={action.error} />
			{edit === undefined ? null : (
				<div>
					<Button
						disabled={!changed}
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => edit.change({ change: wanted }, ctx))}
						pending={action.pending}
					>
						{t("save")}
					</Button>
				</div>
			)}
		</Part>
	);
}

function Commands({
	label,
	hint,
	warning,
	value,
	onChange,
}: {
	readonly label: string;
	readonly hint: string;
	readonly warning?: string | undefined;
	readonly value: string;
	readonly onChange: (value: string) => void;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: Elanor's TextArea is the control inside.
		<label className={styles.commands}>
			<span>{label}</span>
			<TextArea onChange={(event) => onChange(event.currentTarget.value)} spellCheck={false} value={value} />
			<span className={styles.quiet}>{warning ?? hint}</span>
		</label>
	);
}
