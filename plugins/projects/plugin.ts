// The maker of the plugin's names: each is `vantuh.projects.<short>`.

import { plugin } from "@earendil-works/pi-roam/v1";

export const projectsPlugin = plugin("vantuh.projects");

/** The Projects dashboard, a global app (Home's tile opens it). */
export const ProjectsApp = projectsPlugin.app("dashboard");
