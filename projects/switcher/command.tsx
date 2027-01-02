// Switch project…: the sidebar's list, or where no sidebar shows the projects in the command menu.

import { CheckIcon, type Command, FolderIcon, useCommand } from "@earendil-works/pi-roam/v1/web";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { useLists } from "../lists.ts";
import { messages } from "../messages.ts";
import { projectsPlugin } from "../plugin.ts";
import { guarded, Stopped } from "../wrap.tsx";
import { useGoTo, usePageProject, useVisits } from "./current.ts";
import { found, listOf } from "./search.ts";
import { toggleList } from "./switcher.tsx";

export const SwitchProject: Command = {
	id: projectsPlugin.id("switch"),
	title: messages.message("switchProject"),
	icon: FolderIcon,
};

/** The command's handler, for the page's life. */
export function SwitchProjectHold() {
	const { projects } = useLists();
	useCommand(
		SwitchProject,
		projects === undefined || projects.length === 0
			? undefined
			: () => (toggleList() ? undefined : { page: <CommandPage /> }),
	);
	return null;
}

/** Guarded: the command menu itself would go with it. */
const CommandPage = guarded("projects: list in the command menu", ProjectsPage, Stopped);

/** The projects in the command menu, where no sidebar shows: so without All, which is the sidebar's alone. */
function ProjectsPage() {
	const { projects } = useLists();
	const visits = useVisits();
	const query = useCommandMenuQuery();
	const goTo = useGoTo();
	const here = usePageProject()?.at(-1)?.workspace;
	return (
		<CommandGroup title={messages.message("app")}>
			{found(listOf(projects ?? [], visits), query).map(({ workspace, name, path }) => (
				<CommandItem
					hint={path}
					icon={workspace === here ? CheckIcon : FolderIcon}
					key={workspace}
					onPick={() => goTo(workspace)}
					title={name}
				/>
			))}
		</CommandGroup>
	);
}
