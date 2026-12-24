// Send modes, as pi-durable-agent's composer has them: while the conversation's agent works, Send grows into a split
// button naming how the message goes (Steer by default, Queue or Interrupt) with a menu to pick; idle, Send stays the
// built-in one. The composer offers no hook for its Send, so this is a `controls` part that stands in for it while busy:
// the built-in Send is hidden (Stop, shown with the field empty, stays), and the person's Send key (Enter) in the field
// sends as the mode says.
//
// - Steer: the composer's own submit (it steers).
// - Queue: the person's Queue key (Alt+Enter) pressed on the field for them, so the composer sends it as a follow-up.
// - Interrupt: the conversation's Stop, then the composer's submit; once sent, and once the run ends, back to Steer.
//   A Stop takes the queued messages back into the draft, as the built-in Stop does.

import { Composer } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	ArrowUpwardIcon,
	CheckIcon,
	type Command,
	type ConversationView,
	ExpandMoreIcon,
	type LiveState,
	Menu,
	useAction,
	useHeld,
	useKeyMatch,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo, useRef, useState } from "react";
import { messages } from "./messages.ts";
import { sendModesPlugin } from "./plugin.ts";
import styles from "./send-modes.module.css";

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "controls", part: sendModesPlugin.id("send"), component: SendModes });
	self.contribute(Translations, messages.translations);
});

type Mode = "steer" | "followUp" | "interrupt";

const MODES: readonly { readonly mode: Mode; readonly line: "steerLine" | "followUpLine" | "interruptLine" }[] = [
	{ mode: "steer", line: "steerLine" },
	{ mode: "followUp", line: "followUpLine" },
	{ mode: "interrupt", line: "interruptLine" },
];

/** The transcript's Send and Queue keys, by their ids: the person's bindings of them, whatever they are. */
const SEND: Command = { id: "pi.transcript.send", title: messages.message("steer") };
const QUEUE: Command = { id: "pi.transcript.queue", title: messages.message("followUp") };

const READ = ["view"] as const;

/** A touch screen: Enter adds a line there, only the button sends (the transcript's own rule). */
const TOUCH = "(pointer: coarse)";

/** Enter with each set of modifiers: one of them is the person's Queue key, as a press on the field. */
const ENTERS: readonly KeyboardEventInit[] = Array.from({ length: 16 }, (_, bits) => ({
	key: "Enter",
	code: "Enter",
	altKey: (bits & 1) !== 0,
	shiftKey: (bits & 2) !== 0,
	ctrlKey: (bits & 4) !== 0,
	metaKey: (bits & 8) !== 0,
	bubbles: true,
	cancelable: true,
}));

/** The split Send while the composer's conversation is busy; nothing otherwise (the built-in Send shows). */
function SendModes({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	const hold = useHeld(
		AgentConversation,
		session === undefined || conversation === undefined ? undefined : { session, conversation },
		READ,
	);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const view = held?.data.view as ConversationView | null | undefined;
	const busy = (view?.docs["pi.live"] as LiveState | undefined)?.run !== undefined;
	const abort = held?.can.stop?.abort;
	const { overlap } = useAction(held);
	const actions = Composer.useActions();
	const { empty } = Composer.useStatus();
	const { t } = useMessages(messages);
	const [mode, setMode] = useState<Mode>("steer");
	const root = useRef<HTMLSpanElement>(null);
	const isSend = useKeyMatch(SEND);
	const isQueue = useKeyMatch(QUEUE);
	// The person's Queue key, if it is some Enter: what Queue presses for them; none, Queue isn't offered.
	const queueKey = useMemo(() => ENTERS.find((init) => isQueue(new KeyboardEvent("keydown", init))), [isQueue]);

	// An Interrupt is for the run it was picked in: the next run starts on Steer.
	if (!busy && mode === "interrupt") setMode("steer");

	const field = () => root.current?.closest("[data-composer-field]")?.querySelector<HTMLElement>("[data-message]");

	const send = (how: Mode) => {
		if (empty) return;
		if (how === "followUp" && queueKey !== undefined) {
			field()?.dispatchEvent(new KeyboardEvent("keydown", queueKey));
			return;
		}
		if (how === "interrupt" && abort !== undefined) {
			setMode("steer");
			// Sent once the run stopped, as a new run (a failed Stop: it steers the run still going).
			void overlap(abort).then(() => actions.submit());
			return;
		}
		actions.submit();
	};
	// The Enter handler below reads the latest of these.
	const latest = useRef({ mode, send });
	latest.current = { mode, send };

	// The person's Send key in the field sends as the mode says: taken before the composer's own handler sees it.
	useEffect(() => {
		const panel = root.current?.closest<HTMLElement>("[data-composer]");
		if (!busy || panel === null || panel === undefined) return;
		const onKey = (event: KeyboardEvent) => {
			const { mode, send } = latest.current;
			if (mode === "steer" || event.isComposing || event.defaultPrevented || matchMedia(TOUCH).matches) return;
			const target = event.target as Element;
			const prompt = target.closest?.("[data-message]");
			if (prompt === null || prompt === undefined || prompt.hasAttribute("data-popup-open")) return;
			if (!isSend(event)) return;
			event.preventDefault();
			event.stopPropagation();
			send(mode);
		};
		panel.addEventListener("keydown", onKey, true);
		return () => panel.removeEventListener("keydown", onKey, true);
	}, [busy, isSend]);

	if (!busy) return null;
	const offered = MODES.filter((each) => each.mode !== "followUp" || queueKey !== undefined).filter(
		(each) => each.mode !== "interrupt" || abort !== undefined,
	);
	const shown = offered.some((each) => each.mode === mode) ? mode : "steer";
	const line = MODES.find((each) => each.mode === shown)?.line ?? "steerLine";
	return (
		<span className={styles.split} data-vantuh-send-modes={shown} ref={root}>
			<button
				aria-label={t(shown)}
				className={styles.send}
				disabled={empty}
				onClick={() => send(shown)}
				title={t(line)}
				type="button"
			>
				<ArrowUpwardIcon />
				<span>{t(shown)}</span>
			</button>
			<Menu.Root>
				<Menu.Trigger
					render={<button aria-label={t("how")} className={styles.more} title={t("how")} type="button" />}
				>
					<ExpandMoreIcon />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end" side="top" sideOffset={4}>
						<Menu.Popup
							className={styles.menu}
							// The mode belongs to the message being written: back to the text, but on a touch screen.
							finalFocus={() => {
								if (!matchMedia(TOUCH).matches) actions.focus({ at: "caret" });
								return false;
							}}
						>
							{offered.map((each) => (
								<Menu.Item
									data-vantuh-send-mode={each.mode}
									icon={each.mode === shown ? <CheckIcon /> : <span className={styles.blank} />}
									key={each.mode}
									onClick={() => setMode(each.mode)}
								>
									<span className={styles.item}>
										<span>{t(each.mode)}</span>
										<span className={styles.line}>{t(each.line)}</span>
									</span>
								</Menu.Item>
							))}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</span>
	);
}
