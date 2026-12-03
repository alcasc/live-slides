"use client";

import { useEffect, useRef, useState } from "react";
import type { Reference, ResolvedImage, ResolvedSource, Slide, SlideContent, SlideDecision, SlideRequest } from "@/lib/slide-schema";

const MIN_WORDS = 14;
const PAUSE_MS = 1800;
const TRANSCRIPT_WINDOW = 6000; // caratteri di parlato già trasformato in slide inviati come contesto
const MAX_UNFINISHED_WORDS = 50; // oltre, il periodo "in sospeso" viene comunque considerato usato

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Posizione (in caratteri) in cui iniziano le ultime `n` parole di `text`. */
function lastWordsOffset(text: string, n: number) {
  if (n <= 0) return text.length;
  const starts = [...text.matchAll(/\S+/g)].map((m) => m.index ?? 0);
  return starts[Math.max(0, starts.length - n)] ?? text.length;
}

/** Chiave stabile di un riferimento: l'etichetta normalizzata (la query può cambiare tra un update e l'altro). */
export const sourceKey = (ref: Reference) => ref.label.trim().toLowerCase();
export const imageKey = (img: { query: string; graphic: boolean }) =>
  `${img.query.trim().toLowerCase()}${img.graphic ? "#g" : ""}`;

const toContent = (s: Slide): SlideContent => ({
  layout: s.layout,
  eyebrow: s.eyebrow,
  title: s.title,
  body: s.body,
  points: s.points,
  stat: s.stat,
  quote: s.quote,
  table: s.table,
  image: s.image,
  generated: s.generated,
  references: s.references,
});

export type DirectorStatus = "idle" | "thinking" | "error";

