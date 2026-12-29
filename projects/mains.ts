// Where another plugin names a project's main session, which the dashboard's link to the project then opens: `../team`
// does, by a declaration of its own copy of this file. None named, the link leads where a pick in the sidebar does.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** A project's main session, by the project; whoever sets it sets it back to `null` as it goes. */
export const MainSession = plugin("vantuh.projects").pageSlot<string | null>("main-session", { initial: null });
