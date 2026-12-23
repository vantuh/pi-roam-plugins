// A signed-out head script: a field to paste a sign-in link into. A Home Screen app on iOS has storage of its own (not
// Safari's) and no address bar, so a link opened in Safari never signs it in. Opening the pasted link's path and
// fragment at this page's own origin runs the sign-in page inside the app, which keeps the token in the app's storage.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { pwaSignInPlugin } from "./plugin.ts";

// The theme plugin (Catppuccin) doesn't run on a signed-out page, so its colours are here: Mocha for dark, Latte for
// light, by the chrome's remembered theme on <html> (else the device). Styled through CSSOM only: the CSP allows no
// inline style. Square corners, the composer's look: crust behind a surface1 frame that turns mauve while you write,
// the button a filled mauve square with its words in crust.
const SCRIPT = `(() => {
	const PALETTES = {
		dark: { text: "#cdd6f4", overlay0: "#6c7086", surface1: "#45475a", crust: "#11111b", mauve: "#cba6f7", red: "#f38ba8" },
		light: { text: "#4c4f69", overlay0: "#9ca0b0", surface1: "#bcc0cc", crust: "#dce0e8", mauve: "#8839ef", red: "#d20f39" },
	};
	const device = matchMedia("(prefers-color-scheme: dark)");
	const palette = () => {
		const chosen = document.documentElement.dataset.colorScheme;
		return PALETTES[chosen === "light" || chosen === "dark" ? chosen : device.matches ? "dark" : "light"];
	};
	const build = () => {
		const form = document.createElement("form");
		Object.assign(form.style, {
			position: "fixed", left: "16px", right: "16px", bottom: "calc(24px + env(safe-area-inset-bottom))",
			zIndex: "2147483647", display: "flex", gap: "8px", maxWidth: "560px", margin: "0 auto",
			font: "15px ui-sans-serif, system-ui, -apple-system, sans-serif",
		});
		const input = document.createElement("input");
		input.type = "url";
		input.placeholder = "Paste a sign-in link";
		input.autocomplete = "off";
		input.setAttribute("autocapitalize", "off");
		Object.assign(input.style, {
			flex: "1", minWidth: "0", padding: "10px 12px", borderRadius: "0", borderWidth: "1px", borderStyle: "solid",
			font: "inherit", fontSize: "16px", outline: "none", transition: "border-color 120ms ease",
		});
		const button = document.createElement("button");
		button.type = "submit";
		button.textContent = "Sign in";
		Object.assign(button.style, {
			padding: "10px 16px", borderRadius: "0", border: "0", font: "inherit", fontWeight: "600", cursor: "pointer",
		});
		let error = false;
		const paint = () => {
			const c = palette();
			const focused = document.activeElement === input;
			Object.assign(input.style, {
				background: c.crust, color: c.text, caretColor: c.mauve,
				borderColor: error ? c.red : focused ? c.mauve : c.surface1,
			});
			Object.assign(button.style, { background: c.mauve, color: c.crust, opacity: input.value.trim() ? "1" : "0.4" });
		};
		const refuse = (words) => { input.value = ""; input.placeholder = words; error = true; paint(); };
		input.addEventListener("focus", paint);
		input.addEventListener("blur", paint);
		input.addEventListener("input", () => { error = false; paint(); });
		device.addEventListener("change", paint);
		form.append(input, button);
		form.addEventListener("submit", (event) => {
			event.preventDefault();
			let url;
			try { url = new URL(input.value.trim()); } catch { refuse("Not a link"); return; }
			if (!/^\\/(_pi-roam|_p4)\\/(sign-in|invite)\\//.test(url.pathname)) { refuse("Not a sign-in link"); return; }
			// This origin, not the link's: the token must land in this app's storage.
			location.assign(location.origin + url.pathname + url.search + url.hash);
		});
		paint();
		document.body.append(form);
	};
	if (document.body) build(); else document.addEventListener("DOMContentLoaded", build, { once: true });
})();`;

export default defineFacet((host) => {
	contribute(host, pwaSignInPlugin.id("paste-link"), (self) => {
		self.contribute(PageHeadScripts, { source: SCRIPT, when: "signedOut" });
	});
});
