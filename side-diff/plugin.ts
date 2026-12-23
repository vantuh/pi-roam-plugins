// The maker of the plugin's names. Named outside `vantuh.` on purpose: a tool's card goes to the first plugin by name,
// and `diff.` sorts before `pi.tools`, whose edit card this one replaces.

import { plugin } from "@earendil-works/pi-roam/v1";

export const sideDiffPlugin = plugin("diff.side-by-side");
