// The task on the page: the kind's title, icon and one view (its status and priority rows over its description, one
// live text), its tasks mentionable with @, and its texts.

import { defineFacet, ThingPlace, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	ErrorLine,
	PickRow,
	Recommended,
	RowList,
	TaskAltIcon,
	TextEditor,
	type ThingViewProps,
	thingPage,
	useAction,
	useCollabText,
	useErrorText,
	useHeld,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { useEffect, useRef } from "react";
import { PRIORITIES, type Priority, STATUSES, type Status, TaskKind, TaskText, TaskView } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./task.module.css";

export default defineFacet((_host, self) => {
	thingPage(self, TaskKind, {
		title: messages.message("kindTitle"),
		icon: TaskAltIcon,
		views: [
			{
				id: TaskView,
				title: messages.message("view"),
				area: "main",
				component: TaskScreen,
				read: TASK_READ,
				keepMounted: true,
			},
		],
	});
	thingMention(self, TaskKind, { title: messages.message("kindTitle"), icon: TaskAltIcon });
	// "+ New" in a project offers a task under Recommended here, after the coding plugin's session and document.
	self.contribute(Recommended, [{ place: Project, kinds: [TaskKind] }]);
	self.contribute(Translations, messages.translations);
});

const TASK_READ = ["status", "priority"] as const;
const PLACE = ["workspace"] as const;

/**
 * Follows the task when the server moves it (into its project's "Done" and back, `done-place.ts`): a view open where
 * it lived opens it where it lives now. A view of it through a session stays (it comes down there, or is gone from it).
 */
function useFollowMove(workspace: TaskViewWorkspace, thing: TaskViewThing): void {
	const place = useHeld(ThingPlace, { thing }, PLACE);
	const home = place.kind === "ready" && place.held.data.workspace !== "" ? place.held.data.workspace : undefined;
	const links = useLinks();
	const last = useRef(home);
	useEffect(() => {
		const before = last.current;
		last.current = home;
		if (home !== undefined && before === workspace && home !== workspace)
			links.replace({ kind: "thing", workspace: home, thing });
	}, [home, workspace, thing, links]);
}

type TaskViewWorkspace = ThingViewProps<typeof TaskKind>["workspace"];
type TaskViewThing = ThingViewProps<typeof TaskKind>["thing"];

function TaskScreen({ held, workspace, thing }: ThingViewProps<typeof TaskKind, typeof TASK_READ>) {
	const { status, priority } = held.data;
	const write = held.can.write;
	const action = useAction(held);
	const text = useCollabText(TaskText, held.can.read, write);
	const errorText = useErrorText();
	const { t } = useMessages(messages);
	useFollowMove(workspace, thing);
	const statuses = STATUSES.map((value) => ({ value, label: t(value) }));
	const priorities = PRIORITIES.map((value) => ({ value, label: t(value) }));
	return (
		<div className={styles.view} data-tasks-task="">
			<RowList>
				<PickRow<Status>
					data={{ "data-tasks-status": status }}
					label={t("status")}
					onPick={
						write === undefined
							? undefined
							: (next) => action.run((ctx) => write.setStatus({ status: next }, ctx))
					}
					options={statuses}
					presentation="dropdown"
					pending={action.pending}
					value={status}
				/>
				<PickRow<Priority>
					data={{ "data-tasks-priority": priority }}
					label={t("priority")}
					onPick={
						write === undefined
							? undefined
							: (next) => action.run((ctx) => write.setPriority({ priority: next }, ctx))
					}
					options={priorities}
					presentation="dropdown"
					pending={action.pending}
					value={priority}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			{text.kind === "failed" ? (
				<ErrorLine text={errorText(text.error)} />
			) : text.kind === "open" ? (
				<TextEditor className={styles.description} label={t("description")} language="markdown" text={text} />
			) : null}
		</div>
	);
}
