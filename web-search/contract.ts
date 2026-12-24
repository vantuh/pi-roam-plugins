// The web tools kind (`vantuh.web-search.tools`): whether the session's agents get `web_search` and `web_fetch`, one
// switch each, named as the tools are (as the coding tools' switches are). Seeded in Pi with both on, so every session
// has them unless a place hides it or a nearer one overrides it. Data only: every facet imports it.

import type { IdOf } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { webSearchPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The tools' switches, in the order Settings shows them: each the name of its tool. */
export const WEB_SWITCHES = ["web_search", "web_fetch"] as const;

/** The web tools: one switch per tool; Use gives the agents those switched on. */
export const WebToolsKind = webSearchPlugin.thing("tools", toolSwitches(WEB_SWITCHES, "Web search"));

/** A web tools thing's id. */
export type WebToolsId = IdOf<typeof WebToolsKind>;
