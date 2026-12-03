"use client";

import { AnimatePresence, motion, type Variants } from "motion/react";
import type { Reference, ResolvedImage, ResolvedSource, Slide } from "@/lib/slide-schema";
import { imageKey, sourceKey } from "@/lib/use-director";
import { cn } from "@/lib/utils";

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
  exit: { opacity: 0, y: -16, filter: "blur(6px)", transition: { duration: 0.35, ease: [0.4, 0, 1, 1] } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 24, filter: "blur(8px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] },
  },
};

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <motion.p
      layout="position"
      variants={item}
      className="mb-8 flex items-center gap-3 font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground md:text-sm"
    >
      <span className="h-px w-8 bg-primary" />
      {children}
    </motion.p>
  );
}

function Title({ children, size = "lg" }: { children: React.ReactNode; size?: "lg" | "md" }) {
  return (
    <motion.h1
      layout="position"
      variants={item}
      className={
        size === "lg"
          ? "text-balance text-[clamp(2.75rem,6.5vw,7rem)] font-semibold leading-[0.95] tracking-tighter"
          : "text-balance text-[clamp(2rem,4vw,4.5rem)] font-semibold leading-[1] tracking-tighter"
      }
    >
      {children}
    </motion.h1>
  );
}

function Body({ slide }: { slide: Slide }) {
  switch (slide.layout) {
    case "bullets":
      return (
        <>
          <Title size="md">{slide.title}</Title>
          <ul className="mt-14 grid gap-x-16 gap-y-8 md:grid-cols-2">
            {slide.points.map((p, i) => (
              <motion.li
                key={p}
                layout
                variants={item}
                initial="hidden"
                animate="show"
                className="flex gap-5 border-t border-border pt-5 text-[clamp(1.1rem,1.8vw,1.75rem)] leading-snug text-foreground/85"
              >
                <span className="font-mono text-sm text-muted-foreground tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {p}
              </motion.li>
            ))}
          </ul>
        </>
      );

    case "quote":
      return (
        <>
          <motion.blockquote
            variants={item}
            className="text-balance text-[clamp(2.25rem,5vw,5.5rem)] font-medium leading-[1.05] tracking-tight"
          >
            <span className="text-primary">“</span>
            {slide.quote ?? slide.title}
            <span className="text-primary">”</span>
          </motion.blockquote>
          {slide.quote && (
            <motion.p variants={item} className="mt-10 text-lg text-muted-foreground md:text-xl">
              {slide.title}
            </motion.p>
          )}
        </>
      );

    case "stat":
      return (
        <div className="grid items-end gap-10 md:grid-cols-[auto_1fr] md:gap-16">
          <motion.p
            variants={item}
            className="text-[clamp(5rem,16vw,15rem)] font-bold leading-[0.8] tracking-tighter text-primary tabular-nums"
          >
            {slide.stat?.value ?? "—"}
          </motion.p>
          <div className="pb-2">
            <Title size="md">{slide.title}</Title>
            {slide.stat?.label && (
              <motion.p variants={item} className="mt-5 max-w-md text-lg text-muted-foreground md:text-xl">
                {slide.stat.label}
              </motion.p>
            )}
          </div>
        </div>
      );

    case "comparison": {
      const cols = slide.points.slice(0, 2).map((p) => {
        const [head, ...rest] = p.split("|");
        return { head: head.trim(), text: rest.join("|").trim() };
      });
      return (
        <>
          <Title size="md">{slide.title}</Title>
          <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
            {cols.map((c, i) => (
              <motion.div key={c.head} variants={item} className="bg-background p-8 md:p-10">
                <p
                  className={`font-mono text-xs uppercase tracking-[0.2em] ${i === 1 ? "text-primary" : "text-muted-foreground"}`}
                >
                  {c.head}
                </p>
                <p className="mt-4 text-[clamp(1.25rem,2.2vw,2.25rem)] font-medium leading-tight tracking-tight">
                  {c.text}
                </p>
              </motion.div>
            ))}
          </div>
        </>
      );
    }

    case "table": {
      const t = slide.table;
      if (!t || !t.columns.length) return <Title>{slide.title}</Title>;
      const numeric = t.columns.map((_, c) => t.rows.length > 0 && t.rows.every((r) => /^[\s\d.,%€$+\-–—x×/<>~≈]+$/.test(r[c] ?? "")));
      return (
        <>
          <Title size="md">{slide.title}</Title>
          <motion.div variants={item} className="mt-12 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  {t.columns.map((col, c) => (
                    <th
                      key={col}
                      className={cn(
                        "pb-4 pr-8 font-mono text-xs font-normal uppercase tracking-[0.2em] text-muted-foreground",
                        numeric[c] && "text-right",
                      )}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row) => (
                  <motion.tr
                    key={row.join("|")}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                    className="border-t border-border"
                  >
                    {t.columns.map((col, c) => (
                      <td
                        key={col}
                        className={cn(
                          "py-4 pr-8 text-[clamp(1rem,1.7vw,1.6rem)] leading-tight",
                          c === 0 ? "font-medium text-foreground" : "text-foreground/75",
                          numeric[c] && "text-right tabular-nums",
                        )}
                      >
                        {row[c] ?? "—"}
                      </td>
                    ))}
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        </>
      );
    }

    case "content":
      return (
        <>
          <Title size="md">{slide.title}</Title>
          {slide.body && (
            <motion.p
              variants={item}
              className="mt-8 max-w-3xl text-pretty text-[clamp(1.2rem,2vw,2rem)] leading-snug text-foreground/75"
            >
              {slide.body}
            </motion.p>
          )}
          {slide.points.length > 0 && (
            <ul className="mt-10 flex flex-wrap gap-3">
              {slide.points.map((p) => (
                <motion.li
                  key={p}
                  layout
                  variants={item}
                  initial="hidden"
                  animate="show"
                  className="rounded-full border border-border px-4 py-2 text-sm text-foreground/85 md:text-base"
                >
                  {p}
                </motion.li>
              ))}
            </ul>
          )}
        </>
      );

    default:
      return <Title>{slide.title}</Title>;
  }
}

