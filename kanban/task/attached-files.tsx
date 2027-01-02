// A task's attachments on the page: a row each, a picture as its thumbnail (pressed, shown full screen), with Download
// and Delete; the files chosen for a new task; and the ways to add some: a button, a paste, a drop. The bytes come
// through the held board as blob URLs, which only an `img` and a download link ever load: a file someone attached never
// opens as a page of this origin.

import { IconButton, ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import {
	AddIcon,
	CloseIcon,
	ConfirmPopover,
	DeleteIcon,
	DownloadIcon,
	DraftIcon,
	ErrorLine,
	type Owned,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from "react";
import type { Write } from "../board/held.ts";
import type { Attachment } from "../contract.ts";
import { messages } from "../messages.ts";
import { attachFile, bytesOf, type Reads, shrunk } from "../transfer.ts";
import styles from "./attached-files.module.css";

/** A task's attachments, in the order they were added. */
export function Attachments({
	board,
	files,
	write,
}: {
	readonly board: Reads;
	readonly files: readonly Attachment[];
	readonly write: Write | undefined;
}) {
	const { t } = useMessages(messages);
	const [viewer] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	return (
		<>
			<ul aria-label={t("attachments")} className={styles.attachments}>
				{files.map((file) => (
					<AttachmentRow
						board={board}
						file={file}
						key={file.attachment}
						onView={(picture, from) => viewer.open({ pictures: [picture], index: 0 }, from)}
						write={write}
					/>
				))}
			</ul>
			<ImageViewer.Root handle={viewer}>
				<ImageViewer.Popup className={styles.viewer} zoom={{}}>
					<ImageViewer.Picture />
					<ImageViewer.Close aria-label={t("close")} />
				</ImageViewer.Popup>
			</ImageViewer.Root>
		</>
	);
}

function AttachmentRow({
	board,
	file,
	write,
	onView,
}: {
	readonly board: Reads;
	readonly file: Attachment;
	readonly write: Write | undefined;
	readonly onView: (picture: ImageViewerItem, from: Element) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { overlap } = action;
	const { attachment, name, size, type, byAgent } = file;
	const whole = file.received === size;
	const [thumbnail, setThumbnail] = useState<string | undefined>(undefined);
	const picture = whole && type.startsWith("image/");
	useEffect(() => {
		if (!picture) return;
		let url: string | undefined;
		let gone = false;
		void overlap((ctx) => bytesOf(board, { attachment, size }, ctx)).then((read) => {
			if (gone || read.kind !== "done") return;
			url = URL.createObjectURL(new Blob([read.value], { type }));
			setThumbnail(url);
		});
		return () => {
			gone = true;
			setThumbnail(undefined);
			if (url !== undefined) URL.revokeObjectURL(url);
		};
	}, [picture, board, attachment, size, type, overlap]);
	const download = async () => {
		const read = await action.run((ctx) => bytesOf(board, file, ctx));
		if (read.kind !== "done") return;
		const url = URL.createObjectURL(new Blob([read.value]));
		const link = document.createElement("a");
		link.href = url;
		link.download = name;
		link.click();
		// The click only starts the download: its URL goes once the browser surely took it.
		setTimeout(() => URL.revokeObjectURL(url), 60_000);
	};
	return (
		<li data-kanban-attachment={attachment}>
			<div className={styles.attachment}>
				{thumbnail === undefined ? (
					<DraftIcon />
				) : (
					<button
						aria-label={t("viewPicture", name)}
						className={styles.thumbnail}
						onClick={({ currentTarget }) => {
							const image = currentTarget.querySelector("img");
							if (image === null) return;
							const { naturalWidth: width, naturalHeight: height } = image;
							onView({ src: thumbnail, alt: name, width, height, filename: name }, currentTarget);
						}}
						type="button"
					>
						<img alt="" src={thumbnail} />
					</button>
				)}
				<span className={styles.fileWords}>
					<span className={styles.fileName} title={name}>
						{name}
					</span>
					<span className={styles.fileSize}>
						{whole ? t(byAgent ? "sizeByAgent" : "size", size) : t("uploading", file.received, size)}
					</span>
				</span>
				{whole ? (
					<IconButton aria-label={t("download", name)} disabled={action.pending} onClick={() => void download()}>
						<DownloadIcon />
					</IconButton>
				) : null}
				{write === undefined ? null : (
					<ConfirmPopover
						act={t("remove")}
						onConfirm={async (ctx) => {
							await write.detach({ attachment }, ctx);
						}}
						text={name}
						title={t("remove")}
						trigger={
							<IconButton aria-label={t("detach", name)}>
								<DeleteIcon />
							</IconButton>
						}
					/>
				)}
			</div>
			<ErrorLine text={action.error} />
		</li>
	);
}

/** The files a new task will have, each with a button that takes it off again. */
export function ChosenFiles({
	files,
	onRemove,
}: {
	readonly files: readonly File[];
	readonly onRemove: (file: File) => void;
}) {
	const { t } = useMessages(messages);
	return files.length === 0 ? null : (
		<ul aria-label={t("attachments")} className={styles.attachments}>
			{files.map((file, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: two files may share a name, and a row holds no state.
				<li className={styles.attachment} key={index}>
					<DraftIcon />
					<span className={styles.fileName}>{file.name}</span>
					<span className={styles.fileSize}>{t("size", file.size)}</span>
					<IconButton aria-label={t("detach", file.name)} density="default" onClick={() => onRemove(file)}>
						<CloseIcon />
					</IconButton>
				</li>
			))}
		</ul>
	);
}

/**
 * Attaches files to tasks of `board`; `refused`: the last one that couldn't be, and the task it was for. The uploads are
 * the board's: one goes on when its task's details close.
 */
export function useUploads(board: Owned, write: Write | undefined) {
	const uploads = useAction(board);
	const [refused, setRefused] = useState<{ readonly task: string; readonly error: string } | undefined>(undefined);
	const attach =
		write === undefined
			? undefined
			: (task: string, files: readonly File[]) => {
					setRefused(undefined);
					for (const file of files)
						void uploads
							.overlap(async (ctx) => attachFile(write, task, await shrunk(file), ctx))
							.then((result) => {
								if (result.kind === "failed") setRefused({ task, error: result.error });
							});
				};
	return { attach, refused };
}

/** Picks files from this device. */
export function AttachButton({ onFiles }: { readonly onFiles: (files: readonly File[]) => void }) {
	const { t } = useMessages(messages);
	const field = useRef<HTMLInputElement>(null);
	return (
		<>
			<input
				aria-label={t("attach")}
				hidden
				multiple
				onChange={(event) => {
					onFiles([...(event.currentTarget.files ?? [])]);
					// The same file picked again is a change again.
					event.currentTarget.value = "";
				}}
				ref={field}
				type="file"
			/>
			<IconButton aria-label={t("attach")} density="default" onClick={() => field.current?.click()}>
				<AddIcon />
			</IconButton>
		</>
	);
}

/**
 * An element's handlers taking files dropped on it or pasted into it; none without `onFiles`. Around a sheet React tells
 * one event twice (its portal lies in another): the second comes prevented, by the first.
 */
export function filesTaken(onFiles: ((files: readonly File[]) => void) | undefined) {
	if (onFiles === undefined) return {};
	return {
		onDragOver: (event: DragEvent) => {
			if (event.dataTransfer.types.includes("Files")) event.preventDefault();
		},
		onDrop: (event: DragEvent) => {
			if (event.defaultPrevented || event.dataTransfer.files.length === 0) return;
			event.preventDefault();
			onFiles([...event.dataTransfer.files]);
		},
		onPaste: (event: ClipboardEvent) => {
			if (event.defaultPrevented || event.clipboardData.files.length === 0) return;
			event.preventDefault();
			onFiles([...event.clipboardData.files]);
		},
	};
}
