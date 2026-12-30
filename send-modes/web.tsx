// Send modes, as pi-durable-agent's composer has them: while the conversation's agent works, Send grows into a split
// button naming how the message goes (Steer by default, Queue or Interrupt) with a menu to pick; idle, Send stays the
// built-in one. The composer offers no hook for its Send, so this is a `controls` part that stands in for it while busy:
// the built-in Send is hidden (Stop, shown with the field empty, stays), and the person's Send key (Enter) in the field
// sends as the mode says.
//
// - Steer: the composer's own submit (it steers).
// - Queue: the person's Queue key (Alt+Enter) pressed on the field for them, so the composer sends it as a follow-up.
// - Interrupt: the conversation's Stop, then the composer's submit; once sent, and once the run ends, back to Steer.
//   Meanwhile the message stays in the field, the button says that it waits, and no key sends; what is written since
//   stays there. A Stop that failed sends nothing and says so. A Stop takes the queued messages back into the draft, as
//   the built-in Stop does.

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
import { flushSync } from "react-dom";
import { guarded } from "../projects/wrap.tsx";
import { messages } from "./messages.ts";
import { sendModesPlugin } from "./plugin.ts";
import styles from "./send-modes.module.css";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "controls",
		part: sendModesPlugin.id("send"),
		component: guarded("send-modes", SendModes),
	});
	self.contribute(Translations, messages.translations);
});

type Mode = "steer" | "followUp" | "interrupt";

const MODES: readonly { readonly mode: Mode; readonly line: "steerLine" | "followUpLine" | "interruptLine" }[] = [
	{ mode: "steer", line: "steerLine" },
	{ mode: "followUp", line: "followUpLine" },
	{ mode: "interrupt", line: "interruptLine" },
];

/** The transcript's keys that send, by their ids: the person's bindings of them, whatever they are. */
const SEND: Command = { id: "pi.transcript.send", title: messages.message("steer") };
const QUEUE: Command = { id: "pi.transcript.queue", title: messages.message("followUp") };
const SEND_OTHER: Command = { id: "pi.transcript.send-other", title: messages.message("steer") };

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