function References({ refs, sources }: { refs: Reference[]; sources: Record<string, ResolvedSource> }) {
  if (!refs.length) return null;
  return (
    <motion.ol variants={item} className="mt-14 space-y-1.5 border-l border-border pl-4 font-mono text-xs text-muted-foreground">
      {refs.map((ref, i) => {
        const src = sources[sourceKey(ref)];
        return (
          <motion.li key={sourceKey(ref)} layout className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-primary">[{i + 1}]</span>
            {src?.status === "found" ? (
              <a href={src.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-foreground hover:underline">
                {src.title}
                {(src.publisher || src.year) && (
                  <span className="text-muted-foreground/70">
                    {" — "}
                    {[src.publisher, src.year].filter(Boolean).join(", ")}
                  </span>
                )}
                <span className="ml-1">↗</span>
              </a>
            ) : (
              <span>{ref.label}</span>
            )}
            {src?.status === "loading" && <span className="animate-pulse text-muted-foreground/60">verifica fonte…</span>}
            {src?.status === "missing" && <span className="text-muted-foreground/50">fonte non verificata</span>}
          </motion.li>
        );
      })}
    </motion.ol>
  );
}

function Footnotes({ slide, sources }: { slide: Slide; sources: Record<string, ResolvedSource> }) {
  return (
    <>
      <References refs={slide.references ?? []} sources={sources} />
      {slide.generated && slide.layout !== "image" && (
        <motion.p
          variants={item}
          className={cn(
            "flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground/60",
            slide.references?.length ? "mt-3" : "mt-14",
          )}
        >
          <span className="size-1 rounded-full bg-primary/70" />
          Contenuto generato da Claude
        </motion.p>
      )}
    </>
  );
}

function Credit({ img }: { img: Extract<ResolvedImage, { status: "found" }> }) {
  return (
    <a
      href={img.pageUrl}
      target="_blank"
      rel="noreferrer"
      className="font-mono text-[10px] uppercase tracking-[0.15em] text-white/50 hover:text-white/80"
    >
      {img.credit}
    </a>
  );
}

type FoundImage = Extract<ResolvedImage, { status: "found" }>;

/** Sfondo a tutto schermo: l'immagine crea atmosfera, il testo resta protagonista. */
function Backdrop({ img, alt, strong }: { img: FoundImage; alt: string; strong: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.06 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.4 } }}
      transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
      className="absolute inset-0"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- immagini esterne dinamiche */}
      <img src={img.url} alt={alt} referrerPolicy="no-referrer" className="size-full object-cover" />
      {strong ? (
        // Dietro a un layout di testo: velo più deciso per la leggibilità.
        <>
          <div className="absolute inset-0 bg-background/70" />
          <div className="absolute inset-0 bg-gradient-to-r from-background via-background/60 to-transparent" />
        </>
      ) : (
        <>
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-background/70 via-transparent to-transparent" />
        </>
      )}
      <div className="absolute right-6 bottom-6 md:right-10">
        <Credit img={img} />
      </div>
    </motion.div>
  );
}

