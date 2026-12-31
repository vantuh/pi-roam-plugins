// What the parts of the Team page (`tasks.tsx`, `landing-settings.tsx`, `models.tsx`) have in common: the frame with a
// title, and what the page is given of the team.

import { RowHeading, type ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { TeamKind } from "../contract.ts";
import styles from "./team.module.css";

/** What Pi Roam gives the page: the data named here, always current, and what this person may do with the team. */
export type TeamViewProps = ThingViewProps<typeof TeamKind, readonly ["main", "settings", "tasks"]>;
/** The methods for people who may edit the team; `undefined` for everybody else. */
export type EditRights = TeamViewProps["held"]["can"]["edit"];

export function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
	return (
		<section className={styles.part}>
			<RowHeading>{title}</RowHeading>
			{children}
		</section>
	);
}
