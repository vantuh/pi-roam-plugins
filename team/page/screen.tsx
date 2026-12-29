// The Team page: the button that opens Main, and below it the page's three parts: the tasks, what Main remembers, and
// how work lands.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "../messages.ts";
import { LandingSettings } from "./landing-settings.tsx";
import { Memories } from "./memories.tsx";
import type { TeamViewProps } from "./part.tsx";
import { Tasks } from "./tasks.tsx";
import styles from "./team.module.css";

export function TeamScreen({ held }: TeamViewProps) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const { read, use, edit } = held.can;
	const { settings, tasks, memory } = held.data;
	const openMain = async () => {
		const opened = await action.run((ctx) => use!.open({}, ctx));
		if (opened.kind === "done") links.open({ kind: "workspace", workspace: opened.value.session });
	};
	return (
		<div className={styles.page} data-team-screen="">
			<div className={styles.column}>
				{use === undefined ? null : (
					<div>
						<Button hierarchy="primary" onClick={() => void openMain()} pending={action.pending}>
							{t("openMain")}
						</Button>
					</div>
				)}
				<ErrorLine text={action.error} />
				<Tasks edit={edit} tasks={tasks.rows} />
				<Memories edit={edit} memory={memory} read={read!} />
				<LandingSettings edit={edit} key={JSON.stringify(settings)} settings={settings} />
			</div>
		</div>
	);
}
