"use client";

import { useCallback, useEffect, useRef } from "react";
import { Mic, Square } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NOTE_LENGTH } from "@/lib/coach";
import { useLocale, useT } from "@/lib/i18n/context";
import { useSpeechInput } from "./use-speech-input";

// A free-text note that can be typed or spoken. Speech is added to what's
// already there and stays editable before saving.
export function NoteField({
  value,
  onChange,
  placeholder,
  label,
  startWith,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  // What to do as soon as the field appears.
  startWith?: "typing" | "speaking";
}) {
  const t = useT();
  const { locale } = useLocale();
  const before = useRef("");
  const onText = useCallback(
    (text: string) => onChange([before.current, text].filter(Boolean).join(" ").slice(0, MAX_NOTE_LENGTH)),
    [onChange],
  );
  const { listening, error, start, stop } = useSpeechInput(locale, onText);

  function speak() {
    before.current = value.trim();
    start();
  }

  const speakOnce = useRef(speak);
  useEffect(() => {
    if (startWith === "speaking") speakOnce.current();
  }, [startWith]);

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        autoFocus={startWith === "typing"}
        rows={3}
        className="border border-card-border rounded-lg px-3 py-2 bg-transparent w-full text-sm"
        maxLength={MAX_NOTE_LENGTH}
        value={value}
        // Typing while it listens would be overwritten by the next word heard.
        readOnly={listening}
        onChange={(e) => onChange(e.target.value)}
        placeholder={listening ? t("voice.listening") : placeholder}
        aria-label={label}
      />
      <button
        type="button"
        onClick={listening ? stop : speak}
        className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 min-h-11 text-sm font-medium ${
          listening ? "border-red-500 text-red-600 dark:text-red-400" : "border-card-border"
        }`}
      >
        {listening ? <Square size={16} className="fill-current animate-pulse" /> : <Mic size={16} />}
        {t(listening ? "voice.stop" : value.trim() ? "voice.more" : "voice.start")}
      </button>
      {error && <p className="text-sm text-muted">{t(`voice.${error}`)}</p>}
    </div>
  );
}
