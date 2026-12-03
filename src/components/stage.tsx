"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Languages, Maximize, Mic, MicOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SlideView } from "@/components/slide-view";
import { DEFAULT_LANGUAGE, LANGUAGES, languageOf } from "@/lib/languages";
import { useDirector } from "@/lib/use-director";
import { useSpeech } from "@/lib/use-speech";
import { cn } from "@/lib/utils";

function useIdle(ms: number) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [ms]);
  return idle;
}

const LANGUAGE_KEY = "live-slides:language";

export function Stage() {
  const [language, setLanguage] = useState<string>(DEFAULT_LANGUAGE);
  // La lingua scelta si ricorda tra una sessione e l'altra (solo in questo browser).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- letta dopo l'idratazione, il server non la conosce
      if (saved && LANGUAGES.some((l) => l.code === saved)) setLanguage(saved);
    } catch {}
  }, []);
  const changeLanguage = useCallback((code: string) => {
    setLanguage(code);
    try {
      localStorage.setItem(LANGUAGE_KEY, code);
    } catch {}
  }, []);

  const director = useDirector("", languageOf(language).name);
  const speech = useSpeech(director.push, language);
  const [started, setStarted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const idle = useIdle(3000);
  const rootRef = useRef<HTMLDivElement>(null);

  const toggleMic = useCallback(() => {
    setStarted(true);
    if (speech.listening) speech.stop();
    else speech.start();
  }, [speech]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return; // tasto tenuto premuto: un solo toggle
        // Se un pulsante ha il focus (es. dopo un click sul microfono), lo Spazio lo
        // "cliccherebbe" di nuovo al rilascio: doppio toggle, il mic si accende e spegne.
        if (e.target instanceof HTMLButtonElement) e.target.blur();
        toggleMic();
      } else if (e.key === "ArrowLeft") director.go(-1);
      else if (e.key === "ArrowRight") director.go(1);
      else if (e.key === "f" || e.key === "F") toggleFullscreen();
      else if (e.key === "c" || e.key === "C") setCaptions((c) => !c);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleMic, toggleFullscreen, director]);

  const showChrome = !idle || !started;
  const waiting = started && !director.current;

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        className={cn("relative h-dvh w-full overflow-hidden bg-background text-foreground", idle && started && "cursor-none")}
      >
        {/* Fascia di avanzamento: visibile solo mentre Claude elabora */}
        <motion.div
          aria-hidden
          className="absolute inset-x-0 top-0 h-px origin-left bg-primary"
          initial={false}
          animate={{ scaleX: director.status === "thinking" ? [0, 1] : 0, opacity: director.status === "thinking" ? 1 : 0 }}
          transition={director.status === "thinking" ? { duration: 2.4, ease: "easeOut" } : { duration: 0.3 }}
        />

        <SlideView slide={director.current} sources={director.sources} images={director.images} />

        <AnimatePresence>
          {!started && (
            <motion.div
              key="intro"
              exit={{ opacity: 0, filter: "blur(8px)" }}
              transition={{ duration: 0.5 }}
              className="absolute inset-0 grid grid-cols-12 items-center px-6 md:px-0"
            >
              <div className="col-span-12 md:col-span-8 md:col-start-2">
                <p className="mb-8 flex items-center gap-3 font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground md:text-sm">
                  <span className="h-px w-8 bg-primary" />
                  Live slides
                </p>
                <h1 className="text-balance text-[clamp(3rem,7vw,7.5rem)] font-semibold leading-[0.92] tracking-tighter">
                  Tu parli.
                  <br />
                  <span className="text-muted-foreground">Le slide seguono.</span>
                </h1>
                <div className="mt-14 flex flex-wrap items-center gap-4">
                  <Button size="lg" onClick={toggleMic} disabled={speech.supported === false} className="h-12 gap-2 px-6 text-base">
                    <Mic className="size-4" />
                    Inizia a parlare
                  </Button>
                  <LanguageSelect value={language} onChange={changeLanguage} className="h-12 rounded-md border border-border px-4" />
                  <span className="font-mono text-xs text-muted-foreground">
                    <Kbd>Spazio</Kbd> microfono · <Kbd>F</Kbd> schermo intero · <Kbd>←</Kbd>
                    <Kbd>→</Kbd> slide
                  </span>
                </div>
                {speech.supported === false && (
                  <p className="mt-6 text-sm text-destructive">
                    Questo browser non supporta il riconoscimento vocale. Usa Chrome o Edge.
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stato di attesa prima della prima slide */}
        <AnimatePresence>
          {waiting && (
            <motion.div
              key="waiting"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 grid place-items-center"
            >
              <div className="flex items-center gap-3 font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">
                <Pulse active={speech.listening} />
                {speech.listening ? "In ascolto" : "Microfono in pausa"}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Sottotitolo live */}
        <AnimatePresence>
          {started && captions && speech.interim && (
            <motion.p
              key="caption"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-x-0 bottom-24 mx-auto line-clamp-1 max-w-3xl px-6 text-center text-sm text-muted-foreground md:text-base"
            >
              {speech.interim.split(" ").slice(-18).join(" ")}
            </motion.p>
          )}
        </AnimatePresence>

        {/* Barra di controllo */}
        <AnimatePresence>
          {started && showChrome && (
            <motion.div
              key="bar"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.3 }}
              className="absolute inset-x-0 bottom-6 flex justify-center px-4"
            >
              <div className="flex items-center gap-1 rounded-full border border-border bg-card/80 p-1.5 shadow-2xl backdrop-blur-md">
                <Button
                  size="icon"
                  variant={speech.listening ? "default" : "secondary"}
                  onClick={toggleMic}
                  className="rounded-full"
                  aria-label={speech.listening ? "Metti in pausa il microfono" : "Riattiva il microfono"}
                >
                  {speech.listening ? <Mic className="size-4" /> : <MicOff className="size-4" />}
                </Button>

                <div className="flex min-w-36 items-center gap-2 px-3 font-mono text-xs text-muted-foreground">
                  <Pulse active={speech.listening} />
                  {director.status === "thinking"
                    ? "Elaboro…"
                    : director.error
                      ? <span className="text-destructive">{director.error}</span>
                      : speech.error
                        ? <span className="text-destructive">{speech.error}</span>
                        : speech.listening
                          ? "In ascolto"
                          : "In pausa"}
                </div>

                <LanguageSelect value={language} onChange={changeLanguage} className="h-9 rounded-full px-3" />

                <div className="mx-1 h-5 w-px bg-border" />

                <Button size="icon" variant="ghost" className="rounded-full" onClick={() => director.go(-1)} disabled={director.index <= 0} aria-label="Slide precedente">
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="w-14 text-center font-mono text-xs tabular-nums text-muted-foreground">
                  {director.slides.length ? `${director.index + 1} / ${director.slides.length}` : "— / —"}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="rounded-full"
                  onClick={() => director.go(1)}
                  disabled={director.index >= director.slides.length - 1}
                  aria-label="Slide successiva"
                >
                  <ChevronRight className="size-4" />
                </Button>

                <div className="mx-1 h-5 w-px bg-border" />

                <Button size="icon" variant="ghost" className="rounded-full" onClick={director.reset} aria-label="Ricomincia">
                  <RotateCcw className="size-4" />
                </Button>
                <Button size="icon" variant="ghost" className="rounded-full" onClick={toggleFullscreen} aria-label="Schermo intero">
                  <Maximize className="size-4" />
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/** Lingua del parlato: il browser riconosce una lingua alla volta, le slide si scrivono nella stessa. */
function LanguageSelect({ value, onChange, className }: { value: string; onChange: (code: string) => void; className?: string }) {
  return (
    <label className={cn("flex items-center gap-2 font-mono text-xs text-muted-foreground hover:text-foreground", className)}>
      <Languages className="size-4 shrink-0" />
      <span className="sr-only">Lingua del parlato</span>
      <select
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          e.target.blur(); // lo Spazio deve tornare al microfono, non riaprire il menu
        }}
        className="cursor-pointer appearance-none bg-transparent outline-none"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} className="bg-card text-foreground">
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Pulse({ active }: { active: boolean }) {
  return (
    <span className="relative flex size-2">
      {active && <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />}
      <span className={cn("relative inline-flex size-2 rounded-full", active ? "bg-primary" : "bg-muted-foreground/40")} />
    </span>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-0.5 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-foreground">{children}</kbd>
  );
}
