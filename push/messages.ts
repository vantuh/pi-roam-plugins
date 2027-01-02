// The plugin's texts: the Notifications section of the person's settings.

import { pushPlugin } from "./plugin.ts";

export const messages = pushPlugin.messages({
	en: {
		section: "Notifications",
		thisDevice: "Notify this device",
		on: "A notification comes when a session's agent finishes, unless you are at Pi then, on any device.",
		off: "Get a notification on this device when a session's agent finishes.",
		contact: "Contact",
		contactLine: "For the push services to reach this Pi's owner: an email, or an https address on a public name.",
		ownersOnly: "Only this Pi's owners can get notifications.",
		insecure: "Notifications need a secure address: https, or localhost.",
		unsupported:
			"This app can't receive push notifications. On iPhone and iPad, add Pi to the Home Screen and open it from there.",
		denied: "Notifications are blocked for this site. Allow them in the browser's or the system's settings.",
		notChecked: (why: string) => `Couldn't check this device. Reload the page to try again: ${why}`,
		notAllowed: "Notifications weren't allowed.",
		notActive: "The notifications worker didn't start. Reload the page and try again.",
		incomplete: "The browser gave an incomplete subscription.",
	},
});
