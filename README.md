<div align="center">

# Live Slides

**Tu parli. Le slide seguono.**

Mentre fai un talk, Claude ascolta e costruisce le slide in tempo reale:
titoli, dati, elenchi, citazioni, tabelle, foto e fonti verificate.

![Demo: un talk di un minuto trasformato in slide](docs/demo.gif)

<sub>Demo accelerata 2×. [Versione completa in MP4](docs/demo.mp4)</sub>

</div>

---

## Cosa fa

- **Slide dal parlato, in diretta.** Ogni 14 parole (o dopo una pausa di 1,8 s) Claude decide se
  la slide corrente va ancora bene, se arricchirla o se passare a una nuova.
- **Frasi intere, anche senza punteggiatura.** Claude ricostruisce i periodi della trascrizione e
  aspetta che una frase sia finita prima di trasformarla in slide.
- **8 layout.** `statement`, `bullets`, `stat`, `comparison`, `quote`, `table`, `content`, `image`,
  animati con Motion.
- **Foto dal web.** Dici "ecco una foto del Colosseo" e la foto compare: Claude Haiku la cerca sul
  web, guarda le candidate e sceglie quella che mostra davvero il soggetto, con il credito della fonte.
- **Fonti verificate.** Quando citi uno studio, un libro o un autore, Claude cerca la fonte in
  background e la aggiunge come nota con link. Solo URL trovati davvero nei risultati.
- **12 lingue e varianti.** Riconoscimento vocale e slide nella lingua scelta (italiano, inglese US/UK, spagnolo,
  francese, tedesco, portoghese BR/PT, olandese, polacco, giapponese, cinese).
- **Sottotitoli live** e storico delle slide navigabile con le frecce.

## Screenshot

| | |
| --- | --- |
| ![Schermata iniziale](docs/start.jpg) | ![Sottotitoli live mentre si parla](docs/captions.jpg) |
| **Schermata iniziale**: scegli la lingua e premi `Spazio` | **Sottotitoli live**: la slide si aggiorna mentre parli |
| ![Slide con un dato](docs/slide-stat.jpg) | ![Slide con elenco](docs/slide-bullets.jpg) |
| **Layout `stat`**: "il sessanta per cento…", con la fonte McKinsey trovata sul web | **Layout `bullets`**: "ci sono tre cose da fare subito…" |
| ![Slide con foto](docs/slide-image.jpg) | ![Slide con citazione](docs/slide-quote.jpg) |
| **Layout `image`**: "ecco una foto del Colosseo…" | **Layout `quote`**: "come diceva Alan Kay…" |

## Avvio

Serve Node.js 20+ e una chiave API di Anthropic.

```bash
npm install
echo ANTHROPIC_API_KEY=sk-ant-... > .env.local
npm run dev
```

Apri http://localhost:3000 con **Chrome o Edge** (sono i browser che supportano la Web Speech API)
e concedi il microfono.

## Comandi

| Tasto     | Azione                                                         |
| --------- | -------------------------------------------------------------- |
| `Spazio`  | microfono on/off                                               |
| `←` / `→` | slide precedente/successiva (`→` sull'ultima torna in diretta) |
| `F`       | schermo intero                                                 |
| `C`       | sottotitoli live on/off                                        |

## Come funziona

```
microfono ─▶ Web Speech API ─▶ use-director ─▶ /api/slide (Claude Opus) ─▶ slide
                                                   │
                                                   ├─▶ /api/image (Claude Haiku + ricerca web) ─▶ foto
                                                   └─▶ /api/references (Claude + ricerca web) ─▶ fonti
```

1. `src/lib/use-speech.ts`: trascrizione continua nella lingua scelta (12 lingue in
   `src/lib/languages.ts`), che si riavvia da sola dopo i silenzi. Nel parlato continuo inoltra
   già la parte stabile del testo provvisorio, senza aspettare le pause.
2. `src/lib/use-director.ts`: raccoglie il parlato e invia una richiesta ogni 14 parole oppure
   dopo 1,8 s di pausa, una sola alla volta, con il parlato precedente come contesto.
3. `src/app/api/slide/route.ts`: Claude (`claude-opus-5-5`, effort `low` per la latenza) con
   output strutturato risponde con 0–3 passi (`update` per arricchire la slide, `new` per una
   nuova) e con l'eventuale frase rimasta in sospeso, che torna nella richiesta successiva.
4. `src/components/slide-view.tsx`: gli 8 layout, animati con Motion.
5. `src/app/api/image/route.ts`: tre ricerche web parallele con `claude-haiku-5-5`, lettura
   dell'immagine principale delle pagine trovate e scelta visiva della candidata migliore.
6. `src/app/api/references/route.ts`: ricerca web delle fonti citate, aggiunte come note con link.

La specifica completa è in [`openspec/specs/live-stage/spec.md`](openspec/specs/live-stage/spec.md).

## Rigenerare la demo

La demo e gli screenshot qui sopra sono generati da `scripts/record-demo.mjs`: un discorso
scritto prende il posto del microfono, le slide sono quelle vere prodotte da Claude.

```bash
npx playwright install chromium   # la prima volta
npm run dev                       # in un altro terminale
npm run demo                      # scrive docs/*.jpg, docs/demo.mp4 e docs/demo.gif (serve ffmpeg)
```

## Stack

Next.js 16 · React 19 · Tailwind CSS 4 · Motion · Anthropic SDK · Zod · Web Speech API
