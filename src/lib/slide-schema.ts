import { z } from "zod";

export const ReferenceSchema = z.object({
  label: z
    .string()
    .describe("Come l'oratore ha citato la fonte, breve: es. 'Studio Google, 2017' o 'D. Norman, La caffettiera del masochista'"),
  query: z
    .string()
    .describe("Query di ricerca web per trovare la fonte originale (autore, titolo, anno, editore)"),
});

export const ImageRequestSchema = z.object({
  query: z
    .string()
    .describe("Ricerca immagini sul web, in inglese: il soggetto preciso e riconoscibile, es. 'Hollywood Boulevard at night', 'Golden Gate Bridge', 'Ada Lovelace portrait', 'Anthropic logo'"),
  alt: z.string().describe("Descrizione breve dell'immagine, nella lingua del talk"),
  role: z
    .enum(["background", "content"])
    .describe(
      "background: fa da atmosfera dietro al testo, che resta protagonista (un luogo, un tema, un'apertura). content: l'immagine È ciò che il pubblico deve guardare (un logo, un prodotto, un'opera, una persona nota, un edificio di cui si parla); mostrata intera, mai ritagliata",
    ),
  graphic: z
    .boolean()
    .describe("true per loghi, icone, diagrammi, mappe, illustrazioni (spesso su fondo trasparente); false per fotografie"),
});

export const TableSchema = z.object({
  columns: z.array(z.string()).describe("Intestazioni, 2-4 colonne"),
  rows: z
    .array(z.array(z.string()))
    .describe("2-5 righe; ogni riga ha esattamente una cella per colonna, celle brevissime (1-4 parole o un numero)"),
});

export const SlideSchema = z.object({
  layout: z
    .enum(["statement", "bullets", "quote", "stat", "comparison", "table", "content", "image"])
    .describe("Layout più adatto al contenuto"),
  eyebrow: z
    .string()
    .nullable()
    .describe("Etichetta breve sopra il titolo (1-3 parole), es. il tema generale"),
  title: z.string().describe("Titolo incisivo, massimo 8 parole"),
  body: z
    .string()
    .nullable()
    .describe("Solo per layout content: 1-2 frasi di spiegazione, massimo 35 parole. Altrimenti null"),
  points: z
    .array(z.string())
    .describe(
      "bullets: 2-4 punti brevi. content: 0-3 punti chiave brevi. comparison: esattamente 2 voci nel formato 'Titolo colonna|testo'. Altrimenti []",
    ),
  stat: z
    .object({ value: z.string(), label: z.string() })
    .nullable()
    .describe("Solo per layout stat: il numero/dato citato e cosa rappresenta"),
  quote: z.string().nullable().describe("Solo per layout quote: la frase da evidenziare"),
  table: TableSchema.nullable().describe("Solo per layout table, altrimenti null"),
  image: ImageRequestSchema.nullable().describe(
    "Immagine della slide. role=background: dietro a qualsiasi layout testuale o al layout image. role=content: layout image (immagine protagonista) oppure affiancata a destra di qualsiasi altro layout. Quando aggiorni una slide che ha già un'immagine, mantienila. null se non serve",
  ),
  generated: z
    .boolean()
    .describe("true se hai completato tu dati o contenuti (tabella, elenco, spiegazione) perché l'oratore li ha chiesti senza dettarli"),
  references: z
    .array(ReferenceSchema)
    .describe("Fonti citate ESPLICITAMENTE dall'oratore per questa slide (studi, libri, autori, report). [] se nessuna"),
});

export const SlideStepSchema = z.object({
  action: z
    .enum(["update", "new"])
    .describe("update: stessa idea, arricchisci l'ultima slide. new: l'oratore è passato a un'idea nuova, nuova slide."),
  slide: SlideSchema,
});

export const SlideDecisionSchema = z.object({
  steps: z
    .array(SlideStepSchema)
    .describe(
      "Passi in ordine, uno per ogni periodo concluso che cambia o arricchisce le slide: di solito 0 o 1, fino a 3 se il testo nuovo copre più idee. [] se la slide corrente va ancora bene",
    ),
  unfinished: z
    .string()
    .describe(
      "Le ultime parole del testo nuovo che formano un periodo non ancora concluso (l'oratore sta finendo la frase), copiate così come sono; non usarle nelle slide, torneranno nella prossima richiesta. '' se il testo nuovo finisce con un periodo concluso",
    ),
});

export type Reference = z.infer<typeof ReferenceSchema>;
export type SlideContent = z.infer<typeof SlideSchema>;
export type Slide = SlideContent & { id: string };
export type SlideDecision = z.infer<typeof SlideDecisionSchema>;

export type SlideRequest = {
  context: string;
  /** Lingua del talk (es. "inglese"): le slide si scrivono in questa lingua. */
  language: string;
  /** Parlato già trasformato in slide (la parte più recente). */
  transcript: string;
  /** Parlato non ancora trasformato in slide, compreso l'eventuale periodo rimasto in sospeso. */
  newText: string;
  current: SlideContent | null;
  history: string[];
};

export type ResolvedImage =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "found"; url: string; width: number; height: number; credit: string; pageUrl: string };

/** Fonte verificata tramite ricerca web. */
export type ResolvedSource =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "found"; title: string; url: string; publisher: string | null; year: string | null };
