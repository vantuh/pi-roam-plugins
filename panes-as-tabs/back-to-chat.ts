// The key again while its pane is the one shown goes back to the chat: the session area's focused view
// (`data-coding-area` on its element, the pane's id) is that pane, so the chat's tab is pressed (`data-pane-tab`), as a
// press on it would, and the composer gets the focus once the chat shows. The coding app gives its tabs' moves only
// inside its area, so this reads its marks on the page; a change of them in Pi Roam leaves the key opening its pane
// only, nothing worse. On a phone (chips, no tab) it does nothing.

/** The chat's pane id, as the area names it. */
const TRANSCRIPT = "transcript";

/** How long the chat may take to show before the composer's focus is given up. */
const WAIT_MS = 1000;

/**
 * Whether session `session` shows pane `pane` now; if so, shows the chat instead and focuses its composer (see the
 * file's head). `false`: nothing done, the key opens its pane.
 */
export function backToChat(session: string, pane: string): boolean {
	const frame = document.querySelector(`[data-coding-session="${CSS.escape(session)}"]`);
	const area = frame?.querySelector("[data-coding-area]");
	if (frame == null || area?.getAttribute("data-coding-area") !== pane) return false;
	const tab = frame.querySelector<HTMLElement>(
		`[data-pane-tab="${TRANSCRIPT}"] [role="tab"], [data-pane-tab="${TRANSCRIPT}"] button`,
	);
	if (tab === null) return false;
	tab.click();
	const until = performance.now() + WAIT_MS;
	const step = () => {
		const field = frame.querySelector<HTMLElement>(
			"[data-composer-field] textarea, [data-composer-field] [contenteditable]",
		);
		if (area.getAttribute("data-coding-area") === TRANSCRIPT && field !== null && field.getClientRects().length > 0) {
			field.focus({ preventScroll: true });
			return;
		}
		if (performance.now() < until) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
	return true;
}
