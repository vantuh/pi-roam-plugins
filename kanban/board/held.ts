// What the page holds of a board, and the calls it may make there.

import type { ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import type { BoardKind } from "../contract.ts";

export const BOARD_READ = ["tasks", "attachments"] as const;

type Can = ThingViewProps<typeof BoardKind, typeof BOARD_READ>["held"]["can"];

/** The calls a write grant gives. */
export type Write = NonNullable<Can["write"]>;

/** The call a dispatch grant gives (people only). */
export type Dispatch = NonNullable<Can["dispatch"]>;
