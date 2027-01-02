// The pictures an agent looked at, small under the answer they led to. Pi Roam's row under an answer says neither whose
// it is nor which entry it belongs to, so this draws around the whole transcript too: that names the session and the
// conversation, a subagent's as well, and holds the viewer, which stays when the list lets go of a row.

import { ImageViewer, type ImageViewerHandle, type ImageViewerItem } from "@earendil-works/elanor-react";
import type { EntryId } from "@earendil-works/pi-durable";
import { defineFacet, reportError, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, type ImageReference } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	useAction,
	useHeld,
	useMessages,
	useSheet,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import {
	AnswerFoot,
	type AnswerFootProps,
	Transcript,
	type TranscriptProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
	createContext,
	type RefObject,
	use,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { useAtRest } from "../projects/at-rest.ts";
import { type Around, Guard, wrapPart } from "../projects/wrap.tsx";
import { usePicture } from "./bytes.ts";
import { messages } from "./messages.ts";
import styles from "./pictures.module.css";
import { picturesPlugin } from "./plugin.ts";
import { Conversation } from "./seen.ts";

export default defineFacet((host, self) => {
	wrapPart(host, picturesPlugin.id("transcript"), Transcript, WithPictures);
	wrapPart(host, picturesPlugin.id("foot"), AnswerFoot, Foot);
	self.contribute(Translations, messages.translations);
});

/** How many stand in the row where it is wide, and where it is narrow (`pictures.module.css`). */
const WIDE = 6;
const NARROW = 3;
/** The size of a picture whose own the server couldn't tell. */
const UNKNOWN = { width: 1600, height: 1000 };

type Picture = ImageViewerItem & { readonly image: ImageReference; readonly small: { src?: string | undefined } };

type Shared = {
	readonly at: { readonly session: SessionId; readonly conversation: ConversationKey };
	readonly held: Conversation;
	readonly viewer: ImageViewerHandle<Picture>;
};

const InTranscript = createContext<Shared | undefined>(undefined);

/** The transcript, with what the rows under its answers share. */
function WithPictures({ BuiltIn, ...props }: Around<TranscriptProps>) {
	const { session, conversation } = props;
	const shared = useMemo<Shared | undefined>(
		() =>
			conversation && {
				at: { session, conversation },
				held: new Conversation(),
				viewer: ImageViewer.createHandle<Picture>(),
			},
		[session, conversation],
	);
	return (
		<InTranscript value={shared}>
			<BuiltIn {...props} />
			{shared === undefined ? null : (
				<Guard fallback={null} what="pictures: the viewer">
					<Follow {...shared} />
					<Viewer {...shared} />
				</Guard>
			)}
		</InTranscript>
	);
}

const READ_VIEW = ["view"] as const;
const READ_NONE = [] as const;

/** Takes in the entries that come while the transcript shows; by itself, as the view changes with every word. */
function Follow({ at, held }: Shared) {
	const hold = useHeld(AgentConversation, at, READ_VIEW);
	const view = hold.kind === "ready" ? (hold.held.data.view as ConversationView | null) : null;
	const entries = view?.entries;
	const newest = useEffectEvent(() => view && held.merge(view));
	// biome-ignore lint/correctness/useExhaustiveDependencies: the view is taken in anew only when its entries changed.
	useLayoutEffect(() => {
		newest();
	}, [entries, held]);
	return null;
}

/** The built-in row under an answer, the pictures before it. */
function Foot({ BuiltIn, ...props }: AnswerFootProps) {
	const shared = use(InTranscript);
	return (
		<>
			{shared === undefined || props.time === null ? null : (
				<Row {...shared} answered={Date.parse(props.time.dateTime)} arrived={props.arrived} />
			)}
			<BuiltIn {...props} BuiltIn={BuiltIn} />
		</>
	);
}

/** The last pictures, as the first ones are mostly attempts, and before them a key to all; nothing where there are none. */
function Row({ answered, arrived, ...shared }: Shared & { readonly answered: number; readonly arrived: boolean }) {
	const { t } = useMessages(messages);
	const { at, held, viewer } = shared;
	const found = useSyncExternalStore(held.subscribe, () => held.seen(answered));
	const row = useRef<HTMLDivElement>(null);
	const whole = found !== undefined && found.before === undefined;
	const seen = useAtRest(row, found, whole);
	const near = useNear(row, !whole, "300%");
	const hold = useHeld(AgentConversation, at, READ_NONE);
	const read = hold.kind === "ready" ? hold.held.can.read : undefined;
	const { overlap } = useAction(hold.kind === "ready" ? hold.held : undefined);
	const complete = useEffectEvent(() =>
		held.complete(answered, entryAround(row.current), async (query) => {
			const page = await overlap((ctx) => read!.entries(query, ctx));
			if (page.kind === "failed") throw new Error(page.error);
			return page.value;
		}),
	);
	const missing = near && !whole && read !== undefined;
	useEffect(() => {
		if (missing) complete().catch((error: unknown) => reportError("pictures: earlier entries", error));
	}, [missing]);
	const images = seen?.pictures;
	const pictures = useMemo(
		() =>
			(images ?? []).map(
				(image): Picture => ({
					src: "",
					// The viewer says its place, and nothing more is known of it.
					alt: "",
					width: image.width ?? UNKNOWN.width,
					height: image.height ?? UNKNOWN.height,
					image,
					small: {},
				}),
			),
		[images],
	);
	const count = pictures.length;
	if (count === 0) return whole && seen === found ? null : <div ref={row} />;
	const more = (shown: number, className: string | undefined) =>
		count > shown ? (
			<ImageViewer.Trigger
				aria-label={t("all", count)}
				className={`${styles.more} ${className}`}
				handle={viewer}
				index={0}
				pictures={pictures}
			>
				+{count - shown}
			</ImageViewer.Trigger>
		) : null;
	const first = Math.max(0, count - WIDE);
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for a form.
		<div
			aria-label={t("row")}
			className={styles.row}
			data-arrived={arrived ? "" : undefined}
			data-lone={count === 1 ? "" : undefined}
			data-vantuh-pictures={count}
			ref={row}
			role="group"
		>
			<div className={styles.line}>
				{more(NARROW, styles.narrow)}
				{more(WIDE, styles.wide)}
				{pictures.slice(first).map((picture, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: counted from the start, a picture's place never changes.
					<Thumb {...shared} index={first + index} key={first + index} pictures={pictures} picture={picture} />
				))}
			</div>
		</div>
	);
}

