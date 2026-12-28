// The sheet of the speech models to download: what each is good for, whose it is, and how far it is. The settings open
// it, and so does the mic while there is no model at all.

import { Button, Meter } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowList,
	RowNote,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { Dictation, type Offer } from "./contract.ts";
import styles from "./dictation.module.css";
import { messages } from "./messages.ts";

const OFFERS = ["offers"] as const;

const WORDS = {
	"parakeet-ultra": { name: "parakeet", line: "parakeetLine" },
	"whisper-turbo": { name: "whisper", line: "whisperLine" },
} as const;

export function ModelsSheet({ onClose }: { readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const hold = useHeld(Dictation, {}, OFFERS);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { overlap, error } = useAction(held);
	const dictation = held?.plain;
	// One may have come by another way since.
	useEffect(() => {
		if (dictation !== undefined) void overlap((ctx) => dictation.look(ctx));
	}, [dictation, overlap]);
	return (
		<SheetFrame onClose={onClose} title={t("getModel")}>
			<RowNote>{t("getModelNote")}</RowNote>
			<RowList data={{ "data-vantuh-dictation-models": "" }}>
				{held?.data.offers.map((offer) => (
					<ValueRow
						control={
							<State
								offer={offer}
								onDownload={() => void overlap((ctx) => held.plain.download({ id: offer.id }, ctx))}
							/>
						}
						data={{ "data-vantuh-dictation-offer": offer.phase }}
						description={
							<>
								{t(WORDS[offer.id].line)}
								{offer.problem === null ? null : <ErrorLine text={offer.problem} />}
							</>
						}
						key={offer.id}
						label={t(WORDS[offer.id].name)}
					/>
				))}
			</RowList>
			<ErrorLine text={error} />
		</SheetFrame>
	);
}

/** A model's button, how far its download is, or that it is here. */
function State({ offer, onDownload }: { readonly offer: Offer; readonly onDownload: () => void }) {
	const { t } = useMessages(messages);
	const { id, phase, percent, megabytes } = offer;
	if (phase === "here") return <span>{t("here")}</span>;
	if (phase === "downloading")
		return (
			<span className={styles.progress}>
				<Meter.Root aria-label={t("downloading", t(WORDS[id].name))} value={percent}>
					<Meter.Track>
						<Meter.Indicator />
					</Meter.Track>
				</Meter.Root>
				{`${percent}%`}
			</span>
		);
	return (
		<Button density="compact" hierarchy="secondary" onClick={onDownload}>
			{phase === "failed" ? t("again") : t("download", megabytes)}
		</Button>
	);
}