/** Immagine come contenuto: mostrata intera, mai ritagliata. Le grafiche (loghi, schemi) su un piano chiaro. */
function Media({ img, alt, graphic, large }: { img: FoundImage; alt: string; graphic: boolean; large?: boolean }) {
  return (
    <figure className="flex flex-col items-center">
      <div
        className={cn(
          "flex w-full items-center justify-center",
          graphic && "rounded-3xl bg-neutral-100 p-10 shadow-2xl ring-1 ring-white/10 md:p-16",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- immagini esterne dinamiche */}
        <img
          src={img.url}
          alt={alt}
          referrerPolicy="no-referrer"
          className={cn(
            "w-auto max-w-full object-contain",
            graphic
              ? large ? "max-h-[38vh]" : "max-h-[28vh]"
              : cn("rounded-2xl ring-1 ring-border", large ? "max-h-[66vh]" : "max-h-[58vh]"),
          )}
        />
      </div>
      <figcaption className="mt-4 self-start">
        <Credit img={img} />
      </figcaption>
    </figure>
  );
}

function ImageStatus({ img }: { img?: ResolvedImage }) {
  if (img?.status === "loading")
    return (
      <motion.p variants={item} className="mt-6 animate-pulse font-mono text-xs text-muted-foreground">
        carico immagine…
      </motion.p>
    );
  if (img?.status === "missing")
    return (
      <motion.p variants={item} className="mt-6 font-mono text-xs text-muted-foreground/60">
        immagine non trovata
      </motion.p>
    );
  return null;
}

/** Layout image, role=background: foto a tutto schermo, titolo in basso a sinistra. */
function HeroImageSlide({ slide, img, sources }: { slide: Slide; img?: ResolvedImage; sources: Record<string, ResolvedSource> }) {
  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
      className="absolute inset-0 grid grid-cols-12 items-end px-6 pb-28 md:px-0"
    >
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="col-span-12 md:col-span-9 md:col-start-2 lg:col-span-7 lg:col-start-2"
      >
        {slide.eyebrow && <Eyebrow>{slide.eyebrow}</Eyebrow>}
        <Title size="md">{slide.title}</Title>
        {slide.body && (
          <motion.p variants={item} className="mt-5 max-w-2xl text-lg text-foreground/80 md:text-xl">
            {slide.body}
          </motion.p>
        )}
        <ImageStatus img={img} />
        <Footnotes slide={slide} sources={sources} />
      </motion.div>
    </motion.section>
  );
}

