// Recordings wait on the phone itself until they're safely on the server, so
// a bad connection (or closing the app) never loses one.
export type Recording = { audio: Blob; seconds: number };
export type QueuedNote = Recording & {
  id: string;
  // Whose note it is, in case someone else logs in on this device meanwhile.
  username: string;
  day: string;
  exerciseId: string;
};

const CHANGED = "voice-queue-changed";

function store<T>(mode: IDBTransactionMode, run: (notes: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("voice-notes", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("queue", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction("queue", mode);
      const request = run(transaction.objectStore("queue"));
      transaction.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}

export async function queuedNotes(username: string): Promise<QueuedNote[]> {
  const notes: QueuedNote[] = await store("readonly", (s) => s.getAll());
  return notes.filter((note) => note.username === username);
}

export async function enqueueNote(note: Omit<QueuedNote, "id">) {
  await store("readwrite", (s) => s.put({ ...note, id: crypto.randomUUID() }));
  window.dispatchEvent(new Event(CHANGED));
}

export async function dequeueNote(id: string) {
  await store("readwrite", (s) => s.delete(id));
  window.dispatchEvent(new Event(CHANGED));
}

export function onQueueChange(listener: () => void) {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
