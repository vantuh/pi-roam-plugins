// What the three parts of the Team page (`tasks.tsx`, `memories.tsx`, `landing-settings.tsx`) have in common: the frame with a
// title, and what the page is given of the team.

import { RowHeading, type ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { TeamKind } from "../contract.ts";
import styles from "./team.module.css";

export type Props = ThingViewProps<typeof TeamKind, readonly ["main", "settings", "tasks", "memory"]>;
export type Edit = Props["held"]["can"]["edit"];

export function Part({
	title,
	end,
	children,
}: {
	readonly title: string;
	/** What can be done with the whole part, beside its title. */
	readonly end?: ReactNode;
	readonly children: ReactNode;
}) {
	return (
		<section className={styles.part}>
			<div className={styles.head}>
				<RowHeading>{title}</RowHeading>
				{end}
			</div>
			{children}
		</section>
	);
}
