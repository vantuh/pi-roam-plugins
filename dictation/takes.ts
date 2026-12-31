// The recordings whose words don't stand in their field yet, in this browser's IndexedDB: a page that reloads or that the
// phone ends finds them again. Each belongs to a place, the field it was said for. It goes as its words go in, or as the
// person throws it away. Other plugins that show the mic say when a field is over (`endPlace`).

/** A recording as the browser made it, and the place its words go to. */
export type Take = { readonly id: string; readonly place: string; readonly sound: ArrayBuffer; readonly type: string };

const STORE = "takes";

/** Said on the window when takes came to a place behind the back of the mic that may stand there. */
export const TAKES_CAME = "vantuh-dictation-takes-came";

/** Every take of `place`, the oldest first. */
export async function takesOf(place: string): Promise<Take[]> {
	let found: (Take & { readonly at: number })[] = [];
	await change("readonly", (store) => {
		const asked = store.index("place").getAll(place);
		asked.onsuccess = () => {
			found = asked.result;
		};
	});
	return found.sort((a, b) => a.at - b.at);
}

export function saveTake(take: Take): Promise<void> {
	return change("readwrite", (store) => store.put({ ...take, at: Date.now() }));
}

export function dropTake(id: string): Promise<void> {
	return change("readwrite", (store) => store.delete(id));
}

/**
 * Runs `use` on take `id` and drops it if that answers `true`; nothing if it is gone. All in one transaction, so of two
 * windows with the same take only one uses it.
 */
export function spendTake(id: string, use: () => boolean): Promise<void> {
	return change("readwrite", (store) => {
		const asked = store.getKey(id);
		asked.onsuccess = () => {
			if (asked.result !== undefined && use()) store.delete(id);
		};
	});
}

const lockOf = (place: string) => `vantuh.dictation ${place}`;

/** Says that something is being said for `place`, until the answer is called: once it is saved, or there is nothing. */
export function saying(place: string): () => void {
	let over = () => {};
	const until = new Promise<void>((resolve) => {
		over = resolve;
	});
	void navigator.locks.request(lockOf(place), { mode: "shared" }, () => until);
	return over;
}

/**
 * The field at `from` is over: what waits for it goes to the one at `to`, or away where there is none. A recording that
 * still runs, as the mic leaves with its field, is waited for.
 */
export async function endPlace(from: string, to: string | undefined): Promise<void> {
	// Only a page at a secure address has locks, and a microphone.
	if (!isSecureContext) return;
	await navigator.locks.request(lockOf(from), () =>
		change("readwrite", (store) => {
			const asked = store.index("place").getAll(from);
			asked.onsuccess = () => {
				for (const take of asked.result) {
					if (to === undefined) store.delete(take.id);
					else store.put({ ...take, place: to });
				}
			};
		}),
	);
	window.dispatchEvent(new Event(TAKES_CAME));
}

/** One transaction on the store, done once it is on the disk. */
async function change(mode: IDBTransactionMode, act: (store: IDBObjectStore) => void): Promise<void> {
	const database = await new Promise<IDBDatabase>((resolve, reject) => {
		const asked = indexedDB.open("vantuh.dictation", 1);
		asked.onupgradeneeded = () => {
			asked.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("place", "place");
		};
		asked.onsuccess = () => resolve(asked.result);
		asked.onerror = () => reject(asked.error);
	});
	try {
		await new Promise<void>((resolve, reject) => {
			const transaction = database.transaction(STORE, mode);
			transaction.oncomplete = () => resolve();
			transaction.onabort = () => reject(transaction.error);
			act(transaction.objectStore(STORE));
		});
	} finally {
		database.close();
	}
}
