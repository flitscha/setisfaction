"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { MAX_VOICE_SECONDS } from "@/lib/coach";
import { useT } from "@/lib/i18n/context";
import type { Recording } from "./voice-queue";

export function formatSeconds(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Tap to record, tap again to finish. Leaving the page finishes it too, so
// nothing that was said gets lost.
export function VoiceRecorder({ onRecorded }: { onRecorded: (recording: Recording) => void }) {
  const t = useT();
  const recorder = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "recording">("idle");
  const [seconds, setSeconds] = useState(0);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_VOICE_SECONDS && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  async function start() {
    setFailed(false);
    setSeconds(0);
    setState("starting");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream?.getTracks().forEach((track) => track.stop());
      if (!mounted.current) return release();

      // Speech stays clear at this rate, and a minute is only about 200 kB.
      const next = new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      next.ondataavailable = (event) => chunks.push(event.data);
      next.onstop = () => {
        release();
        if (mounted.current) setState("idle");
        const audio = new Blob(chunks, { type: next.mimeType });
        const length = Math.round((Date.now() - startedAt) / 1000);
        // Anything shorter was a slip of the finger.
        if (audio.size > 0 && length >= 1) onRecorded({ audio, seconds: Math.min(length, MAX_VOICE_SECONDS) });
      };
      recorder.current = next;
      next.start();
      setState("recording");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (!mounted.current) return;
      setState("idle");
      setFailed(true);
    }
  }

  const recording = state === "recording";
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={state === "starting"}
        onClick={() => (recording ? recorder.current?.stop() : start())}
        className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 min-h-11 text-sm ${
          recording ? "border-red-500 text-red-600 dark:text-red-400" : "border-card-border text-muted hover:text-foreground"
        }`}
      >
        {recording ? <Square size={14} className="fill-current animate-pulse" /> : <Mic size={16} />}
        {recording ? t("voice.stop", { time: formatSeconds(seconds) }) : t("voice.start")}
      </button>
      {failed && <p className="text-sm text-muted text-right">{t("voice.blocked")}</p>}
    </div>
  );
}
