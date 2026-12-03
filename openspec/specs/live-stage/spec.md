# Live Stage — specifica

## Scopo
Durante un talk dal vivo, il relatore parla e la pagina proiettata mostra una slide
generata da Claude a partire da ciò che sta dicendo, aggiornata in tempo reale.

## Flusso
1. Il relatore apre `/`, preme **Inizia** (o `Spazio`) e concede il microfono.
2. La Web Speech API (`continuous`, `interimResults`) trascrive nella lingua scelta dal relatore
   (selettore nella schermata iniziale e nella barra, ricordato in `localStorage`; default `it-IT`).
   L'API riconosce una lingua alla volta, senza rilevamento automatico: cambiarla mentre si ascolta
   riavvia il riconoscitore. Claude riceve la lingua e scrive le slide in quella lingua
   (le query delle immagini restano in inglese). Nel parlato continuo
   Chrome chiude un risultato solo alle pause: la parte già stabile del testo provvisorio
   (tutto tranne le ultime 4 parole) viene inoltrata a blocchi di almeno 8 parole, ogni parola una volta sola.
3. Il client tiene in memoria tutta la trascrizione e invia a `POST /api/slide` quando:
   - si accumulano almeno **14 parole** nuove, oppure
   - c'è una pausa di **1,8 s** dopo testo nuovo.
   Una sola richiesta alla volta; il testo arrivato nel frattempo parte subito dopo.
   La richiesta contiene il parlato già trasformato in slide (ultimi 6000 caratteri, come contesto)
   e il testo nuovo, compreso l'eventuale periodo rimasto in sospeso dalla richiesta precedente.
4. Claude ricostruisce i periodi (la trascrizione non ha punteggiatura) e risponde con
   `steps` (0–3 passi in ordine, uno per periodo concluso che cambia le slide) e `unfinished`:
   - nessun passo: la slide corrente va ancora bene;
   - `update`: stessa idea, la slide si arricchisce (stesso id, transizione morbida);
   - `new`: idea nuova, nuova slide (transizione di uscita/entrata);
   - `unfinished`: le ultime parole che formano una frase non ancora conclusa; non diventano
     slide e tornano all'inizio del testo nuovo nella richiesta successiva (max 50 parole).
5. Le slide precedenti restano nello storico, navigabile con le frecce.

## Modello dati
```ts
Slide = {
  id: string
  layout: "statement" | "bullets" | "quote" | "stat" | "comparison" | "table" | "content"
  eyebrow: string | null      // etichetta piccola sopra il titolo
  title: string               // max ~8 parole
  body: string | null         // content: 1-2 frasi di spiegazione
  points: string[]            // bullets (max 4) / content (chip) / comparison ("A|B")
  stat: { value: string; label: string } | null
  quote: string | null
  table: { columns: string[]; rows: string[][] } | null   // 2-4 colonne, 2-5 righe
  references: { label: string; query: string }[]          // solo fonti citate a voce
}
```

## Riferimenti
- Claude estrae solo le fonti citate esplicitamente dall'oratore (`label` + `query`).
- Per ogni nuova fonte il client chiama `POST /api/references` in background: Claude con
  `web_search` trova la fonte primaria e la restituisce con il tool strict `submit_source`.
- L'URL è accettato solo se compare nei risultati di ricerca; altrimenti `missing`.
- La nota in fondo alla slide mostra `verifica fonte…` → titolo + editore + anno con link,
  oppure l'etichetta con "fonte non verificata". Chiave: etichetta normalizzata.

## Richieste esplicite
- "Ecco una tabella di…", "vi mostro…", "elenchiamo…": Claude compila il contenuto con le sue
  conoscenze (`generated: true`) e la slide mostra la nota "Contenuto generato da Claude".

## Immagini
- `image: { query, alt, role, graphic }` (query in inglese per la ricerca immagini web).
- `role: "background"`: atmosfera/contesto, il testo resta protagonista. Foto a tutto schermo
  (`object-cover`) dietro a qualsiasi layout; velo scuro più deciso sotto i layout di testo.
  Con layout `image` = hero con titolo in basso a sinistra.
- `role: "content"`: l'immagine è ciò che si guarda (logo, prodotto, opera, persona nota).
  Mai ritagliata (`object-contain`). Layout `image` = immagine grande a destra (6 colonne) con
  didascalia a sinistra (3 colonne); con qualsiasi altro layout = affiancata a destra (4 colonne).
- Foto chieste a voce ("ecco una foto di…", "vi mostro…"): si aggiungono alla slide corrente con
  `update` e `role: "content"` se l'argomento è lo stesso; slide nuova `image` solo con schermo vuoto
  o argomento nuovo. Negli aggiornamenti successivi l'immagine resta (stessa query e ruolo).
- `graphic: true` (loghi, icone, schemi, mappe): su piano chiaro `neutral-100` con padding, così
  i loghi scuri su fondo trasparente restano leggibili; la ricerca parte da Commons `filetype:drawing`.
- Persone private (es. "sono Alessandro Cascone"): mai cercarne immagini; statement con il nome,
  eventuale sfondo solo del luogo/ambito citato.
- `GET /api/image?q=` cerca solo sul web, senza immagini provvisorie né ripieghi (~4–9 s):
  1. tre ricerche web parallele con Claude Haiku (`web_search_20250305`, una ricerca ciascuna,
     senza ragionamento): soggetto, pagine editoriali/ufficiali, unsplash.com;
  2. i risultati vengono alternati, scartando archivi stock, marketplace e social (bloccano la
     lettura o mettono filigrane); fino a 10 pagine;
  3. per ogni pagina, in parallelo: immagine principale (`og:image`/`twitter:image`) e download
     (le anteprime Unsplash vengono richieste senza il logo sovrapposto);
  4. Haiku guarda fino a 5 candidate e sceglie quella che mostra davvero il soggetto, scartando
     loghi del sito, banner, filigrane e soggetti sbagliati. Nessuna adatta = nessuna immagine.
  In cache solo i risultati trovati. Credito (dominio della pagina) sempre visibile con link. Le immagini si caricano senza referrer.
- Il client precarica l'immagine prima di mostrarla; lo spazio laterale è riservato durante il carico.

## Tabelle
- Usate quando più elementi sono descritti sugli stessi attributi; con `update` crescono riga per riga.
- Celle non dette dall'oratore: "—". Colonne interamente numeriche allineate a destra, `tabular-nums`.

## Design system
- **Tema**: dark, neutri shadcn (`zinc`), un solo accento (`--primary`) per il dato chiave.
- **Tipografia**: Geist. Titoli 600–700, `tracking-tighter`, `clamp(2.5rem, 6vw, 6.5rem)`.
  Eyebrow in mono, maiuscolo, `text-muted-foreground`.
- **Spazio**: slide su griglia 12 colonne, contenuto allineato a sinistra e spostato
  in modo asimmetrico (colonne 2–10), molto spazio vuoto.
- **Movimento**: entrata con `y: 24 → 0`, `blur 8px → 0`, testo a cascata (stagger 60 ms);
  uscita con dissolvenza e `y: -16`. Rispettare `prefers-reduced-motion`.
- **Interfaccia di controllo**: barra inferiore discreta che si nasconde dopo 3 s di inattività
  del mouse. Contiene microfono, stato, sottotitolo live e contatore.

## Tastiera
`Spazio` microfono on/off · `←/→` storico · `F` schermo intero · `C` sottotitoli on/off

## Vincoli
- La chiave `ANTHROPIC_API_KEY` resta lato server.
- Browser supportati: Chrome / Edge. Altrove viene mostrato un avviso.
