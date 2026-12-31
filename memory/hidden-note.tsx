// What a chat shows of a note to the model: nothing. Without a component for its kind of entry, Pi Roam would show an empty
// message by "Someone".

import styles from "./hidden-note.module.css";

export function HiddenNote() {
	return <span className={styles.note} hidden />;
}
