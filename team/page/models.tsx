// The Team page's models: which one each part of the team runs on, and what it takes while none is chosen. Pi Roam's own
// picker chooses. Each choice is saved at once and names only its role, so two people, or Main meanwhile, don't undo each
// other.

import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	ModelPicker,
	type SessionModelsHold,
	shownChoice,
	useSessionModels,
} from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults, useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, startTransition, useId, useOptimistic, useRef, useState } from "react";
import { MODEL_ROLES, type ModelRole, type Settings } from "../contract.ts";
import { messages } from "../messages.ts";
import { type EditRights, Part } from "./part.tsx";
import styles from "./team.module.css";

const MODEL = ["model"] as const;

export function Models({
	models,
	main,
	workspace,
	edit,
}: {
	readonly models: Settings["models"];
	/** Main's session, if there is one. */
	readonly main: SessionId | null;
	readonly workspace: WorkspaceId;
	readonly edit: EditRights;
}) {
	const { t } = useMessages(messages);
	const offered = useSessionModels(workspace, "new");
	const defaults = useNearestDefaults(workspace);
	const nameOf = (choice: ModelChoice) => {
		const { name, thinking } = shownChoice(offered.kind === "ready" ? offered.rows : undefined, choice);
		return thinking === "off" ? name : `${name}, ${thinking}`;
	};
	/** What a session of the project starts with: Main when it is made, and each coordinator. */
	const projects = () => {
		if (defaults.kind === "loading") return "";
		// Without the right to read them, one learns only whose model it is.
		if (defaults.kind === "failed" || defaults.defaults === undefined) return t("projects");
		const { model } = defaults.defaults;
		return model === null ? t("projectsNone") : t("projectsModel", nameOf(model));
	};
	/** The grey line of a role: for the Main that is there always, for the others while nothing is chosen. */
	const lineOf = (role: ModelRole): ReactNode => {
		if (role === "main" && main !== null) return <MainNow main={main} nameOf={nameOf} />;
		if (models[role] !== undefined) return "";
		return role === "main" || role === "coordinator" ? projects() : t("starters");
	};
	return (
		<Part title={t("models")}>
			<p className={styles.quiet}>{t("modelsNote")}</p>
			<ErrorLine
				text={offered.kind === "failed" ? offered.error : offered.kind === "unavailable" ? offered.why : undefined}
			/>
			<ul className={styles.list}>
				{MODEL_ROLES.map((role) => (
					<RoleModel
						edit={edit}
						key={role}
						line={lineOf(role)}
						offered={offered}
						role={role}
						saved={models[role] ?? null}
					/>
				))}
			</ul>
		</Part>
	);
}

/** What the Main that is there runs on. A choice on this page doesn't reach it: its model is its session's own. */
function MainNow({ main, nameOf }: { readonly main: SessionId; readonly nameOf: (choice: ModelChoice) => string }) {
	const { t } = useMessages(messages);
	const agent = useSessionAgent(main, MODEL);
	if (agent.kind === "loading") return null;
	const model = agent.kind === "ready" ? agent.held.data.model : null;
	return model === null ? t("mainKeeps") : t("mainNow", nameOf(model));
}

function RoleModel({
	role,
	saved,
	line,
	offered,
	edit,
}: {
	readonly role: ModelRole;
	readonly saved: ModelChoice | null;
	readonly line: ReactNode;
	readonly offered: SessionModelsHold;
	readonly edit: EditRights;
}) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	const label = useId();
	// Shown before it is saved: a thinking level picked right after a model belongs to that model. Only the last pick's
	// refusal counts, and what is saved shows again at once: React keeps the pick until those of the other rows are
	// through as well.
	const [picked, show] = useOptimistic(saved);
	const [refused, setRefused] = useState<string>();
	const last = useRef(0);
	const chosen = refused === undefined ? picked : saved;
	const pick = (choice: ModelChoice | null) => {
		setRefused(undefined);
		const mine = ++last.current;
		startTransition(async () => {
			show(choice);
			const result = await action.overlap((ctx) => edit!.change({ change: { models: { [role]: choice } } }, ctx));
			if (result.kind === "failed" && last.current === mine) setRefused(result.error);
		});
	};
	// While the models can't be read, a choice is named as it is stored, and can't be changed.
	const unread = offered.kind === "failed" || offered.kind === "unavailable";
	return (
		<li aria-labelledby={label} className={styles.model} data-team-model={role}>
			<span className={styles.words}>
				<span id={label}>{t(role)}</span>
				<span className={styles.quiet}>{t(`${role}Does`)}</span>
			</span>
			<div className={styles.choice}>
				{chosen === null && (edit === undefined || unread) ? null : unread ? (
					<span>{`${chosen!.model}, ${chosen!.thinking}`}</span>
				) : (
					<ModelPicker
						models={offered.kind === "ready" ? offered.rows : undefined}
						onChange={edit && pick}
						onNone={edit && (() => pick(null))}
						value={chosen}
					/>
				)}
				{line === "" || (chosen !== null && role !== "main") ? null : <span className={styles.quiet}>{line}</span>}
				<ErrorLine text={refused} />
			</div>
		</li>
	);
}
