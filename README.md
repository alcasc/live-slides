# Live Slides

Tu parli, Claude costruisce le slide in tempo reale. Pensato per i talk dal vivo.

## Avvio

```bash
npm install
echo ANTHROPIC_API_KEY=sk-ant-... > .env.local
npm run dev
```

Apri http://localhost:3000 con **Chrome o Edge** (sono i browser che supportano la Web Speech API).

## Comandi

| Tasto     | Azione                    |
| --------- | ------------------------- |
| `Spazio`  | microfono on/off          |
| `←` / `→` | slide precedente/successiva (`→` sull'ultima torna in diretta) |
| `F`       | schermo intero            |
| `C`       | sottotitoli live on/off   |

## Come funziona

1. `src/lib/use-speech.ts`: trascrizione continua nella lingua scelta (selettore nella schermata iniziale e
   nella barra; 12 lingue in `src/lib/languages.ts`), che si riavvia da sola dopo i silenzi. Le slide
   vengono scritte nella stessa lingua.
2. `src/lib/use-director.ts`: raccoglie il parlato e invia una richiesta ogni 14 parole oppure
   dopo 1,8 s di pausa. Una sola richiesta alla volta.
3. `src/app/api/slide/route.ts`: Claude (`claude-opus-5-5`, effort `low` per la latenza) con
   output strutturato decide se tenere la slide (`keep`), arricchirla (`update`) o crearne
   una nuova (`new`).
4. `src/components/slide-view.tsx`: 7 layout (`statement`, `bullets`, `stat`, `comparison`, `quote`,
   `table`, `content`) animati con Motion.
5. `src/app/api/references/route.ts`: quando citi una fonte (studio, libro, autore), Claude la cerca
   sul web in background e la aggiunge come nota con link. Solo URL realmente trovati nei risultati.

La specifica completa è in `openspec/specs/live-stage/spec.md`.
