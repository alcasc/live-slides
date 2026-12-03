import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { NextRequest } from "next/server";
import { z } from "zod";
import type { ResolvedImage } from "@/lib/slide-schema";

// Molti siti chiedono un User-Agent identificabile per i client automatici.
const HEADERS = { "User-Agent": "LiveSlides/0.1 (local presentation tool)" };
const WIDTH = 1600;
const cache = new Map<string, ResolvedImage>();
let client: Anthropic | null = null;

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

const VISION_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type VisionType = (typeof VISION_TYPES)[number];
const MAX_IMAGE_BYTES = 3_500_000; // resta sotto il limite di 5 MB in base64
const MAX_CHECKED = 5;

/** Scarica l'immagine: scarta link morti, protetti o in formati che Claude non può guardare. */
async function downloadImage(url: string): Promise<{ mediaType: VisionType; data: string } | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(3000) });
    const mediaType = (res.headers.get("content-type") ?? "").split(";")[0].trim() as VisionType;
    if (!res.ok || !VISION_TYPES.includes(mediaType)) {
      res.body?.cancel();
      return null;
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length <= MAX_IMAGE_BYTES ? { mediaType, data: bytes.toString("base64") } : null;
  } catch {
    return null;
  }
}

const VerdictSchema = z.object({
  index: z.number().int().nullable().describe("Numero dell'immagine scelta, null se nessuna va bene"),
});

/**
 * Molte pagine dichiarano come copertina il logo del sito o un banner generico: Claude guarda le
 * candidate e sceglie quella che mostra davvero il soggetto. Nessuna adatta = nessuna immagine.
 */
async function chooseImage(q: string, graphic: boolean, images: { mediaType: VisionType; data: string }[]) {
  client ??= new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = images.flatMap((img, i) => [
    { type: "text" as const, text: `Immagine ${i + 1}:` },
    { type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.data } },
  ]);
  content.push({
    type: "text",
    text: `Quale immagine mostra davvero ${graphic ? "la grafica" : "il soggetto"} "${q}", adatta a una slide proiettata?
Conta il soggetto: dettagli come ora del giorno, stagione o inquadratura sono preferenze, non requisiti.
Scarta loghi o banner del sito che ospita la pagina, immagini con filigrana (watermark di archivi stock), collage, immagini piene di testo, soggetti diversi.${graphic ? "" : " Deve essere una fotografia o un'opera del soggetto, non un logo."}
Preferisci una foto diretta del soggetto a una foto di un libro, poster o schermo che lo raffigura. Se più immagini vanno bene, scegli quella che rispetta meglio la richiesta ed è più bella e nitida. Se nessuna mostra il soggetto, index null.`,
  });
  const response = await client.beta.messages.parse({
    model: FAST_MODEL,
    max_tokens: 500,
    output_config: { format: betaZodOutputFormat(VerdictSchema) },
    messages: [{ role: "user", content }],
  });
  const index = response.parsed_output?.index;
  return index && index >= 1 && index <= images.length ? index - 1 : null;
}

/** Unsplash mette il proprio logo sull'anteprima social: chiediamo la foto pulita, a piena larghezza. */
function cleanImageUrl(url: URL) {
  if (url.hostname === "images.unsplash.com") {
    url.search = new URLSearchParams({ w: String(WIDTH), q: "80", auto: "format", fit: "max" }).toString();
  }
  return url.toString();
}

