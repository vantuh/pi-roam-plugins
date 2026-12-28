// The sheet of the first press, while the voices aren't on the machine: what is downloaded, where it stays and what the
// voices' licence asks, with the button that accepts it and starts the download; then how far that is.

import { Button, Link, Meter, Text } from "@earendil-works/elanor-react";
import { ErrorLine, type Held, SheetFrame, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Voice } from "./contract.ts";
import { LICENCE_URL } from "./files.ts";
import { messages } from "./messages.ts";
import styles from "./read-aloud.module.css";

const TITLES = {
	missing: "setUpTitle",
	downloading: "downloadingTitle",
	ready: "readyTitle",
	failed: "failedTitle",
	unsupported: "failedTitle",
} as const;

export function SetUpSheet({
	voice,
	onClose,
}: {
	readonly voice: Held<typeof Voice, readonly ["status"]>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { phase, percent, problem } = voice.data.status;
	const action = useAction(voice);
	const asks = phase === "missing" || phase === "failed";
	return (
		<SheetFrame onClose={onClose} title={t(TITLES[phase])}>
			<div className={styles.setUp} data-vantuh-read-aloud-set-up={phase}>
				{phase === "missing" ? <Terms /> : null}
				{phase === "failed" ? <ErrorLine text={problem ?? ""} /> : null}
				{phase === "ready" ? <Text>{t("ready")}</Text> : null}
				{phase === "downloading" ? (
					<>
						<Meter.Root aria-label={t("downloadingTitle")} value={percent}>
							<Meter.Track>
								<Meter.Indicator />
							</Meter.Track>
						</Meter.Root>
						<Text>{t("downloading", percent)}</Text>
					</>
				) : null}
				<ErrorLine text={action.error} />
				<div className={styles.acts}>
					<Button hierarchy={asks ? "secondary" : "primary"} onClick={onClose}>
						{t(asks ? "notNow" : "close")}
					</Button>
					{asks ? (
						<Button
							disabled={action.pending}
							hierarchy="primary"
							onClick={() => void action.overlap((ctx) => voice.plain.setUp(ctx))}
						>
							{t(phase === "failed" ? "again" : "accept")}
						</Button>
					) : null}
				</div>
			</div>
		</SheetFrame>
	);
}

/** What is downloaded, where it stays, and what the licence asks. */
function Terms() {
	const { t } = useMessages(messages);
	return (
		<>
			<Text>{t("setUpWhat")}</Text>
			<Text>{t("setUpLicence")}</Text>
			<ul className={styles.uses}>
				{t("setUpRestrictions")
					.split("\n")
					.map((line) => (
						<li key={line}>{line}</li>
					))}
			</ul>
			<Text>
				{t("setUpWhole")}{" "}
				<Link href={LICENCE_URL} rel="noopener noreferrer" target="_blank">
					{t("setUpRead")}
				</Link>
				.
			</Text>
		</>
	);
}
