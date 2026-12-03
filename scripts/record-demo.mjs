// Registra la demo del README: un discorso finto al posto del microfono, slide vere generate da Claude.
// Richiede il server avviato (npm run dev) e Chromium per Playwright (npx playwright install chromium).
// Uso: npm run demo  →  docs/*.jpg (screenshot), docs/demo.mp4 e docs/demo.gif (serve ffmpeg).
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL = process.env.DEMO_URL ?? "http://localhost:3000";
const DOCS = path.resolve(import.meta.dirname, "../docs");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-slides-demo-"));

// Ogni frase viene "detta" parola per parola, poi chiusa come risultato finale.
const TALK = [
  "Oggi vi parlo di come l'intelligenza artificiale sta cambiando il modo in cui lavoriamo",
  "secondo uno studio di McKinsey il sessanta per cento delle attività in ufficio può essere automatizzato almeno in parte",
  "ci sono tre cose da fare subito: formare le persone, scegliere bene gli strumenti e misurare i risultati",
  "ecco una foto del Colosseo, dove abbiamo fatto il nostro primo workshop",
  "come diceva Alan Kay, il modo migliore per prevedere il futuro è inventarlo",
];
// Screenshot da salvare dopo ogni frase (null = nessuno) e attesa per la risposta di Claude.
const SHOTS = [null, "slide-stat", "slide-bullets", "slide-image", "slide-quote"];
const WAIT = [9000, 16000, 9000, 14000, 16000];

// SpeechRecognition finta: stessa interfaccia della Web Speech API usata da use-speech.ts.
function fakeSpeech(talk) {
  class FakeRecognition {
    constructor() {
      this.onresult = this.onerror = this.onend = null;
    }
    start() {
      if (window.__talkStarted) return;
      window.__talkStarted = true;
      const results = [];
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      (async () => {
        await wait(800);
        for (let i = 0; i < talk.length; i++) {
          const words = talk[i].split(" ");
          for (let w = 1; w <= words.length; w++) {
            results[i] = { isFinal: false, 0: { transcript: words.slice(0, w).join(" ") } };
            this.onresult?.({ resultIndex: i, results });
            await wait(230);
          }
          results[i] = { isFinal: true, 0: { transcript: talk[i] } };
          this.onresult?.({ resultIndex: i, results });
          window.__phrase = i + 1;
          while (window.__hold !== i + 1) await wait(100);
        }
      })();
    }
    stop() {
      this.onend?.();
    }
    abort() {}
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeRecognition;
  // Niente indicatore di sviluppo di Next nelle immagini.
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.head.appendChild(style);
  });
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
await context.addInitScript(fakeSpeech, TALK);
const page = await context.newPage();
await page.goto(URL);
await page.waitForTimeout(1500);

const shot = (name) => page.screenshot({ path: path.join(TMP, `${name}.png`) });
await shot("start");

// Video: screenshot in loop (il video nativo di Playwright e lo screencast CDP tagliano il fondo della pagina).
const frames = [];
let recording = true;
const recorder = (async () => {
  while (recording) {
    const t = Date.now() / 1000;
    const file = path.join(TMP, `f${String(frames.length).padStart(5, "0")}.jpg`);
    try {
      await page.screenshot({ path: file, type: "jpeg", quality: 85, scale: "css" });
      frames.push({ file, t });
    } catch {}
  }
})();

await page.getByRole("button", { name: /Inizia a parlare/ }).click();
for (let i = 0; i < TALK.length; i++) {
  if (i === 2) {
    // Sottotitoli live mentre si parla.
    await page.waitForTimeout(2500);
    await shot("captions");
  }
  await page.waitForFunction((n) => window.__phrase === n, i + 1, { timeout: 120_000 });
  await page.waitForTimeout(WAIT[i]);
  if (SHOTS[i]) {
    await page.mouse.move(640, 300); // fa ricomparire la barra
    await page.waitForTimeout(400);
    await shot(SHOTS[i]);
  }
  await page.evaluate((n) => (window.__hold = n), i + 1);
}
await page.waitForTimeout(2000);
recording = false;
await recorder;
await browser.close();

fs.mkdirSync(DOCS, { recursive: true });
const ffmpeg = (...args) => execFileSync("ffmpeg", ["-y", "-v", "error", ...args], { stdio: "inherit" });

for (const name of ["start", "captions", ...SHOTS.filter(Boolean)]) {
  ffmpeg("-i", path.join(TMP, `${name}.png`), "-vf", "scale=1600:-1", "-q:v", "3", path.join(DOCS, `${name}.jpg`));
}

const list = frames
  .map((f, k) => `file '${f.file}'\nduration ${((frames[k + 1]?.t ?? f.t + 1) - f.t).toFixed(3)}`)
  .concat(`file '${frames.at(-1).file}'`)
  .join("\n");
fs.writeFileSync(path.join(TMP, "frames.txt"), list);
const mp4 = path.join(DOCS, "demo.mp4");
ffmpeg("-f", "concat", "-safe", "0", "-i", path.join(TMP, "frames.txt"), "-vf", "fps=30,scale=1280:720",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "slow", "-movflags", "+faststart", mp4);
// GIF accelerata per il README.
ffmpeg("-i", mp4, "-vf",
  "setpts=PTS/2.2,fps=12,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
  path.join(DOCS, "demo.gif"));

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`Demo salvata in ${DOCS}`);