/** L'immagine principale dichiarata dalla pagina (og:image / twitter:image), con le dimensioni se note. */
async function pageImage(pageUrl: string): Promise<{ url: string; width?: number; height?: number } | null> {
  try {
    const res = await fetch(pageUrl, { headers: HEADERS, signal: AbortSignal.timeout(2500) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
    // I meta stanno nell'<head>: basta l'inizio del documento.
    const html = (await res.text()).slice(0, 300_000);
    const meta: Record<string, string> = {};
    for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
      const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
      const key = (attr("property") ?? attr("name"))?.toLowerCase();
      const content = attr("content");
      if (key && content && !(key in meta)) meta[key] = decodeEntities(content);
    }
    const src = meta["og:image:secure_url"] ?? meta["og:image"] ?? meta["og:image:url"] ?? meta["twitter:image"];
    if (!src) return null;
    return {
      url: cleanImageUrl(new URL(src, res.url || pageUrl)),
      width: Number(meta["og:image:width"]) || undefined,
      height: Number(meta["og:image:height"]) || undefined,
    };
  } catch {
    return null;
  }
}

// Ricerca e controllo visivo sono compiti semplici: il modello più veloce basta e taglia i tempi.
const FAST_MODEL = "claude-haiku-5-5";

const SEARCH_SYSTEM = `Cerca sul web pagine che contengono una bella fotografia del soggetto indicato: pagine dedicate proprio a quel soggetto (siti ufficiali, testate, blog, musei, enti). Evita archivi di foto stock. Fai UNA sola ricerca, poi rispondi solo "OK".`;

// Tre ricerche in parallelo, con angolature diverse: più pagine utili nello stesso tempo.
const SEARCH_PROMPTS = [
  (q: string) => `Soggetto dell'immagine: ${q}`,
  (q: string) => `Soggetto dell'immagine: ${q}\nCerca articoli, guide o la pagina ufficiale dedicati al soggetto (non foto stock).`,
  // Unsplash: foto libere e di qualità, ottime per soggetti generici, e leggibili dal server.
  (q: string) => `Soggetto dell'immagine: ${q}\nCerca solo su unsplash.com (site:unsplash.com).`,
];

// Archivi stock, marketplace e social bloccano la lettura automatica o mettono filigrane.
const BLOCKED_HOSTS =
  /(^|\.)(shutterstock|gettyimages|alamy|dreamstime|istockphoto|depositphotos|123rf|stock\.adobe|pexels|freepik|vecteezy|stockcake|etsy|pinterest|instagram|facebook|tiktok|x|twitter)\.[a-z.]+$/;
const allowedPage = (url: string) => {
  try {
    return !BLOCKED_HOSTS.test(new URL(url).hostname.replace(/^www\./, ""));
  } catch {
    return false;
  }
};

/** Ricerca web di Claude, poi leggiamo l'immagine principale delle pagine trovate e Claude sceglie quella giusta. */
async function fromWeb(q: string, graphic: boolean): Promise<ResolvedImage | null> {
  try {
    return await pickFromWeb(q, graphic);
  } catch (error) {
    // Ricerca non disponibile (chiave mancante, rete): nessuna immagine.
    console.error("[api/image] web", error instanceof Error ? error.message : error);
    return null;
  }
}

async function pickFromWeb(q: string, graphic: boolean): Promise<ResolvedImage | null> {
  // Loghi e grafiche: dimensioni minori accettate.
  const minWidth = graphic ? 200 : 500;
  client ??= new Anthropic();
  const responses = await Promise.all(
    SEARCH_PROMPTS.map((prompt) =>
      client!.beta.messages
        .create({
          model: FAST_MODEL,
          max_tokens: 1000,
          // Niente ragionamento: deve solo lanciare la ricerca, e così risponde prima.
          thinking: { type: "disabled" },
          system: SEARCH_SYSTEM,
          // La versione senza filtro dei risultati via codice: ~2 s e una decina di risultati.
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }],
          messages: [{ role: "user", content: prompt(q) }],
        })
        .catch(() => null),
    ),
  );

  // Solo pagine davvero comparse nei risultati, alternando le ricerche.
  const lists = responses.map((response) =>
    (response?.content ?? []).flatMap((block) =>
      block.type === "web_search_tool_result" && Array.isArray(block.content) ? block.content.map((r) => r.url) : [],
    ),
  );
  const pages: string[] = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) {
    for (const list of lists) {
      const url = list[i];
      if (url && allowedPage(url) && !pages.includes(url)) pages.push(url);
    }
  }

  // Ogni pagina passa subito al download della sua immagine, senza aspettare le altre.
  const results = await Promise.all(
    pages.slice(0, 10).map(async (page) => {
      const img = await pageImage(page);
      if (!img || (img.width ?? minWidth) < minWidth) return null;
      const bytes = await downloadImage(img.url);
      return bytes ? { page, img, bytes } : null;
    }),
  );
  const seenImages = new Set<string>();
  const usable = results
    .filter((c): c is NonNullable<typeof c> => {
      if (!c || seenImages.has(c.img.url)) return false;
      seenImages.add(c.img.url);
      return true;
    })
    .slice(0, MAX_CHECKED);
  if (!usable.length) return null;

  const choice = await chooseImage(q, graphic, usable.map((c) => c.bytes));
  if (choice === null) return null;
  const best = usable[choice];
  return {
    status: "found",
    url: best.img.url,
    width: best.img.width ?? WIDTH,
    height: best.img.height ?? WIDTH,
    credit: new URL(best.page).hostname.replace(/^www\./, ""),
    pageUrl: best.page,
  };
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim();
  if (!q) return Response.json({ status: "missing" } satisfies ResolvedImage);

  const graphic = request.nextUrl.searchParams.get("graphic") === "1";
  const key = `${q.toLowerCase()}${graphic ? "#g" : ""}`;
  const hit = cache.get(key);
  if (hit) return Response.json(hit);

  // Nessun ripiego su Wikipedia: meglio aspettare l'immagine giusta che mostrarne una sbagliata.
  const result: ResolvedImage = (await fromWeb(q, graphic)) ?? { status: "missing" };
  // I fallimenti non restano in cache: una nuova richiesta della stessa immagine riprova.
  if (result.status === "found") cache.set(key, result);
  return Response.json(result);
}