/** Layout image, role=content: l'immagine è la protagonista, intera; didascalia a sinistra. */
function FeatureImageSlide({ slide, img, sources }: { slide: Slide; img?: ResolvedImage; sources: Record<string, ResolvedSource> }) {
  const found = img?.status === "found" ? img : null;
  return (
    <motion.section
      variants={container}
      initial="hidden"
      animate="show"
      exit="exit"
      className="absolute inset-0 grid grid-cols-12 content-center items-center gap-y-10 px-6 md:px-0"
    >
      <div className="col-span-12 md:col-span-9 md:col-start-2 lg:col-span-3 lg:col-start-2">
        {slide.eyebrow && <Eyebrow>{slide.eyebrow}</Eyebrow>}
        <Title size="md">{slide.title}</Title>
        {slide.body && (
          <motion.p variants={item} className="mt-5 text-lg text-foreground/75">
            {slide.body}
          </motion.p>
        )}
        <ImageStatus img={img} />
        <Footnotes slide={slide} sources={sources} />
      </div>
      {/* Le immagini si sovrappongono nella stessa cella: un cambio d'immagine è una dissolvenza. */}
      <div className="col-span-12 grid md:col-span-10 md:col-start-2 lg:col-span-6 lg:col-start-6">
        <AnimatePresence>
          {found && (
            <motion.div
              key={found.url}
              initial={{ opacity: 0, y: 24, scale: 0.97, filter: "blur(10px)" }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, transition: { duration: 0.4 } }}
              transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
              className="[grid-area:1/1]"
            >
              <Media img={found} alt={slide.image?.alt ?? slide.title} graphic={!!slide.image?.graphic} large />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}

export function SlideView({
  slide,
  sources = {},
  images = {},
}: {
  slide: Slide | null;
  sources?: Record<string, ResolvedSource>;
  images?: Record<string, ResolvedImage>;
}) {
  const img = slide?.image ? images[imageKey(slide.image)] : undefined;
  const found = img?.status === "found" ? img : null;
  // Slide generate prima di questa funzione non hanno role: trattate come sfondo.
  const role = slide?.image?.role ?? "background";

  const backdrop = !!slide?.image && role === "background" && found ? found : null;
  // Con role=content su un layout di testo l'immagine sta a destra, qualunque sia il layout.
  const sideLayout = !!slide?.image && role === "content" && slide.layout !== "image";
  const side = sideLayout && found ? found : null;
  // Spazio riservato già mentre l'immagine carica: il testo non salta quando arriva.
  const narrow = sideLayout && img?.status !== "missing";

  return (
    <div className="relative isolate grid h-full grid-cols-12 items-center px-6 md:px-0">
      {/* Sfondo: dietro a qualsiasi layout quando role=background */}
      <div className="absolute inset-0 -z-10">
        <AnimatePresence>
          {backdrop && slide && (
            <Backdrop
              key={`${slide.id}-${backdrop.url}`}
              img={backdrop}
              alt={slide.image?.alt ?? ""}
              strong={slide.layout !== "image"}
            />
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        {slide?.layout === "image" ? (
          role === "content" ? (
            <FeatureImageSlide key={slide.id} slide={slide} img={img} sources={sources} />
          ) : (
            <HeroImageSlide key={slide.id} slide={slide} img={img} sources={sources} />
          )
        ) : (
          slide && (
            <motion.section
              key={slide.id}
              variants={container}
              initial="hidden"
              animate="show"
              exit="exit"
              className={cn(
                "col-span-12 md:col-span-9 md:col-start-2 lg:row-start-1",
                narrow ? "lg:col-span-6 lg:col-start-2" : "lg:col-span-8 lg:col-start-2",
              )}
            >
              {slide.eyebrow && <Eyebrow>{slide.eyebrow}</Eyebrow>}
              <motion.div key={`${slide.layout}-${slide.title}`} initial="hidden" animate="show" variants={container}>
                <Body slide={slide} />
              </motion.div>
              <Footnotes slide={slide} sources={sources} />
            </motion.section>
          )
        )}
      </AnimatePresence>

      {/* Immagine come contenuto, affiancata a destra di qualsiasi layout di testo */}
      <AnimatePresence>
        {side && slide && (
          <motion.div
            key={`${slide.id}-${side.url}`}
            initial={{ opacity: 0, x: 40, filter: "blur(10px)" }}
            animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="hidden lg:col-span-4 lg:col-start-8 lg:row-start-1 lg:block"
          >
            <Media img={side} alt={slide.image?.alt ?? ""} graphic={!!slide.image?.graphic} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