export function useDirector(context: string, language: string) {
  const [slides, setSlides] = useState<Slide[]>([]);
  // null = segue l'ultima slide; un numero = il relatore è tornato indietro.
  const [pinned, setPinned] = useState<number | null>(null);
  const [status, setStatus] = useState<DirectorStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  // Fonti verificate, indicizzate per query (condivise tra slide e aggiornamenti).
  const [sources, setSources] = useState<Record<string, ResolvedSource>>({});
  const requestedRef = useRef(new Set<string>());
  const [images, setImages] = useState<Record<string, ResolvedImage>>({});
  const requestedImagesRef = useRef(new Set<string>());

  // Tutto il parlato della sessione. consumedRef: fin dove è già diventato slide;
  // sentRef: fin dove è già stato inviato (la differenza è il periodo rimasto in sospeso).
  const transcriptRef = useRef("");
  const consumedRef = useRef(0);
  const sentRef = useRef(0);
  const busyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slidesRef = useRef<Slide[]>([]);
  const contextRef = useRef(context);
  const languageRef = useRef(language);

  useEffect(() => {
    slidesRef.current = slides;
  }, [slides]);
  useEffect(() => {
    contextRef.current = context;
  }, [context]);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  // Verifica una fonte in background: la slide appare subito, la nota si completa dopo.
  async function resolve(ref: Reference) {
    const key = sourceKey(ref);
    if (requestedRef.current.has(key)) return;
    requestedRef.current.add(key);
    setSources((s) => ({ ...s, [key]: { status: "loading" } }));
    try {
      const res = await fetch("/api/references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...ref, context: contextRef.current }),
      });
      const source = (await res.json()) as ResolvedSource;
      setSources((s) => ({ ...s, [key]: source }));
    } catch {
      setSources((s) => ({ ...s, [key]: { status: "missing" } }));
    }
  }

  // Cerca l'immagine sul web e la precarica: compare solo quando è già scaricata, niente pop-in.
  // Niente immagini provvisorie: la slide aspetta quella giusta.
  async function loadImage(image: { query: string; graphic: boolean }) {
    const key = imageKey(image);
    if (requestedImagesRef.current.has(key)) return;
    requestedImagesRef.current.add(key);
    setImages((s) => ({ ...s, [key]: { status: "loading" } }));
    let img: ResolvedImage = { status: "missing" };
    try {
      const res = await fetch(`/api/image?q=${encodeURIComponent(image.query)}${image.graphic ? "&graphic=1" : ""}`);
      img = (await res.json()) as ResolvedImage;
      if (img.status === "found") {
        const src = img.url;
        const loaded = await new Promise<boolean>((done) => {
          const el = new Image();
          el.referrerPolicy = "no-referrer";
          el.onload = () => done(true);
          el.onerror = () => done(false);
          el.src = src;
        });
        // Immagine non caricabile: meglio nessuna immagine che una rotta.
        if (!loaded) img = { status: "missing" };
      }
    } catch {}
    setImages((s) => ({ ...s, [key]: img }));
  }

  async function flush() {
    if (timerRef.current) clearTimeout(timerRef.current);
    const transcript = transcriptRef.current;
    if (busyRef.current || !transcript.slice(sentRef.current).trim()) return;

    const from = consumedRef.current;
    const to = transcript.length;
    const newText = transcript.slice(from, to);
    sentRef.current = to;
    busyRef.current = true;
    setStatus("thinking");

    const deck = slidesRef.current;
    const last = deck.at(-1);
    const payload: SlideRequest = {
      context: contextRef.current,
      language: languageRef.current,
      transcript: transcript.slice(Math.max(0, from - TRANSCRIPT_WINDOW), from).trim(),
      newText: newText.trim(),
      current: last ? toContent(last) : null,
      history: deck.slice(0, -1).map((s) => s.title),
    };

    try {
      const res = await fetch("/api/slide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as SlideDecision & { error?: string };
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);

      // Più passi in una risposta: un discorso lungo senza pause può produrre più slide alla volta.
      let next = deck;
      for (const { action, slide: content } of data.steps) {
        next =
          action === "update" && next.length
            ? [...next.slice(0, -1), { ...content, id: next[next.length - 1].id }]
            : [...next, { ...content, id: crypto.randomUUID() }];
        for (const ref of content.references) resolve(ref);
        if (content.image) loadImage(content.image);
      }
      if (next !== deck) {
        slidesRef.current = next;
        setSlides(next);
      }
      // Il periodo non ancora concluso resta da usare: tornerà all'inizio della prossima richiesta.
      const unfinished = Math.min(wordCount(data.unfinished), wordCount(newText));
      consumedRef.current =
        unfinished > 0 && unfinished <= MAX_UNFINISHED_WORDS ? from + lastWordsOffset(newText, unfinished) : to;
      setError(null);
      setStatus("idle");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore sconosciuto");
      setStatus("error");
    } finally {
      busyRef.current = false;
      // Il relatore ha continuato a parlare mentre aspettavamo: si riparte subito.
      // Conta solo il testo mai inviato, non il periodo in sospeso (eviterebbe richieste a vuoto).
      const fresh = wordCount(transcriptRef.current.slice(sentRef.current));
      if (fresh >= MIN_WORDS / 2) void flush();
      else if (fresh > 0) timerRef.current = setTimeout(() => void flush(), PAUSE_MS);
    }
  }

  function push(text: string) {
    transcriptRef.current += ` ${text}`;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (wordCount(transcriptRef.current.slice(sentRef.current)) >= MIN_WORDS) void flush();
    else timerRef.current = setTimeout(() => void flush(), PAUSE_MS);
  }

  const lastIndex = slides.length - 1;
  const index = pinned ?? lastIndex;

  function go(delta: number) {
    const next = Math.max(0, Math.min(lastIndex, index + delta));
    setPinned(next === lastIndex ? null : next);
  }

  function reset() {
    if (timerRef.current) clearTimeout(timerRef.current);
    transcriptRef.current = "";
    consumedRef.current = 0;
    sentRef.current = 0;
    slidesRef.current = [];
    setSlides([]);
    requestedRef.current.clear();
    setSources({});
    requestedImagesRef.current.clear();
    setImages({});
    setPinned(null);
    setError(null);
    setStatus("idle");
  }

  return { slides, current: slides[index] ?? null, index, status, error, sources, images, push, go, reset };
}
