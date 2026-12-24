// The maker of the plugin's names: each is `vantuh.web-search.<short>`. Imports nothing of the plugin's, so every file
// declaring a name imports it without a cycle.

import { plugin } from "@earendil-works/pi-roam/v1";

export const webSearchPlugin = plugin("vantuh.web-search");
