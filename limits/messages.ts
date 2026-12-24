// The plugin's texts: the footer's meter and the popover.

import { limitsPlugin } from "./plugin.ts";

/** "2d 3h", "3h 12m", "12m". */
function span(ms: number): string {
	const minutes = Math.max(0, Math.round(ms / 60_000));
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const parts = days > 0 ? [`${days}d`] : [];
	if (hours > 0) parts.push(`${hours}h`);
	if (days === 0) parts.push(`${minutes % 60}m`);
	return parts.join(" ");
}

export const messages = limitsPlugin.messages({
	en: {
		title: "Provider usage",
		refresh: "Refresh",
		none: "No signed-in provider reports limits. pi's and Kiro's sign-ins on this machine are read.",
		loading: "Reading the limits…",
		percent: (pct: number) => `${Math.round(pct)}%`,
		resetsIn: (ms: number) => `resets in ${span(ms)}`,
		meterName: (provider: string, window: string, pct: number, resets: string) =>
			`${provider}: ${Math.round(pct)}% used (${window}). ${resets}. Show every provider's limits`,
		meterNameNone: "Provider usage: show every provider's limits",
		resets: (left: number) => `Limit resets: ${left}`,
		resetsTitle: "Limit resets",
		resetsLine: "A reset refills the limits it names at once.",
		grantLine: (left: number, total: number) => `${left} of ${total} left`,
		useBy: (date: string) => `use by ${date}`,
		notUsable: "not usable now",
		use: "Use",
		confirmTitle: "Use this reset?",
		confirmText: (label: string) => `${label}. It refills your limits now and can't be undone.`,
		confirm: "Yes, use it",
		ringName: (provider: string, summary: string) => `${provider} limits used: ${summary}`,
		updated: (ms: number) => (ms < 60_000 ? "Updated just now" : `Updated ${span(ms)} ago`),
		group: "Usage limits",
		look: "Where they show",
		lookLine:
			"Rings at the foot of the sidebar, every provider at once; or a meter in the composer's footer, the conversation's provider.",
		rail: "Sidebar rings",
		composer: "Composer meter",
		left: (ms: number) => `↺ ${span(ms)}`,
	},
});

/** The footer's short name of a window. */
export const SHORT: Readonly<Record<string, string>> = { "5 hours": "5h", Credits: "Cred." };
