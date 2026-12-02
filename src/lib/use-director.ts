"use client";

import { useEffect, useRef, useState } from "react";
import type { Reference, ResolvedImage, ResolvedSource, Slide, SlideContent, SlideDecision, SlideRequest } from "@/lib/slide-schema";

const MIN_WORDS = 14;
const PAUSE_MS = 1800;
const TRANSCRIPT_WINDOW = 1500; // caratteri di contesto recente inviati a Claude

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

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

export function useDirector(context: string) {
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

  const transcriptRef = useRef("");
  const pendingRef = useRef(""); // testo finale non ancora inviato
  const busyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slidesRef = useRef<Slide[]>([]);
  const contextRef = useRef(context);

  useEffect(() => {
    slidesRef.current = slides;
  }, [slides]);
  useEffect(() => {
    contextRef.current = context;
  }, [context]);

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

  // Cerca l'immagine e la precarica: compare solo quando è già scaricata, niente pop-in.
  async function loadImage(image: { query: string; graphic: boolean }) {
    const key = imageKey(image);
    if (requestedImagesRef.current.has(key)) return;
    requestedImagesRef.current.add(key);
    setImages((s) => ({ ...s, [key]: { status: "loading" } }));
    try {
      const res = await fetch(`/api/image?q=${encodeURIComponent(image.query)}${image.graphic ? "&graphic=1" : ""}`);
      const img = (await res.json()) as ResolvedImage;
      if (img.status === "found") {
        await new Promise<void>((done) => {
          const el = new Image();
          el.onload = el.onerror = () => done();
          el.src = img.url;
        });
      }
      setImages((s) => ({ ...s, [key]: img }));
    } catch {
      setImages((s) => ({ ...s, [key]: { status: "missing" } }));
    }
  }

  async function flush() {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (busyRef.current || !pendingRef.current.trim()) return;

    const newText = pendingRef.current.trim();
    pendingRef.current = "";
    busyRef.current = true;
    setStatus("thinking");

    const deck = slidesRef.current;
    const last = deck.at(-1);
    const payload: SlideRequest = {
      context: contextRef.current,
      transcript: transcriptRef.current.slice(-TRANSCRIPT_WINDOW),
      newText,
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

      const content = data.slide;
      if (data.action !== "keep" && content) {
        const next =
          data.action === "update" && deck.length
            ? [...deck.slice(0, -1), { ...content, id: deck[deck.length - 1].id }]
            : [...deck, { ...content, id: crypto.randomUUID() }];
        slidesRef.current = next;
        setSlides(next);
        for (const ref of content.references) resolve(ref);
        if (content.image) loadImage(content.image);
      }
      setError(null);
      setStatus("idle");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore sconosciuto");
      setStatus("error");
    } finally {
      busyRef.current = false;
      // Il relatore ha continuato a parlare mentre aspettavamo: si riparte subito.
      if (wordCount(pendingRef.current) >= MIN_WORDS / 2) void flush();
    }
  }

  function push(text: string) {
    transcriptRef.current += ` ${text}`;
    pendingRef.current += ` ${text}`;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (wordCount(pendingRef.current) >= MIN_WORDS) void flush();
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
    pendingRef.current = "";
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
