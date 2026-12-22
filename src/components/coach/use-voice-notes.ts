"use client";

import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc/client";
import { dequeueNote, onQueueChange, queuedNotes, toBase64, type QueuedNote } from "./voice-queue";

const RETRY_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 90_000;

// The signed-in user's recordings still waiting on this device.
export function useQueuedNotes(username: string | undefined): QueuedNote[] {
  const [notes, setNotes] = useState<QueuedNote[]>([]);
  useEffect(() => {
    if (!username) return;
    let current = true;
    const load = () =>
      queuedNotes(username).then(
        (loaded) => current && setNotes(loaded),
        () => {},
      );
    load();
    const stop = onQueueChange(load);
    return () => {
      current = false;
      stop();
    };
  }, [username]);
  return notes;
}

// Uploads waiting recordings whenever there's a chance: right away, when the
// phone is back online, and every half minute as long as any are left.
// Mounted once, on Today.
export function useVoiceUpload(username: string | undefined) {
  const utils = trpc.useUtils();
  const waiting = useQueuedNotes(username);
  const busy = useRef(false);

  useEffect(() => {
    if (!username || waiting.length === 0) return;

    async function upload() {
      if (busy.current || !navigator.onLine) return;
      busy.current = true;
      try {
        for (const note of await queuedNotes(username!)) {
          const { id, day, exerciseId, seconds, audio } = note;
          // The id makes a repeated upload harmless, should only the answer
          // have been lost.
          await utils.client.coach.addVoiceNote.mutate(
            { id, day, exerciseId, seconds, mimeType: audio.type, audio: await toBase64(audio) },
            { signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) },
          );
          await utils.coach.overview.invalidate();
          await dequeueNote(id);
        }
      } catch {
        // Stays in the queue for the next try.
      } finally {
        busy.current = false;
      }
    }

    upload();
    const timer = setInterval(upload, RETRY_MS);
    window.addEventListener("online", upload);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", upload);
    };
  }, [username, waiting, utils]);
}