/** What a small copy has to cover: a lone picture's height, a tall one's width (`pictures.module.css`). */
const SMALL = { width: 44, height: 132 };

function Thumb(props: Shared & { readonly picture: Picture; readonly pictures: readonly Picture[]; index: number }) {
	const { t } = useMessages(messages);
	const { at, picture, pictures, index, viewer } = props;
	const button = useRef<HTMLButtonElement>(null);
	const wanted = useNear(button, true, "100%");
	const hold = useHeld(AgentConversation, at, READ_NONE);
	const { src, failed } = usePicture(hold.kind === "ready" ? hold.held : undefined, picture.image, {
		wanted,
		small: SMALL,
	});
	// What the viewer shows of it until the picture itself is there.
	useEffect(() => {
		picture.small.src = src;
		return () => {
			picture.small.src = undefined;
		};
	}, [picture, src]);
	return (
		<ImageViewer.Trigger
			aria-label={t("pictureOf", index + 1, pictures.length)}
			className={styles.thumb}
			data-state={failed ? "failed" : src === undefined ? "loading" : "shown"}
			data-vantuh-picture={index}
			handle={viewer}
			index={index}
			pictures={pictures}
			ref={button}
			style={{ aspectRatio: `${picture.width} / ${picture.height}` }}
		>
			{failed ? <WarningIcon /> : src === undefined ? null : <img alt="" src={src} />}
		</ImageViewer.Trigger>
	);
}

/** Whether `element` came near the screen once; `asked`: whether to look at all; `margin`: how near, in screens. */
function useNear(element: RefObject<HTMLElement | null>, asked: boolean, margin: string): boolean {
	const [near, setNear] = useState(false);
	useEffect(() => {
		if (near || !asked || element.current === null) return;
		const observer = new IntersectionObserver((seen) => setNear(seen.some(({ isIntersecting }) => isIntersecting)), {
			scrollMargin: margin,
		});
		observer.observe(element.current);
		return () => observer.disconnect();
	}, [element, near, asked, margin]);
	return near;
}

/** The answer's own entry, as the transcript's list marks its rows; only an answer the page holds no entries of needs it. */
function entryAround(element: HTMLElement | null): EntryId | undefined {
	const anchor = element?.closest<HTMLElement>('[data-scroll-anchor^="entry:"]')?.dataset.scrollAnchor;
	return anchor === undefined ? undefined : (Number(anchor.slice("entry:".length)) as EntryId);
}

const SHEET = "picture";

/** All of an answer's pictures, one at a time: only the one in sight and its neighbours are read. Back closes it. */
function Viewer({ at, viewer }: Shared) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const draw = useCallback((picture: ImageViewerItem) => <Large at={at} picture={picture as Picture} />, [at]);
	return (
		<ImageViewer.Root
			handle={viewer}
			onOpenChange={(open) => (open ? sheet.open(SHEET) : sheet.close())}
			open={sheet.isOpen(SHEET)}
		>
			<ImageViewer.Popup data-vantuh-pictures-viewer="" label={(index, count) => t("pictureOf", index + 1, count)}>
				<ImageViewer.Picture renderItem={draw} />
				<ImageViewer.Count>{(index, count) => t("countOf", index + 1, count)}</ImageViewer.Count>
				<ImageViewer.Close aria-label={t("close")} />
				<ImageViewer.Previous aria-label={t("previous")} />
				<ImageViewer.Next aria-label={t("next")} />
			</ImageViewer.Popup>
		</ImageViewer.Root>
	);
}

function Large({ at, picture }: { readonly at: Shared["at"]; readonly picture: Picture }) {
	const { t } = useMessages(messages);
	const hold = useHeld(AgentConversation, at, READ_NONE);
	const { src = picture.small.src, failed } = usePicture(hold.kind === "ready" ? hold.held : undefined, picture.image);
	if (failed) return <p className={styles.failed}>{t("failed")}</p>;
	return src === undefined ? null : <img alt="" className={styles.large} draggable={false} src={src} />;
}
