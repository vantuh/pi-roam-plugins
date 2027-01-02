// The frame around a task's details: Pi's own sheet, a modal amid the screen or, on a phone, the whole of it.

import { SheetFrame, useSheet } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

/**
 * A task's details over the board, open while mounted; `onClose` once the person closed it (Close, Escape, a press
 * outside, Back, a swipe), never when the board took it away itself.
 */
export function TaskSheet({
	title,
	onClose,
	children,
}: {
	readonly title: string;
	readonly onClose: () => void;
	readonly children: ReactNode;
}) {
	const { open, close, isOpen } = useSheet();
	const closed = useRef<(() => void) | undefined>(undefined);
	// A layout effect's cleanup runs before the sheet's release at the unmount, which ends the sheet.
	useLayoutEffect(() => {
		closed.current = onClose;
		return () => {
			closed.current = undefined;
		};
	}, [onClose]);
	useEffect(() => open("task", { ended: () => closed.current?.() }), [open]);
	return isOpen("task") ? (
		<SheetFrame onClose={close} title={title}>
			{children}
		</SheetFrame>
	) : null;
}
