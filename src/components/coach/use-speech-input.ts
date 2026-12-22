"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The parts of the Web Speech API used here; TypeScript doesn't ship types.
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionWindow = {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export type SpeechError = "blocked" | "nothing" | "unavailable";

export function speechSupported() {
  const w = window as RecognitionWindow;
  return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}

// Austrian or Swiss German if that's what the phone is set to.
function speechLanguage(locale: "en" | "de") {
  if (locale === "en") return "en-US";
  return navigator.languages.find((l) => /^de-(DE|AT|CH)$/i.test(l)) ?? "de-DE";
}

// Dictation through the browser. `onText` gets everything heard since start(),
// again and again while speaking.
export function useSpeechInput(locale: "en" | "de", onText: (text: string) => void) {
  const current = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);

  const start = useCallback(() => {
    const w = window as RecognitionWindow;
    const Recognizer = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    current.current?.abort();
    setError(null);
    if (!Recognizer) {
      setError("unavailable");
      return;
    }
    const recognition = new Recognizer();
    current.current = recognition;
    recognition.lang = speechLanguage(locale);
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      if (current.current !== recognition) return;
      onText(
        Array.from(event.results, (result) => result[0].transcript.trim())
          .filter(Boolean)
          .join(" "),
      );
    };
    recognition.onerror = ({ error: code }) => {
      if (current.current !== recognition || code === "aborted") return;
      setError(code === "not-allowed" ? "blocked" : code === "no-speech" ? "nothing" : "unavailable");
    };
    recognition.onend = () => {
      if (current.current !== recognition) return;
      current.current = null;
      setListening(false);
    };
    try {
      recognition.start();
      setListening(true);
    } catch {
      current.current = null;
      setListening(false);
      setError("unavailable");
    }
  }, [locale, onText]);

  const stop = useCallback(() => current.current?.stop(), []);

  useEffect(
    () => () => {
      const recognition = current.current;
      current.current = null;
      recognition?.abort();
    },
    [],
  );

  return { listening, error, start, stop };
}
