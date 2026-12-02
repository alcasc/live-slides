import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Reference, ResolvedSource } from "@/lib/slide-schema";

let client: Anthropic | null = null;

const SYSTEM = `Trovi la fonte originale di un riferimento citato a voce durante un talk.
Cerca sul web, poi chiama submit_source UNA volta.
- Scegli la fonte primaria (pubblicazione originale, pagina dell'editore o dell'autore, report ufficiale) invece di articoli che ne parlano, quando la trovi.
- L'url deve essere uno di quelli comparsi nei risultati di ricerca, copiato esattamente.
- Se non trovi nulla che corrisponda con ragionevole certezza, chiama submit_source con found=false. Meglio nessuna fonte che una sbagliata.`;

const SubmitSchema = z.object({
  found: z.boolean(),
  title: z.string().nullable(),
  url: z.string().nullable(),
  publisher: z.string().nullable(),
  year: z.string().nullable(),
});

const submitTool: Anthropic.Beta.BetaTool = {
  name: "submit_source",
  description: "Restituisce la fonte trovata (o found=false se non trovata).",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["found", "title", "url", "publisher", "year"],
    properties: {
      found: { type: "boolean" },
      title: { type: ["string", "null"], description: "Titolo della fonte" },
      url: { type: ["string", "null"], description: "URL esatto preso dai risultati di ricerca" },
      publisher: { type: ["string", "null"], description: "Editore, testata, ente o autore" },
      year: { type: ["string", "null"], description: "Anno di pubblicazione se noto" },
    },
  },
};

export async function POST(request: Request) {
  const ref = (await request.json()) as Reference & { context?: string };

  try {
    client ??= new Anthropic();
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      {
        role: "user",
        content: `Riferimento citato: "${ref.label}"\nQuery suggerita: ${ref.query}${ref.context ? `\nContesto del talk: ${ref.context}` : ""}`,
      },
    ];
    const seenUrls = new Set<string>();

    // Al massimo qualche giro: la ricerca può mettere in pausa il turno (pause_turn).
    for (let turn = 0; turn < 3; turn++) {
      const response = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: SYSTEM,
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }, submitTool],
        messages,
      });

      for (const block of response.content) {
        if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
          for (const r of block.content) seenUrls.add(r.url);
        }
      }

      const call = response.content.find(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === "submit_source",
      );
      if (call) {
        const parsed = SubmitSchema.safeParse(call.input);
        // Accettiamo solo URL davvero comparsi nei risultati: niente link inventati.
        if (parsed.success && parsed.data.found && parsed.data.url && parsed.data.title && seenUrls.has(parsed.data.url)) {
          const source: ResolvedSource = {
            status: "found",
            title: parsed.data.title,
            url: parsed.data.url,
            publisher: parsed.data.publisher,
            year: parsed.data.year,
          };
          return Response.json(source);
        }
        break;
      }
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content });
    }

    return Response.json({ status: "missing" } satisfies ResolvedSource);
  } catch (error) {
    console.error("[api/references]", error instanceof Error ? error.message : error);
    return Response.json({ status: "missing" } satisfies ResolvedSource);
  }
}