/** The Interrupts whose Stop is out, by conversation, each with how the newest composer there goes on after it. */
const waiting = new Map<string, { readonly current: (stopped: Stopped, asked: Message) => void }>();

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
	const place = `${session}/${conversation}`;
	// Left and opened again while a Stop is out: it waits here now.
	const [stopping, setStopping] = useState(() => waiting.has(place));
	const [notice, setNotice] = useState<string | undefined>(undefined);
	const root = useRef<HTMLSpanElement>(null);
	const isSend = useKeyMatch(SEND);
	const isQueue = useKeyMatch(QUEUE);
	const isSendOther = useKeyMatch(SEND_OTHER);
	// The person's Queue key, if it is some Enter: what Queue presses for them; none, Queue isn't offered.
	const queueKey = useMemo(() => ENTERS.find((init) => isQueue(new KeyboardEvent("keydown", init))), [isQueue]);

	// An Interrupt is for the run it was picked in: the next run starts on Steer.
	if (!busy && !stopping && mode === "interrupt") setMode("steer");
	// The notice is about the message in the field: it goes with it.
	if (empty && notice !== undefined) setNotice(undefined);

	const field = () => root.current?.closest("[data-composer-field]")?.querySelector<HTMLElement>("[data-message]");

	const send = (how: Mode) => {
		if (empty) return;
		if (how === "followUp" && queueKey !== undefined) {
			field()?.dispatchEvent(new KeyboardEvent("keydown", queueKey));
			return;
		}
		if (how === "interrupt" && abort !== undefined) {
			void interrupt(abort);
			return;
		}
		actions.submit();
	};

	/** Stops the run; then the newest composer of the conversation, which has the field as it is, goes on. */
	const interrupt = async (stop: NonNullable<typeof abort>) => {
		const asked = actions.getValue();
		setNotice(undefined);
		setStopping(true);
		waiting.set(place, goesOn);
		const stopped = await overlap(stop);
		const newest = waiting.get(place) ?? goesOn;
		waiting.delete(place);
		newest.current(stopped, asked);
	};

	/** After the Stop: sends what stood in the field at the press (`asked`), as a new run. */
	const goOn = (stopped: Stopped, asked: Message) => {
		setStopping(false);
		if (stopped.kind === "failed") {
			setMode("interrupt");
			setNotice(t("notStopped", stopped.error));
			return;
		}
		setMode("steer");
		const now = actions.getValue();
		const parts = partsOf(now, asked);
		if (parts === undefined) setNotice(t("changed"));
		else if (parts.since.length === 0) actions.submit();
		// Left meanwhile with more written: it all waits in the draft, as a composer that is gone can't part it.
		else if (root.current !== null) {
			actions.insert(parts.asked, { at: { start: 0, end: parts.length } });
			actions.submit();
			// Rendered at once: the composer empties its field only then.
			flushSync(() => {});
			actions.insert(parts.since, { at: "end" });
		}
	};

	const goesOn = useRef(goOn);
	goesOn.current = goOn;
	useEffect(() => {
		if (waiting.has(place)) waiting.set(place, goesOn);
		else setStopping(false);
	}, [place]);

	// The Enter handler below reads the latest of these.
	const latest = useRef({ mode, stopping, send });
	latest.current = { mode, stopping, send };

	// The person's Send key in the field sends as the mode says: taken before the composer's own handler sees it. While
	// an Interrupt waits, every key that sends is taken: it would go to the run that is being stopped.
	const listens = busy || stopping;
	useEffect(() => {
		const panel = root.current?.closest<HTMLElement>("[data-composer]");
		if (!listens || panel === null || panel === undefined) return;
		const onKey = (event: KeyboardEvent) => {
			const { mode, stopping, send } = latest.current;
			if ((mode === "steer" && !stopping) || event.isComposing || event.defaultPrevented) return;
			const target = event.target as Element;
			const prompt = target.closest?.("[data-message]");
			if (prompt === null || prompt === undefined || prompt.hasAttribute("data-popup-open")) return;
			const sends = isSend(event) && !matchMedia(TOUCH).matches;
			if (!sends && !(stopping && (isQueue(event) || isSendOther(event)))) return;
			event.preventDefault();
			event.stopPropagation();
			if (!stopping) send(mode);
		};
		panel.addEventListener("keydown", onKey, true);
		return () => panel.removeEventListener("keydown", onKey, true);
	}, [listens, isSend, isQueue, isSendOther]);

	if (!listens && notice === undefined) return null;
	const offered = MODES.filter((each) => each.mode !== "followUp" || queueKey !== undefined).filter(
		(each) => each.mode !== "interrupt" || abort !== undefined,
	);
	const shown = offered.some((each) => each.mode === mode) ? mode : "steer";
	const line = MODES.find((each) => each.mode === shown)?.line ?? "steerLine";
	const name = t(stopping ? "stopping" : shown);
	const split = (
		<span className={styles.split} data-vantuh-send-modes={stopping ? "stopping" : shown}>
			<button
				aria-label={name}
				className={styles.send}
				disabled={empty || stopping}
				onClick={() => send(shown)}
				title={t(stopping ? "stoppingLine" : line)}
				type="button"
			>
				<ArrowUpwardIcon />
				<span>{name}</span>
			</button>
			<Menu.Root>
				<Menu.Trigger
					disabled={stopping}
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
	return (
		<span className={styles.wrap} ref={root}>
			{notice === undefined ? null : (
				<span className={styles.notice} role="alert">
					{notice}
				</span>
			)}
			{listens ? split : null}
		</span>
	);
}

type Message = ReturnType<ReturnType<typeof Composer.useActions>["getValue"]>;
type Stopped = Awaited<ReturnType<ReturnType<typeof useAction>["overlap"]>>;

/**
 * The message `asked` as it stands in the field now (`now`, `length` long), and what was written around it since;
 * `undefined` once it isn't there whole, at the start of a line: messages a Stop takes back from the queue go on lines
 * before it. A chip counts as the one it was: an upload's becomes a mention as it lands.
 */
function partsOf(now: Message, asked: Message) {
	const units = (message: Message) =>
		message.flatMap((each): Message[number][] => (typeof each === "string" ? each.split("") : [each]));
	const [all, whole] = [units(now), units(asked)];
	const isAt = (at: number) =>
		whole.every((unit, index) => {
			const other = all[at + index];
			return typeof unit === "string" ? unit === other : typeof other === "object";
		});
	for (let at = 0; at + whole.length <= all.length; at++)
		if ((at === 0 || all[at - 1] === "\n") && isAt(at))
			return {
				asked: all.slice(at, at + whole.length),
				since: [...all.slice(0, at), ...all.slice(at + whole.length)],
				length: all.length,
			};
	return undefined;
}
