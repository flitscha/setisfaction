"use client";

import { useEffect, useRef, useState } from "react";
import { CloudOff, Pause, Play, X } from "lucide-react";
import { useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";
import { useQueuedNotes } from "./use-voice-notes";
import { dequeueNote } from "./voice-queue";
import { formatSeconds } from "./voice-recorder";

type Uploaded = { id: string; exerciseId: string; seconds: number };
type Item = { id: string; seconds: number; audio: Blob | null };

// Today's recordings for one exercise that haven't been turned into text yet,
// whether they've already been uploaded or not.
export function VoiceNoteList({
  username,
  day,
  exerciseId,
  uploaded,
  isReadOnly,
}: {
  username: string | undefined;
  day: string;
  exerciseId: string;
  uploaded: Uploaded[];
  isReadOnly: boolean;
}) {
  const waiting = useQueuedNotes(isReadOnly ? undefined : username).filter((n) => n.exerciseId === exerciseId && n.day === day);
  const items: Item[] = [
    ...uploaded.filter((n) => n.exerciseId === exerciseId).map((n) => ({ ...n, audio: null })),
    // For a moment a note can be in both places.
    ...waiting.filter((n) => !uploaded.some((u) => u.id === n.id)),
  ];
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <VoiceNote key={item.id} item={item} isReadOnly={isReadOnly} />
      ))}
    </div>
  );
}

function VoiceNote({ item, isReadOnly }: { item: Item; isReadOnly: boolean }) {
  const t = useT();
  const utils = trpc.useUtils();
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => player.current?.pause(), []);

  async function toggle() {
    if (playing) {
      player.current?.pause();
      return;
    }
    setFailed(false);
    try {
      // Not through the query cache, which is persisted on the device.
      const saved = item.audio ? null : await utils.client.coach.voiceAudio.query({ id: item.id });
      const url = item.audio ? URL.createObjectURL(item.audio) : `data:${saved!.mimeType};base64,${saved!.audio}`;
      const audio = new Audio(url);
      player.current = audio;
      audio.onpause = () => {
        setPlaying(false);
        if (item.audio) URL.revokeObjectURL(url);
      };
      await audio.play();
      setPlaying(true);
    } catch {
      setFailed(true);
    }
  }

  async function remove() {
    if (!window.confirm(t("voice.confirmDelete"))) return;
    setFailed(false);
    try {
      if (!item.audio) await utils.client.coach.deleteVoiceNote.mutate({ id: item.id });
      await dequeueNote(item.id);
      await utils.coach.overview.invalidate();
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex w-fit items-center rounded-full border border-card-border text-sm text-muted">
        <button type="button" onClick={toggle} aria-label={t(playing ? "voice.pause" : "voice.play")} className="flex items-center gap-1.5 pl-3 pr-1 min-h-11">
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {t("voice.note")} {formatSeconds(item.seconds)}
        </button>
        {item.audio && (
          <span title={t("voice.waiting")} className="flex items-center gap-1 pl-1">
            <CloudOff size={14} aria-label={t("voice.waiting")} />
          </span>
        )}
        {!isReadOnly && (
          <button type="button" onClick={remove} aria-label={t("common.delete")} className="flex items-center px-3 min-h-11">
            <X size={14} />
          </button>
        )}
      </div>
      {item.audio && <p className="text-xs text-muted">{t("voice.waiting")}</p>}
      {failed && <p className="text-xs text-red-600">{t("voice.failed")}</p>}
    </div>
  );
}
