"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Tipi minimi per la Web Speech API (non inclusi in lib.dom).
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort?(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, RecognitionCtor | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

export function useSpeech(onFinal: (text: string) => void, lang = "it-IT") {
  // null sul server, true/false nel browser.
  const supported = useSyncExternalStore<boolean | null>(
    noopSubscribe,
    () => getCtor() !== null,
    () => null,
  );
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false);
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  // Ogni avvio ha un numero di sessione: i callback di un'istanza vecchia vengono ignorati.
  // Senza questo, spegnere e riaccendere in fretta lasciava due riconoscitori attivi
  // (testo doppio) perché l'onend del vecchio lo faceva ripartire.
  const sessionRef = useRef(0);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failuresRef = useRef(0);

  const kill = useCallback(() => {
    sessionRef.current++;
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onresult = rec.onerror = rec.onend = null;
      try {
        rec.abort?.();
      } catch {}
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    kill();
    const session = sessionRef.current;
    failuresRef.current = 0;

    const open = () => {
      if (session !== sessionRef.current) return;
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      let heardSomething = false;

      rec.onresult = (e) => {
        if (session !== sessionRef.current) return;
        heardSomething = true;
        failuresRef.current = 0;
        setError(null);
        let live = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          const text = r[0].transcript.trim();
          if (!text) continue;
          if (r.isFinal) onFinalRef.current(text);
          else live += `${text} `;
        }
        setInterim(live.trim());
      };
      rec.onerror = (e) => {
        if (session !== sessionRef.current) return;
        // "no-speech" e "aborted" sono normali durante un talk: si riparte da soli.
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          wantRef.current = false;
          setError("Accesso al microfono negato");
        } else if (e.error === "audio-capture") {
          wantRef.current = false;
          setError("Nessun microfono trovato");
        } else if (e.error === "network") {
          setError("Riconoscimento vocale offline, riprovo…");
        }
      };
      // Chrome chiude la sessione dopo un po' di silenzio o ~60 s: la riapriamo finché serve,
      // con una piccola attesa (riaprire subito a volte fallisce) e un backoff se continua a cadere.
      rec.onend = () => {
        if (session !== sessionRef.current) return;
        setInterim("");
        if (!wantRef.current) {
          setListening(false);
          return;
        }
        if (!heardSomething) failuresRef.current++;
        const delay = Math.min(250 * 2 ** Math.max(0, failuresRef.current - 2), 4000);
        restartTimerRef.current = setTimeout(open, delay);
      };

      recRef.current = rec;
      try {
        rec.start();
      } catch {
        restartTimerRef.current = setTimeout(open, 500);
      }
    };

    wantRef.current = true;
    setError(null);
    setListening(true);
    open();
  }, [lang, kill]);

  const stop = useCallback(() => {
    wantRef.current = false;
    // stop() (non abort) così l'ultima frase detta arriva comunque come risultato finale.
    const rec = recRef.current;
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    rec?.stop();
    setListening(false);
    setInterim("");
  }, []);

  useEffect(
    () => () => {
      wantRef.current = false;
      kill();
    },
    [kill],
  );

  return { supported, listening, interim, error, start, stop };
}
