import type { NextRequest } from "next/server";
import type { ResolvedImage } from "@/lib/slide-schema";

// Wikimedia chiede un User-Agent identificabile per i client automatici.
const HEADERS = { "User-Agent": "LiveSlides/0.1 (local presentation tool)" };
const WIDTH = 1600;
const cache = new Map<string, ResolvedImage>();

type WikiPage = {
  index?: number;
  title: string;
  fullurl?: string;
  thumbnail?: { source: string; width: number; height: number };
  imageinfo?: {
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    descriptionurl: string;
    extmetadata?: Record<string, { value: string } | undefined>;
  }[];
};

const stripHtml = (s: string) => s.replace(/<[^>]*>/g, "").trim();

/** 1) La voce Wikipedia più pertinente con un'immagine principale (ottima per soggetti con un nome). */
async function fromWikipedia(q: string, minWidth: number): Promise<ResolvedImage | null> {
  for (const lang of ["en", "it"]) {
    const url = new URL(`https://${lang}.wikipedia.org/w/api.php`);
    Object.entries({
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: q,
      gsrlimit: "5",
      prop: "pageimages|info",
      inprop: "url",
      piprop: "thumbnail",
      pithumbsize: String(WIDTH),
      pilicense: "any",
    }).forEach(([k, v]) => url.searchParams.set(k, v));

    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) continue;
    const data = (await res.json()) as { query?: { pages: WikiPage[] } };
    const pages = (data.query?.pages ?? []).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    // Solo tra i primi risultati: più giù di solito il soggetto è un altro.
    const page = pages.slice(0, 3).find((p) => p.thumbnail && p.thumbnail.width >= minWidth);
    if (page?.thumbnail) {
      return {
        status: "found",
        url: page.thumbnail.source,
        width: page.thumbnail.width,
        height: page.thumbnail.height,
        credit: `Wikipedia — ${page.title}`,
        pageUrl: page.fullurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
      };
    }
  }
  return null;
}

/** 2) Ricerca diretta su Wikimedia Commons (fallback per soggetti generici). */
async function fromCommons(q: string, filetype: "bitmap" | "drawing", minWidth: number): Promise<ResolvedImage | null> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  Object.entries({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `filetype:${filetype} ${q}`,
    gsrnamespace: "6",
    gsrlimit: "5",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiextmetadatafilter: "Artist|LicenseShortName",
    iiurlwidth: String(WIDTH),
  }).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) return null;
  const data = (await res.json()) as { query?: { pages: WikiPage[] } };
  const pages = (data.query?.pages ?? []).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info?.thumburl || !info.thumbwidth || info.thumbwidth < minWidth) continue;
    const artist = info.extmetadata?.Artist?.value;
    const license = info.extmetadata?.LicenseShortName?.value;
    return {
      status: "found",
      url: info.thumburl,
      width: info.thumbwidth,
      height: info.thumbheight ?? info.thumbwidth,
      credit: ["Wikimedia Commons", artist && stripHtml(artist), license].filter(Boolean).join(" · "),
      pageUrl: info.descriptionurl,
    };
  }
  return null;
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim();
  if (!q) return Response.json({ status: "missing" } satisfies ResolvedImage);

  // Loghi e grafiche: file vettoriali e dimensioni minori accettate.
  const graphic = request.nextUrl.searchParams.get("graphic") === "1";
  const key = `${q.toLowerCase()}${graphic ? "#g" : ""}`;
  const hit = cache.get(key);
  if (hit) return Response.json(hit);

  let result: ResolvedImage = { status: "missing" };
  try {
    result =
      (graphic
        ? (await fromCommons(q, "drawing", 200)) ?? (await fromWikipedia(q, 200)) ?? (await fromCommons(q, "bitmap", 200))
        : (await fromWikipedia(q, 500)) ?? (await fromCommons(q, "bitmap", 500))) ?? result;
  } catch (error) {
    console.error("[api/image]", error instanceof Error ? error.message : error);
  }
  cache.set(key, result);
  return Response.json(result);
}
