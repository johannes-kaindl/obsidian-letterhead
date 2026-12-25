/**
 * GUI-Smoke-Treiber — fährt die mechanisch entscheidbaren Abnahmepunkte gegen ein
 * **laufendes** Obsidian statt von Hand.
 *
 * Warum getrackt (CORE-TEST-02 b): Letterheads teuerste Defekte lagen alle in der Naht
 * zwischen Obsidian und der puren Engine, wo kein Unit-Test hinsieht — **das Export-DOM
 * ist nicht das Preview-DOM**. Drei belegte Fälle, alle gegen den Obsidian-Mock unsichtbar
 * und hier rot: ein Codeblock verschwand aus dem PDF, sobald ein Fence ohne Leerzeile an
 * einer Textzeile klebte, und `LETTERHEADCODE0` wurde stattdessen als Fließtext gedruckt
 * (bestand seit 1.4.0, behoben in 1.6.4); MathJax und nacktes SVG fielen spurlos UND
 * ungezählt aus dem PDF, weil der Fallback nur `textContent` prüfte; `- [ ]`/`- [x]`
 * wurden optisch gleiche Bullets.
 *
 * Der Prüfgegenstand ist deshalb nicht das DOM, sondern **das erzeugte PDF**: der Treiber
 * liest die Datei, die im Vault landet, und misst ihren Text. Das ist das Versprechen des
 * Plugins („echtes, textselektierbares Vektor-PDF") und zugleich der einzige Ort, an dem
 * sich Degradation von Verlust unterscheiden lässt.
 *
 * ## Was er bewusst NICHT auslöst
 *
 * `letterhead:print-letter` ruft auf dem Desktop `doPrint()` und öffnet damit den
 * **OS-Druckdialog**. Ein modaler Systemdialog blockiert jede weitere CDP-Kommunikation, der
 * Lauf hinge und niemand sähe warum. Der Haupt-/Ribbon-Befehl `letterhead:export-letter` ist
 * seit der Zusammenlegung der PDF-Wege dialogfrei (Kit-Druckmodul, Gruppe J) und wird gemessen.
 * Die Gruppen B–I fahren `letterhead:export-letter-pdf` (`exportLetterPdf`), die Vektor-Engine,
 * deren Content-Streams der Treiber ohne PDF-Bibliothek liest. Der Druckdialog bleibt
 * Handarbeit und steht als übersprungener Punkt im Protokoll — eine stillschweigend
 * ausgelassene Prüfung liest sich hinterher wie eine grüne.
 *
 * ## Voraussetzung
 *
 * Der Treiber läuft gegen eine **Zweitinstanz** mit eigenem Profil und eigenem Port — nie gegen
 * die reguläre Instanz (9222), an der andere Sessions hängen; ein `quit` träfe deren Zustand.
 * `--port` ist Pflicht, einen Standardport gibt es nicht.
 *
 * Lauf: `tools/obsidian-cdp/messlauf.sh` (Dach, README § Messlauf in einem Aufruf) startet die Zweitinstanz, hält den Lock (`--exclusive focus`, davor, mit `export`)
 * und räumt auf; das Rezept steht nur dort. Für diesen Treiber: `REPO=obsidian-letterhead PORT=9389` (Port als Vorschlag, jeder freie geht).
 *
 * Besonderheiten dieses Treibers (aus dem früheren Rezept übernommen):
 *   Setup (`--setup`): Staging-Vault aus fixtures/vault/ ($STAGING_VAULTS_DIR)
 *
 * Vertrauensdialog und Restricted Mode des frischen Profils hebt der Treiber selbst auf
 * (`bereiteInstanzVor`, Punkt A1). Je Messlauf ein frischer Prozess; der erste Lauf nach der
 * Profilanlage ist ein Aufwärmlauf und zählt nicht.
 *
 * Bilanz: vier Zustände nach CORE-TEST-19 (grün · rot · übersprungen · nichts gemessen), die
 * Soll-Liste `PUNKTE` ist der Nenner; Exit 1 bei Rot oder „nichts gemessen“, Exit 2 bei Abbruch.
 *
 * Typen: `tsconfig.scripts.json` (im `gate` über `npm run typecheck:scripts`).
 */

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cwd } from 'node:process';

import { createBilanz, parseArgs, runDriver } from '../../../tools/obsidian-cdp/bilanz.js';
import { Cdp, attachTo, beimAbbruch, bereiteInstanzVor, clearNotices, closeExtraLeaves, istAbgebrochen, notices, openExisting, pollUntil, requireVisible, schliesseDialog, schliesseEinstellungen } from '../../../tools/obsidian-cdp/cdp.js';
import { beurteileTeilen, gegenprobeAntwort, loeseExportAus, raeumeOrdnerAuf, stelleOrdnerHer, stubAn, stubAus, type TeilenBeobachtung, type TeilenTeilurteil } from '../../../tools/obsidian-cdp/teilen.js';
import { buildVault, requireEigenerBuild, stagingVaultDir } from '../../../tools/obsidian-cdp/vault.js';

const REPO_NAME = 'obsidian-letterhead';
const PLUGIN_ID = 'letterhead';
const REPO_ROOT = cwd();
const FIXTURE_DIR = join(REPO_ROOT, 'fixtures/vault');

/* ---------------------------------------------------------------- Protokoll */

/** Soll-Liste aller Prüfpunkte — der Nenner der Bilanz (CORE-TEST-19). Ein Punkt, der nie
 *  aufgezeichnet wird, zählt als „nichts gemessen“ und setzt Exit 1. */
const PUNKTE = [
  'A1 Plugin geladen',
  'A2 alle fünf Befehle registriert',
  'A3 Ribbon-Knopf vorhanden',
  'B0 Kein liegen gebliebener Test-Ausgabepfad aus einem abgebrochenen Vorlauf',
  'B1 PDF entsteht neben der Notiz',
  'B2 Datei ist ein PDF',
  'B3 Notice nennt den gespeicherten Pfad',
  'B4 Text ist Vektor-Text in Core-14-Schriften',
  'C1 Empfängeranschrift, alle drei Zeilen',
  'C2 Betreff, Anrede, Gruß, Unterschrift',
  'C3 Infoblock trägt die Bezugszeichen',
  'C4 Anlagenvermerk',
  'C5 Absender aus den Einstellungen im Briefkopf',
  'C6 Umlaute und € kommen als WinAnsi durch',
  'C7 Fließtext samt Auszeichnungen',
  'D1 englische Aliasse treffen dieselben Felder',
  'D2 Schlüssel case-insensitiv, Trennzeichen egal',
  'D3 language: en schaltet die Brief-Etiketten um',
  'D4 Degradations-Platzhalter folgt der Briefsprache',
  'D5 Formel trägt ihre LaTeX-Quelle in der Briefsprache',
  'E1 Tabellenzellen stehen im PDF',
  'E2 Task-Zustände sind unterscheidbar',
  'E3 Codeblock mit Leerzeile davor',
  'E4 klebender Fence: Codeblock überlebt, kein roher Platzhalter',
  'E5 rohes SVG degradiert sichtbar zu [Grafik]',
  'E6 PNG ist als Bild eingebettet, nicht als Platzhalter',
  'E7 Notice zählt die vereinfachten Elemente',
  'E8 Formeln stehen als Markierung mit LaTeX-Quelle im PDF',
  'F1 Brief bricht auf mehrere Seiten um',
  'F2 erster, mittlerer und letzter Absatz sind da',
  'G1 nextToNote legt neben der Notiz ab, nicht in der Wurzel',
  'G2 zweiter Export überschreibt nicht, sondern zählt hoch',
  'G3 Dateiname folgt dem Schema {datum} {empfaenger}',
  'G4 customFolder legt den Zielordner an und schreibt hinein',
  'G5 Ausgabeordner-Feld schlägt vorhandene Ordner vor',
  'H1 Vorschau-Modal öffnet',
  'H2 Vorschau paginiert in Blätter',
  'H3 Falz- und Lochmarken sind gezeichnet',
  'I1 Teilen: Fremddatei im Export-Ordner löst die Rückfrage aus, „Keep them“ lässt sie liegen',
  'I2 Teilen: „Delete them“ löscht die Fremddatei, eigene Reste verschwinden in beiden Fällen',
  'I3 Teilen: ohne Fremddatei keine Rückfrage, die Datei geht an die Standard-App (Stub)',
  'I4 Teilen: die Antwort auf die Rückfrage entscheidet (Gegenprobe zu I1 und I2)',
  'J1 Haupt-Befehl: Browser-PDF über das Kit-Druckmodul, Datei ohne Druckdialog',
  'J2 Rückfall: scheitert das Druckmodul, entsteht das Vektor-PDF und der Hinweis',
  'J3 @page-Ränder im Browser-PDF: Standard 10/25/20 mm (Folgeseiten oben ab 25 mm, unten bis 20 mm)',
  'J4 @page-Ränder im Browser-PDF: Tokens --bk-print-margin-* auf 0mm rücken Folgeseiten bis an den Papierrand (Gegenprobe zu J3)',
  'J5 Callout im Browser-PDF: Titel neben begrenztem Symbol im Kasten (mit Gegenprobe ohne die Regeln)',
  'K1 Name neben dem Logo: Vektor-PDF zeigt den Absendernamen nur mit eingeschalteter Option',
  'K2 Name neben dem Logo: Browser-PDF zeigt den Absendernamen nur mit eingeschalteter Option',
  'L1 Mermaid-Fence in Callout und Zitat: das Diagramm ist im Vektor-PDF gezeichnet',
  'L2 Browser-PDF: Mermaid gezeichnet (Knotenbeschriftung, kein Quelltext), Rahmentexte und das eingebettete PNG stehen im PDF',
  'M1 Callout-Icon ist Dekoration: genau drei vereinfachte Elemente (zwei Formeln, ein SVG), ein [Grafik]',
  'N1 Waisenschutz: Überschrift steht mit dem Bild auf einer Seite, nicht allein am Seitenende',
  'O1 Rechnung mit sieben Spalten: Wörter, Datum und Preis bleiben ganz, die Tabelle steht vollständig und in voller Größe auf dem Blatt',
  'O2 Tabelle breiter als das Blatt: kein Text fehlt, der Brief behält seine Größe',
  'O3 Tabelle mit 40 Spalten: der Hinweis erscheint, bei O1 und O2 nicht',
  'Druckdialog (letterhead:print-letter)',
  'iOS-Share-Kaskade (navigator.canShare → share → openWithDefaultApp)',
  'SVG-Logo im Briefkopf',
] as const;

const bilanz = createBilanz({ punkte: PUNKTE });
const { record, skipped, unmeasured } = bilanz;

const warnungen: string[] = [];

/* ------------------------------------------------------- PDF ohne Bibliothek */

/* Die drei Lesefunktionen sind aus obsidian-paperize/scripts/gui-smoke.ts übernommen,
   2026-09-02 — beide Plugins fahren dieselbe vendorte Kit-Engine, also gelten dieselben
   Zusagen über das Dateiformat. Herkunft steht hier, damit die Extraktions-Schwelle
   (Dach-AGENTS Punkt 3) eine Kopier-Kette nicht als zweiten unabhängigen Beleg zählt.
   `winAnsi` ist neu und letterhead-eigen: das Fixture prüft ausdrücklich das €-Zeichen. */

/**
 * Text aus einem Letterhead-PDF.
 *
 * Geht ohne Parser, weil die Engine ihre Content-Streams **unkomprimiert** schreibt (kein
 * `/Filter /FlateDecode` auf Seiteninhalten) und jeden Textlauf als einzelnes `(...) Tj`
 * setzt. Escaped werden dort nur `(`, `)` und `\`, mehr muss diese Funktion nicht
 * rückgängig machen.
 *
 * Gelesen wird als latin1: die Bytes sind WinAnsi, und jeder andere Weg (utf8) macht aus
 * einem Umlaut zwei Ersatzzeichen — genau der Punkt, den C5 prüft.
 */
function pdfText(bytes: Buffer): string {
  const roh = bytes.toString('latin1');
  const stuecke: string[] = [];
  const re = /\(((?:\\.|[^()\\])*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(roh)) !== null) {
    stuecke.push(m[1].replace(/\\([()\\])/g, '$1'));
  }
  return winAnsi(stuecke.join('\n'));
}

/**
 * WinAnsi → Unicode für den Bereich 0x80–0x9F.
 *
 * Latin-1 und WinAnsi stimmen ab 0xA0 überein — Umlaute kommen also von selbst richtig
 * heraus. Darunter liegt WinAnsis eigene Belegung, und dort steht das **€** (0x80). Ohne
 * diese Umschrift wäre der €-Prüfpunkt dauerhaft rot bei intaktem Code: das Zeichen ist im
 * PDF vorhanden und korrekt kodiert, nur der Leser hier läse es als Steuerzeichen. Ein
 * Prüfwerkzeug, das seinen eigenen Messkanal falsch dekodiert, meldet den Fehler beim
 * Prüfling.
 */
function winAnsi(s: string): string {
  const tabelle: Record<number, string> = {
    0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
    0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
    0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
    0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
  };
  return s.replace(/[\u0080-\u009f]/g, (c) => tabelle[c.charCodeAt(0)] ?? c);
}

/** Seitenzahl aus dem `/Pages`-Objekt. */
function pdfSeiten(bytes: Buffer): number {
  const m = /\/Type\s*\/Pages\s*\/Count\s+(\d+)/.exec(bytes.toString('latin1'));
  return m ? Number(m[1]) : 0;
}

/** Die Core-14-Schriften, die das PDF als `/Type1`-Objekte führt. Ein eingebetteter
 *  Font-Stream hätte `/FontFile`; letterheads bewusste Grenze ist, dass es keinen gibt. */
function pdfFonts(bytes: Buffer): string[] {
  const roh = bytes.toString('latin1');
  const namen = new Set<string>();
  const re = /\/BaseFont\s*\/([A-Za-z0-9-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(roh)) !== null) namen.add(m[1]);
  return [...namen].sort();
}

/** Enthält das PDF ein eingebettetes Rasterbild? Die Engine schreibt Bilder als JPEG
 *  (`/DCTDecode`) — das unterscheidet ein wirklich eingebettetes Bild von einem
 *  `[Bild: …]`-Platzhalter, der nur Text wäre. */
function pdfHatBild(bytes: Buffer): boolean {
  return /\/DCTDecode/.test(bytes.toString('latin1'));
}

/** Inhalt je Seite (Reihenfolge der Seiten), aus den Content-Streams: Textläufe als eigene Zeilen, ein Bild als `[Bild]`.
 *  Die Engine schreibt je Seite ein `/Type /Page` mit `/Contents <n> 0 R` und den Stream unkomprimiert; wer eine
 *  Seite zuordnen will, braucht also keinen Parser. Leer, wenn die Struktur nicht erkennbar ist (dann ist der
 *  Aufrufer „nichts gemessen“, nicht rot). */
function pdfSeitenInhalt(bytes: Buffer): string[] {
  const roh = bytes.toString('latin1');
  const streams = new Map<number, string>();
  const objRe = /(\d+) 0 obj\n<< \/Length \d+ >>\nstream\n([\s\S]*?)\nendstream/g;
  let o: RegExpExecArray | null;
  while ((o = objRe.exec(roh)) !== null) streams.set(Number(o[1]), o[2]);
  const seiten: string[] = [];
  const pageRe = /\/Type \/Page \/Parent[\s\S]*?\/Contents (\d+) 0 R/g;
  let p: RegExpExecArray | null;
  while ((p = pageRe.exec(roh)) !== null) {
    const stream = streams.get(Number(p[1])) ?? '';
    const teile: string[] = [];
    const opRe = /\(((?:\\.|[^()\\])*)\)\s*Tj|\/(\w+) Do/g;
    let t: RegExpExecArray | null;
    while ((t = opRe.exec(stream)) !== null) teile.push(t[1] !== undefined ? t[1].replace(/\\([()\\])/g, '$1') : '[Bild]');
    seiten.push(winAnsi(teile.join('\n')));
  }
  return seiten;
}

/* ------------------------------------------------------------------ Helfer */

interface VaultInfo {
  basePath: string;
  configDir: string;
  name: string;
}

/** Wo liegt der Vault, gegen den DIESER Lauf fährt? Aus der laufenden Instanz gefragt,
 *  nicht aus `stagingVaultDir()` abgeleitet: ein Treiber dockt per `--vault` an ein
 *  beliebiges Fenster an, und ein Guard, der den konfigurierten statt des benutzten
 *  Gegenstands prüft, meldet grün über eine Datei, die mit dem Lauf nichts zu tun hat.
 *  Geprüft wird, was gemessen wird. */
async function vaultInfo(cdp: Cdp): Promise<VaultInfo> {
  return cdp.evaluate<VaultInfo>(`
    return {
      basePath: app.vault.adapter.basePath,
      configDir: app.vault.configDir,
      name: app.vault.getName(),
    };
  `);
}

async function setSettings(cdp: Cdp, patch: Record<string, unknown>): Promise<void> {
  await cdp.evaluate(`
    const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}];
    Object.assign(p.settings, ${JSON.stringify(patch)});
    await p.saveSettings();
    await new Promise((r) => setTimeout(r, 200));
    return true;
  `);
}

async function readSettings(cdp: Cdp): Promise<Record<string, unknown>> {
  return cdp.evaluate<Record<string, unknown>>(`
    return JSON.parse(JSON.stringify(app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].settings));
  `);
}

/**
 * Eine Notiz öffnen und den **Vektor-PDF**-Befehl auslösen; liefert den Notice-Text.
 *
 * Die Notice wird VOR dem Warten auf die Datei gelesen — sie verschwindet nach wenigen
 * Sekunden, und ein Punkt, der beides aus einem Aufruf braucht, hätte sonst je nach
 * Schreibdauer mal Text und mal nicht: sporadisch rot bei intaktem Code, und das ist
 * teurer als dauerhaft rot.
 */
async function exportPdf(cdp: Cdp, notePath: string, befehl = 'export-letter-pdf'): Promise<string> {
  await clearNotices(cdp);
  const offen = await openExisting(cdp, notePath, 'preview');
  if (!offen) throw new Error(`Notiz ließ sich nicht öffnen oder rendern: ${notePath}`);
  await closeExtraLeaves(cdp);
  await cdp.evaluate(`
    app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:${befehl}`)});
    return true;
  `);
  const text = await pollUntil<string>(
    cdp,
    'const t = [...document.querySelectorAll(".notice")].map((n) => n.textContent.trim()).join(" | "); return t || null;',
    15_000,
    250,
  );
  // Der Schreibvorgang läuft asynchron weiter, auch wenn die Notice schon steht.
  await new Promise((r) => setTimeout(r, 600));
  return text ?? (await notices(cdp));
}

/** Auf eine Datei im Vault warten (Node-seitig — der Treiber liest sie danach selbst). */
async function warteAufDatei(pfad: string, fristMs = 12_000): Promise<boolean> {
  const ende = Date.now() + fristMs;
  while (Date.now() < ende) {
    if (existsSync(pfad)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

/** Erzeugte PDFs wieder wegräumen. Der Staging-Vault ist Wegwerfware, aber ein Lauf, der
 *  seine Ausgabe stehen lässt, verfälscht den nächsten: G2 misst die Zählung „Name 2.pdf“, und
 *  die wäre beim zweiten Mal grün aus dem falschen Grund. */
function raeumePdfs(vaultDir: string): number {
  let n = 0;
  const lauf = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const eintrag of readdirSync(dir, { withFileTypes: true })) {
      if (eintrag.name === '.obsidian') continue;
      const p = join(dir, eintrag.name);
      if (eintrag.isDirectory()) lauf(p);
      else if (eintrag.name.endsWith('.pdf')) { rmSync(p, { force: true }); n++; }
    }
  };
  lauf(vaultDir);
  return n;
}

/** Alle Marker, die im PDF-Text stehen müssen — und die, die nicht dürfen. Liefert eine
 *  lesbare Bilanz statt eines nackten `false`: ein roter Punkt, der weder Eingabe noch
 *  Antwort nennt, blockiert die Fehlersuche (CORE-TEST-14). */
function markerBilanz(text: string, erwartet: string[]): { ok: boolean; detail: string } {
  const fehlend = erwartet.filter((m) => !text.includes(m));
  return {
    ok: fehlend.length === 0,
    detail: fehlend.length === 0
      ? `${erwartet.length}/${erwartet.length} Marker im PDF`
      : `fehlend: ${fehlend.join(', ')} (von ${erwartet.length})`,
  };
}

/* ------------------------------------------------------------- Prüfpunkte */

async function pruefeGrundlage(cdp: Cdp, v: VaultInfo): Promise<void> {
  console.log('\nA · Grundlage');

  // Ein frisches Profil startet im Restricted Mode und fragt nach dem Vertrauen in den Vault-
  // Ersteller; beides erledigt `bereiteInstanzVor` — aber NUR im eigenen Staging-Vault
  // (`nurVault`). In einem fremden Vault wäre das ein Eingriff in den Wirt; dort bleibt der
  // Punkt rot und nennt den Grund.
  const klar = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: 'en' });
  const geladen = await cdp.evaluate<boolean>(
    `return Boolean(app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]);`,
  );

  record(
    'A1 Plugin geladen',
    geladen,
    geladen
      ? `Vault ${v.name} (${klar.hinweis})`
      : `app.plugins.plugins.${PLUGIN_ID} fehlt — ${klar.hinweis}${
          v.name === REPO_NAME ? '' : ` · Vault "${v.name}" ist nicht der Staging-Vault, deshalb kein Freischaltversuch`
        }`,
  );
  if (!geladen) throw new Error('Ohne geladenes Plugin ist jeder weitere Punkt gegenstandslos.');

  const befehle = await cdp.evaluate<string[]>(`
    const ids = ["export-letter", "export-letter-pdf", "print-letter", "open-preview", "insert-frontmatter"];
    return ids.filter((id) => Boolean(app.commands.commands[${JSON.stringify(PLUGIN_ID)} + ":" + id]));
  `);
  record(
    'A2 alle fünf Befehle registriert',
    befehle.length === 5,
    `${befehle.length}/5: ${befehle.join(' · ') || 'keiner'}`,
  );

  // Über den plugin-eigenen aria-label einsteigen, nicht über `.side-dock-ribbon-action`:
  // die Klasse gehört Obsidian, und dessen eigene Ribbon-Knöpfe stehen davor.
  const ribbon = await cdp.evaluate<string | null>(`
    const kandidaten = [...document.querySelectorAll(".side-dock-ribbon-action")];
    const treffer = kandidaten.find((el) => /brief|letter/i.test(el.getAttribute("aria-label") || ""));
    return treffer ? treffer.getAttribute("aria-label") : null;
  `);
  record('A3 Ribbon-Knopf vorhanden', Boolean(ribbon), ribbon ?? 'kein Ribbon-Knopf mit Brief-/Letter-Label');
}

async function pruefeGrundfall(cdp: Cdp, vaultDir: string): Promise<Buffer> {
  console.log('\nB · Vektor-PDF, Grundfall');

  await setSettings(cdp, {
    outputMode: 'nextToNote',
    filenameTemplate: '{notiz}',
    sender: {
      name: 'MARKSENDNAME Absender AG', zusatz: 'MARKSENDZUSATZ Abteilung Vertrieb',
      strasse: 'MARKSENDSTR Senderweg 9', plzOrt: 'MARKSENDORT 54321 Senderstadt',
      telefon: 'MARKSENDTEL +49 30 000', email: 'MARKSENDMAIL post@example.com',
      web: 'MARKSENDWEB example.com',
    },
  });

  const notice = await exportPdf(cdp, 'Smoke.md');
  const ziel = join(vaultDir, 'Smoke.pdf');
  const da = await warteAufDatei(ziel);
  record(
    'B1 PDF entsteht neben der Notiz',
    da,
    da ? `Smoke.pdf · ${readFileSync(ziel).length} Bytes` : `keine Datei nach 12 s · Notice: ${notice || '(keine)'}`,
  );
  if (!da) throw new Error(`Ohne PDF ist der Rest gegenstandslos. Notice des Prüflings: ${notice || '(keine)'}`);

  const bytes = readFileSync(ziel);
  const magic = bytes.subarray(0, 5).toString('latin1') === '%PDF-';
  record(
    'B2 Datei ist ein PDF',
    magic && bytes.length > 2000,
    `${bytes.subarray(0, 8).toString('latin1').replace(/\n/g, '')} · ${bytes.length} Bytes · ${pdfSeiten(bytes)} Seite(n)`,
  );

  record('B3 Notice nennt den gespeicherten Pfad', notice.includes('Smoke.pdf'), notice || '(keine Notice)');

  // Das Kernversprechen: Vektor-PDF mit echtem Text, keine Rastergrafik einer Seite.
  const fonts = pdfFonts(bytes);
  const core14 = fonts.length > 0 && fonts.every((f) => /^(Helvetica|Times|Courier)/.test(f));
  const eingebettet = /\/FontFile\d?\b/.test(bytes.toString('latin1'));
  record(
    'B4 Text ist Vektor-Text in Core-14-Schriften',
    core14 && !eingebettet,
    `${fonts.join(', ') || 'keine /BaseFont-Objekte'}${eingebettet ? ' · WARNUNG: /FontFile gefunden' : ''}`,
  );

  return bytes;
}

function pruefeBriefinhalt(bytes: Buffer): void {
  console.log('\nC · Der Brief steht im PDF');
  const text = pdfText(bytes);

  const empf = markerBilanz(text, ['MARKEMPFA', 'MARKEMPFB', 'MARKEMPFC']);
  record('C1 Empfängeranschrift, alle drei Zeilen', empf.ok, empf.detail);

  const teile = markerBilanz(text, ['MARKBETREFF', 'MARKANREDE', 'MARKGRUSS', 'MARKSIG']);
  record('C2 Betreff, Anrede, Gruß, Unterschrift', teile.ok, teile.detail);

  const info = markerBilanz(text, ['MARKIHRZ', 'MARKUNSZ', 'MARKDURCHWAHL', 'MARKSTNR']);
  record('C3 Infoblock trägt die Bezugszeichen', info.ok, info.detail);

  const anlagen = markerBilanz(text, ['MARKANLAGE']);
  record('C4 Anlagenvermerk', anlagen.ok, anlagen.detail);

  const absender = markerBilanz(text, ['MARKSENDNAME', 'MARKSENDSTR', 'MARKSENDORT']);
  record('C5 Absender aus den Einstellungen im Briefkopf', absender.ok, absender.detail);

  // Der Zweck der WinAnsi-Kodierung. Ein Ersatzzeichen hier heißt: die Sonderzeichen sind
  // im PDF, aber falsch kodiert — für einen Geschäftsbrief ein sichtbarer Fehler.
  const zeichen = ['äöüß', 'ÄÖÜ', '€'];
  const fehlendeZeichen = zeichen.filter((z) => !text.includes(z));
  record(
    'C6 Umlaute und € kommen als WinAnsi durch',
    fehlendeZeichen.length === 0,
    fehlendeZeichen.length === 0
      ? 'äöüß ÄÖÜ € im PDF-Text'
      : `nicht gefunden: ${fehlendeZeichen.join(' ')} — Ersatzzeichen statt Sonderzeichen?`,
  );

  const body = markerBilanz(text, ['MARKBODY', 'MARKBOLD', 'MARKITAL', 'MARKINLINE', 'MARKABSATZ2']);
  record('C7 Fließtext samt Auszeichnungen', body.ok, body.detail);
}

async function pruefeFrontmatter(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nD · Frontmatter-Auflösung (englische Aliasse + Schlüssel-Normalisierung)');

  const notice = await exportPdf(cdp, 'Smoke-Englisch.md');
  const ziel = join(vaultDir, 'Smoke-Englisch.pdf');
  if (!(await warteAufDatei(ziel))) {
    unmeasured('D1 englische Aliasse treffen dieselben Felder', `Gegenstand nicht erreicht: keine Datei · Notice: ${notice || '(keine)'}`);
    return;
  }
  const text = pdfText(readFileSync(ziel));

  const aliasse = markerBilanz(text, ['MARKENEMPF', 'MARKENGRUSS', 'MARKENSIG', 'MARKENENCL']);
  record('D1 englische Aliasse treffen dieselben Felder', aliasse.ok, aliasse.detail);

  // Der eigentliche Punkt: `norm()` senkt die Schreibweise und wirft `_`, `-`, `.` und
  // Leerzeichen weg. Die drei Schlüssel im Fixture sind absichtlich unterschiedlich
  // geschrieben — `Subject` groß, `SALUTATION` versal, `Your ref` mit Leerzeichen,
  // `our-ref` mit Bindestrich. Fällt die Normalisierung aus, fehlen genau diese Werte,
  // während die kanonisch geschriebenen weiter durchkommen.
  const norm = markerBilanz(text, ['MARKENSUBJ', 'MARKENANREDE', 'MARKENYOURREF', 'MARKENOURREF']);
  record('D2 Schlüssel case-insensitiv, Trennzeichen egal', norm.ok, norm.detail);

  // `language: en` schaltet die gedruckten Etiketten um — nicht die Plugin-Oberfläche.
  const enLabel = /Enclosure/i.test(text);
  const deLabel = /Anlage/i.test(text);
  record(
    'D3 language: en schaltet die Brief-Etiketten um',
    enLabel && !deLabel,
    enLabel ? (deLabel ? 'beide Sprachen im selben Brief' : '"Enclosure(s)" statt "Anlage(n)"') : 'kein englisches Anlagen-Etikett gefunden',
  );

  // Der Degradations-Platzhalter ist ein GEDRUCKTER Text und folgt deshalb der Brief-,
  // nicht der Oberflächensprache. Dieser Punkt ist der einzige, der die Verdrahtung in
  // `main.ts` überhaupt messen kann: im deutschen Brief liefert der Kit-Default denselben
  // Text (`[Grafik]`), ein weggefallenes `placeholders` bliebe dort also unsichtbar.
  const enPh = text.includes('[Graphic]');
  const dePh = text.includes('[Grafik]');
  record(
    'D4 Degradations-Platzhalter folgt der Briefsprache',
    enPh && !dePh,
    enPh
      ? (dePh ? '[Graphic] UND [Grafik] im selben Brief' : '[Graphic] im englischen Brief')
      : (dePh ? '[Grafik] im englischen Brief — placeholders kommen nicht an' : 'kein Platzhalter gefunden — SVG spurlos verschwunden?'),
  );

  // Die Formel-Markierung trägt die LaTeX-Quelle (Kit 0.82.2, `mathSource`) und ist wie der
  // Platzhalter gedruckter Text: im englischen Brief `[Formula: …]`, nie `[Formel: …]`. Das
  // Fixture trägt die Quelle als Marker, weil MathJax 4 die Glyphen als Text schreibt und
  // nur die Quelle in `data-latex` überlebt.
  const enMath = text.includes('[Formula: \\beta + MARKENFORMEL]');
  const deMath = text.includes('[Formel:');
  record(
    'D5 Formel trägt ihre LaTeX-Quelle in der Briefsprache',
    enMath && !deMath,
    enMath
      ? (deMath ? '[Formula: …] UND [Formel: …] im selben Brief' : '[Formula: \\beta + MARKENFORMEL] im englischen Brief')
      : (deMath ? '[Formel: …] im englischen Brief — mathSource kommt nicht an' : 'keine Formel-Markierung mit Quelle — Glyphenreste statt Markierung?'),
  );
}

async function pruefeDegradation(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nE · Reiche Inhalte und Degradation');

  const notice = await exportPdf(cdp, 'Smoke-Reich.md');
  const ziel = join(vaultDir, 'Smoke-Reich.pdf');
  if (!(await warteAufDatei(ziel))) {
    unmeasured('E1 Tabellenzellen stehen im PDF', `Gegenstand nicht erreicht: keine Datei · Notice: ${notice || '(keine)'}`);
    return;
  }
  const bytes = readFileSync(ziel);
  const text = pdfText(bytes);

  const tab = markerBilanz(text, ['MARKTABA', 'MARKTABB']);
  record('E1 Tabellenzellen stehen im PDF', tab.ok, tab.detail);

  // Der Zustand muss unterscheidbar sein — bis 1.6.3 wurden beide zu optisch gleichen
  // Bullets, der Brief log also über den Stand der Aufgaben.
  const tasks = markerBilanz(text, ['MARKTASKOPEN', 'MARKTASKDONE']);
  const zustandSichtbar = /\[\s?\]|\[x\]|☐|☑|✓/i.test(text);
  record(
    'E2 Task-Zustände sind unterscheidbar',
    tasks.ok && zustandSichtbar,
    `${tasks.detail}${zustandSichtbar ? ' · Zustandsmarker vorhanden' : ' · KEIN Zustandsmarker — offen und erledigt sehen gleich aus'}`,
  );

  const code = markerBilanz(text, ['MARKCODEA']);
  record('E3 Codeblock mit Leerzeile davor', code.ok, code.detail);

  // Die Regression aus 1.4.0, behoben in 1.6.4: ein Fence, der ohne Leerzeile an einer
  // Textzeile klebt, ist valides CommonMark. Der Platzhalter landete per Soft Break im
  // selben Absatz, wurde nicht mehr aufgelöst — der Codeblock fiel aus dem PDF UND
  // `LETTERHEADCODE0` wurde als Fließtext gedruckt. Beide Hälften werden geprüft: der
  // Inhalt muss da sein, der rohe Platzhalter darf es nicht.
  const klebendDa = text.includes('MARKCODEKLEBEND');
  const rohSichtbar = /LETTERHEADCODE\d/.test(text);
  record(
    'E4 klebender Fence: Codeblock überlebt, kein roher Platzhalter',
    klebendDa && !rohSichtbar,
    `${klebendDa ? 'Inhalt da' : 'Inhalt FEHLT'} · ${rohSichtbar ? 'LETTERHEADCODE als Fließtext SICHTBAR' : 'kein roher Platzhalter'}`,
  );

  // Rohes SVG trägt keinen Textknoten. Der Fallback prüfte bis 1.6.3 nur `textContent`
  // und ließ es spurlos UND ungezählt fallen.
  record(
    'E5 rohes SVG degradiert sichtbar zu [Grafik]',
    text.includes('[Grafik]'),
    text.includes('[Grafik]') ? '[Grafik] im PDF' : 'kein [Grafik]-Platzhalter — SVG spurlos verschwunden?',
  );

  // Ein wirklich eingebettetes Bild ist ein /DCTDecode-Objekt. Der `[Bild: …]`-Text wäre
  // die Degradation — auf dem Desktop rastert Chromium PNG korrekt, hier muss also das
  // echte Bild stehen.
  const bild = pdfHatBild(bytes);
  record(
    'E6 PNG ist als Bild eingebettet, nicht als Platzhalter',
    bild,
    bild ? '/DCTDecode-Objekt im PDF' : 'kein Bildobjekt — Platzhalter statt Bild?',
  );

  // Die Sammel-Notice ist der Unterschied zwischen Degradation und Verlust: sie sagt, DASS
  // etwas vereinfacht wurde. Schweigt sie, während Inhalt fehlt, ist der Fehler unsichtbar.
  const zahl = /(\d+)\s*(Element|element)/.exec(notice);
  record(
    'E7 Notice zählt die vereinfachten Elemente',
    zahl !== null && Number(zahl[1]) >= 1,
    zahl ? `${zahl[1]} Element(e) gemeldet` : `keine Zahl in der Notice: ${notice || '(keine)'}`,
  );

  // MathJax 4 schreibt die Glyphen als Text in `mjx-c`; der Wandler übernahm sie bis Kit 0.82.2
  // statt die Formel zu markieren (E = mc^2 wurde zu "=2"). Beide Formen — im Satz und als
  // Block — müssen als `[Formel: <Quelle>]` im PDF stehen, die Quelle genau einmal.
  const formelI = text.includes('[Formel: \\alpha + MARKFORMELI]');
  const formelB = text.includes('[Formel: E = mc^2 + MARKFORMELB]');
  const einmal = text.split('MARKFORMELI').length - 1 === 1 && text.split('MARKFORMELB').length - 1 === 1;
  record(
    'E8 Formeln stehen als Markierung mit LaTeX-Quelle im PDF',
    formelI && formelB && einmal,
    `${formelI ? 'Inline-Markierung da' : 'Inline-Markierung FEHLT'} · ${formelB ? 'Block-Markierung da' : 'Block-Markierung FEHLT'} · ${einmal ? 'Quelle je einmal' : 'Quelle fehlt oder doppelt (Glyphenreste?)'}`,
  );
}

async function pruefeMehrseitig(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nF · Mehrseitigkeit');

  const notice = await exportPdf(cdp, 'Smoke-Lang.md');
  const ziel = join(vaultDir, 'Smoke-Lang.pdf');
  if (!(await warteAufDatei(ziel))) {
    unmeasured('F1 Brief bricht auf mehrere Seiten um', `Gegenstand nicht erreicht: keine Datei · Notice: ${notice || '(keine)'}`);
    return;
  }
  const bytes = readFileSync(ziel);
  const seiten = pdfSeiten(bytes);
  record('F1 Brief bricht auf mehrere Seiten um', seiten >= 2, `${seiten} Seite(n)`);

  // Der letzte Absatz ist der Prüfstein: ein Paginierer, der hinten abschneidet, liefert
  // trotzdem ein gültiges mehrseitiges PDF. Erst der letzte Marker belegt Vollständigkeit.
  const text = pdfText(bytes);
  const bilanz = markerBilanz(text, ['MARKLANG01', 'MARKLANG20', 'MARKLANG40']);
  record('F2 erster, mittlerer und letzter Absatz sind da', bilanz.ok, bilanz.detail);
}

/** Öffnet den Einstellungs-Tab und liest die Vorschläge des Ausgabeordner-Felds. Unter Obsidian 1.13+ steht der
 *  Tab je nach Lage im Hauptfenster (`.modal.mod-settings`) oder in einem eigenen Fenster (`about:blank`);
 *  im zweiten Fall sieht das Hauptfenster ihn nicht. */
async function messeOrdnerFeld(cdp: Cdp, port: number, vault: string): Promise<{ feld: boolean; items: string[] }> {
  await cdp.evaluate(`
    app.setting.open();
    await new Promise((r) => setTimeout(r, 500));
    app.setting.openTabById(${JSON.stringify(PLUGIN_ID)});
    await new Promise((r) => setTimeout(r, 1200));
    return true;
  `);
  const alsModal = await cdp.evaluate<boolean>(`return Boolean(document.querySelector('.modal.mod-settings'));`);
  const fenster = alsModal ? cdp : await attachTo('settings', port, vault);
  try {
    if (!fenster) return { feld: false, items: [] };
    // Die Einstellungsseite besteht aus Bereichen (ab 20 Zeilen Unterseiten): das Feld liegt unter „Storage“.
    const offen = await pollUntil<boolean>(
      fenster,
      `const zeile = [...document.querySelectorAll('.setting-item')].find((z) => z.querySelector('.setting-item-name')?.textContent?.trim() === 'Storage');
       if (!zeile) return null;
       zeile.click();
       return true;`,
      8_000,
      250,
    );
    if (offen !== true) return { feld: false, items: [] };
    const findeFeld = `[...document.querySelectorAll('.setting-item')].find((z) => z.querySelector('.setting-item-name')?.textContent?.trim() === 'Custom folder' && z.querySelector('input[type="text"]'))?.querySelector('input[type="text"]')`;
    const feldDa = await pollUntil<boolean>(fenster, `return ${findeFeld} ? true : null;`, 8_000, 250);
    if (feldDa !== true) return { feld: false, items: [] };
    // Die Vorschlagsliste füllt sich asynchron (Ordnerliste des Vaults); ein fester Schlaf nach dem
    // input-Ereignis las auf 1.15.1 in manchen Läufen vor dem Füllen (0 statt 4 Vorschläge).
    // Darum: input erneut auslösen und die Liste abwarten, statt zu raten.
    const items = await pollUntil<string[]>(
      fenster,
      `
      const feld = ${findeFeld};
      if (!feld) return null;
      feld.focus();
      feld.value = '';
      feld.dispatchEvent(new Event('input'));
      await new Promise((r) => setTimeout(r, 150));
      const liste = [...document.querySelectorAll('.suggestion-container .suggestion-item')].map((e) => e.textContent);
      return liste.length > 0 ? liste : null;
    `,
      8_000,
      250,
    );
    return { feld: true, items: items ?? [] };
  } finally {
    if (fenster && fenster !== cdp) fenster.close();
    await schliesseEinstellungen(cdp).catch(() => undefined);
  }
}

async function pruefeAblage(cdp: Cdp, vaultDir: string, port: number, vault: string): Promise<void> {
  console.log('\nG · Ablage und Dateiname');

  // nextToNote aus einem Unterordner — die Pfad-Fügung, die seit 1.6.5 aus dem Kit kommt.
  await setSettings(cdp, { outputMode: 'nextToNote', filenameTemplate: '{notiz}' });
  const noticeU = await exportPdf(cdp, 'Unterordner/Smoke-Unterordner.md');
  const zielU = join(vaultDir, 'Unterordner', 'Smoke-Unterordner.pdf');
  const daU = await warteAufDatei(zielU);
  record(
    'G1 nextToNote legt neben der Notiz ab, nicht in der Wurzel',
    daU && !existsSync(join(vaultDir, 'Smoke-Unterordner.pdf')),
    daU ? 'Unterordner/Smoke-Unterordner.pdf' : `nicht im Unterordner · Notice: ${noticeU || '(keine)'}`,
  );

  // Letterhead überschreibt bewusst NICHT (anders als paperize): ein zweiter Export
  // desselben Briefs bekommt die nächste freie Nummer („Smoke 2.pdf“, Kit export-output). Ein Überschreiben wäre
  // Datenverlust ohne ein Wort.
  await exportPdf(cdp, 'Smoke.md');
  const zweit = join(vaultDir, 'Smoke 2.pdf');
  const daZweit = await warteAufDatei(zweit, 8000);
  record(
    'G2 zweiter Export überschreibt nicht, sondern zählt hoch',
    daZweit,
    daZweit ? 'Smoke 2.pdf' : 'keine „Smoke 2.pdf“ — wurde der erste Export überschrieben?',
  );

  // Der Dateiname folgt dem Schema. `{datum} {empfaenger}` ist der Auslieferungs-Default;
  // gemessen wird er hier ausdrücklich, weil das Schema seit 1.6.5 aus dem Kit kommt.
  await setSettings(cdp, { filenameTemplate: '{datum} {empfaenger}' });
  const noticeN = await exportPdf(cdp, 'Smoke.md');
  const erwartet = '2026-03-14 MARKEMPFA Beispiel GmbH.pdf';
  const daN = await warteAufDatei(join(vaultDir, erwartet), 8000);
  record(
    'G3 Dateiname folgt dem Schema {datum} {empfaenger}',
    daN,
    daN ? erwartet : `erwartet "${erwartet}" · Notice: ${noticeN || '(keine)'}`,
  );

  // customFolder: ein Ordner, den es noch nicht gibt — der Schreibpfad legt ihn an.
  await setSettings(cdp, { outputMode: 'customFolder', outputFolder: 'Export/Briefe', filenameTemplate: '{notiz}' });
  const noticeC = await exportPdf(cdp, 'Smoke.md');
  const zielC = join(vaultDir, 'Export', 'Briefe', 'Smoke.pdf');
  const daC = await warteAufDatei(zielC);
  record(
    'G4 customFolder legt den Zielordner an und schreibt hinein',
    daC,
    daC ? 'Export/Briefe/Smoke.pdf' : `nicht angelegt · Notice: ${noticeC || '(keine)'}`,
  );

  // Das Feld „Custom folder“ ist ein Ordner-Feld mit Vorschlägen (Kit-FolderSuggest), kein freies
  // Textfeld. G4 hat `Export/Briefe` eben angelegt: leeres Feld fokussieren, der Vorschlag muss ihn nennen.
  // Erst die Existenz des Feldes belegen, dann die Vorschläge messen.
  const vorschlag = await messeOrdnerFeld(cdp, port, vault);
  record(
    'G5 Ausgabeordner-Feld schlägt vorhandene Ordner vor',
    vorschlag.feld && vorschlag.items.includes('Export/Briefe'),
    vorschlag.feld ? `${vorschlag.items.length} Vorschläge: ${vorschlag.items.slice(0, 5).join(', ')}` : 'Feld „Custom folder“ unter „Storage“ nicht gefunden (8 s)',
  );
}

async function pruefeVorschau(cdp: Cdp): Promise<void> {
  console.log('\nH · Vorschau');

  await cdp.evaluate(`
    app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:open-preview`)});
    return true;
  `);

  // Erst die Existenz des Modals belegen, dann seine Eigenschaften messen — ein Vergleich
  // gegen ein nicht existierendes Element wird sonst grün, ausgerechnet im Defektfall.
  const modal = await pollUntil<boolean>(
    cdp,
    'return document.querySelector(".briefkopf-preview-modal") ? true : null;',
    10_000,
    250,
  );
  record('H1 Vorschau-Modal öffnet', modal === true, modal === true ? '.briefkopf-preview-modal im DOM' : 'kein Modal nach 10 s');
  if (modal !== true) return;

  // Die Paginierung arbeitet im iframe — eigene Realm, deshalb über contentDocument.
  const rahmen = await pollUntil<{ sheets: number; marks: number; letter: boolean }>(
    cdp,
    `
    const frame = document.querySelector(".briefkopf-preview-frame");
    if (!frame || !frame.contentDocument) return null;
    const doc = frame.contentDocument;
    const sheets = doc.querySelectorAll(".bk-sheet").length;
    if (!sheets) return null;
    return {
      sheets,
      marks: doc.querySelectorAll(".bk-mark").length,
      letter: Boolean(doc.querySelector(".bk-letter")),
    };
    `,
    10_000,
    250,
  );

  if (!rahmen) {
    record('H2 Vorschau paginiert in Blätter', false, 'kein .bk-sheet im iframe nach 10 s');
    unmeasured('H3 Falz- und Lochmarken sind gezeichnet', 'Gegenstand nicht erreicht: kein .bk-sheet im iframe');
  } else {
    record('H2 Vorschau paginiert in Blätter', rahmen.sheets >= 1, `${rahmen.sheets} .bk-sheet`);
    // Falz- und Lochmarken sind kuvert-kritisch; sie fehlen still, wenn eine Einstellung
    // kippt. Drei Marken bei Voreinstellung: zwei Falze, eine Lochmarke.
    record(
      'H3 Falz- und Lochmarken sind gezeichnet',
      rahmen.marks >= 3,
      `${rahmen.marks} .bk-mark (erwartet ≥ 3: zwei Falze, eine Lochmarke)`,
    );
  }

  // Schliessen-Knopf in beiden Formen (.modal-close-button bis 1.12, .modal-header-button ab 1.14), sonst Escape.
  await schliesseDialog(cdp);
}

/* ------------------------------------------------------------------- Lauf */

function setupVault(): void {
  const vaultDir = stagingVaultDir(REPO_NAME);
  const log = buildVault({
    repoRoot: REPO_ROOT,
    vaultDir,
    fixtureDir: FIXTURE_DIR,
    pluginId: PLUGIN_ID,
    generator: 'make-assets.mjs',
  });
  console.log(`Staging-Vault gebaut: ${vaultDir}`);
  for (const zeile of log) console.log(`  · ${zeile}`);
  console.log('\nDen Vault in Obsidian öffnen (registriert ihn zugleich):');
  console.log(`  open "obsidian://open?path=${encodeURIComponent(join(vaultDir, 'Smoke.md'))}"`);
}

/* ------------------------------------------------------------------ Teilen */

const TEILEN_ORDNER = '.letterhead-export';

/** Urteil der Brücke (`gruen`/`rot`/`nichts-gemessen`) in die Bilanz übertragen: „nichts gemessen“ ist kein Rot und kein Grün. */
function zeichne(name: (typeof PUNKTE)[number], u: TeilenTeilurteil): void {
  if (u.urteil === 'nichts-gemessen') unmeasured(name, u.detail);
  else record(name, u.urteil === 'gruen', u.detail);
}

/** Der Teilen-Weg (`outputMode: 'share'`): die Datei geht in den versteckten Export-Ordner und dann an die Standard-App. Auf dem
 *  Desktop wäre das ein fremdes Fenster; der Stub aus der Brücke fängt den Aufruf ab. Prüfung und Stub liegen in
 *  `tools/obsidian-cdp/teilen.ts` (Dach, Welle 24), hier bleiben Notiz, Befehl und erwarteter Dateiname. */
async function pruefeTeilen(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nI · Teilen-Modus (Fremddatei im Export-Ordner)');

  const notiz = 'Smoke.md';
  const erwartung = { exportName: 'Smoke.pdf', exportPfad: `${TEILEN_ORDNER}/Smoke.pdf` };
  const fall = async (mitFremd: boolean, antwort: 'loeschen' | 'behalten'): Promise<TeilenBeobachtung> => {
    // Ausgangszustand VOR dem Lauf, nicht erst im `finally` (CORE-TEST-21).
    const stand = stelleOrdnerHer(vaultDir, TEILEN_ORDNER, { mitFremddatei: mitFremd });
    await clearNotices(cdp);
    const offen = await openExisting(cdp, notiz, 'preview');
    if (!offen) throw new Error(`Notiz ließ sich nicht öffnen oder rendern: ${notiz}`);
    await closeExtraLeaves(cdp);
    const lauf = await loeseExportAus(cdp, { befehl: `${PLUGIN_ID}:export-letter-pdf`, antwort });
    await new Promise((r) => setTimeout(r, 400));
    return { vorher: stand.vorher, nachher: readdirSync(stand.ordner).sort(), lauf };
  };

  const stub = await stubAn(cdp);
  try {
    await setSettings(cdp, { outputMode: 'share', filenameTemplate: '{notiz}' });
    if (!stub.aktiv) {
      const grund = 'Stub für openWithDefaultApp/canShare nicht aktiv — Fälle nicht hergestellt';
      for (const n of PUNKTE.filter((p) => p.startsWith('I'))) unmeasured(n, grund);
      return;
    }
    const behalten = await fall(true, 'behalten');
    const loeschen = await fall(true, 'loeschen');
    const still = await fall(false, 'loeschen');
    zeichne('I1 Teilen: Fremddatei im Export-Ordner löst die Rückfrage aus, „Keep them“ lässt sie liegen', beurteileTeilen('behalten', behalten, erwartung));
    zeichne('I2 Teilen: „Delete them“ löscht die Fremddatei, eigene Reste verschwinden in beiden Fällen', beurteileTeilen('loeschen', loeschen, erwartung));
    zeichne('I3 Teilen: ohne Fremddatei keine Rückfrage, die Datei geht an die Standard-App (Stub)', beurteileTeilen('still', still, erwartung));
    zeichne('I4 Teilen: die Antwort auf die Rückfrage entscheidet (Gegenprobe zu I1 und I2)', gegenprobeAntwort(behalten, loeschen, {}));
  } finally {
    const ende = await stubAus(cdp);
    if (!ende.wiederhergestellt) warnungen.push('Teilen-Stub nicht wiederhergestellt (openWithDefaultApp/canShare)');
    if (!raeumeOrdnerAuf(vaultDir, TEILEN_ORDNER)) warnungen.push(`${TEILEN_ORDNER} ließ sich nicht entfernen`);
  }
}

/** Text einer PDF-Datei über Poppler (`pdftotext`), unabhängig vom Vektor-Leser dieses Treibers:
 *  ein Chromium-PDF hat komprimierte Streams, den Leser oben kann es nicht bedienen. */
function popplerText(pfad: string): string | null {
  const r = spawnSync('pdftotext', ['-layout', pfad, '-'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
}

const SMOKE_MARKER = ['MARKEMPFA', 'MARKEMPFB', 'MARKEMPFC', 'MARKBETREFF', 'MARKANREDE', 'MARKGRUSS', 'MARKSIG', 'MARKBODY', 'MARKSENDNAME'];

async function pruefeBrowserPdf(cdp: Cdp, vaultDir: string, behalten: boolean): Promise<void> {
  console.log('\nJ · Haupt-Befehl: Browser-PDF (Kit-Druckmodul)');
  raeumePdfs(vaultDir);
  await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}' });
  const ziel = join(vaultDir, 'Smoke.pdf');

  // J1 — der Weg ist am Producer erkennbar: Chromium schreibt „Skia/PDF“, die eigene Engine nicht.
  // Der Text kommt aus Poppler, nicht aus dem Vektor-Leser (komprimierte Streams).
  const notice = await exportPdf(cdp, 'Smoke.md', 'export-letter');
  const da = await warteAufDatei(ziel, 30_000);
  if (!da) {
    unmeasured('J1 Haupt-Befehl: Browser-PDF über das Kit-Druckmodul, Datei ohne Druckdialog', `Gegenstand nicht erreicht: keine Datei nach 30 s · Notice: ${notice || '(keine)'}`);
    unmeasured('J2 Rückfall: scheitert das Druckmodul, entsteht das Vektor-PDF und der Hinweis', 'J1 erreichte keine Datei, der Rückfall hat keinen Vergleichspunkt');
    return;
  }
  const bytes = readFileSync(ziel);
  const skia = /\/Producer\s*\(Skia\/PDF/.test(bytes.toString('latin1'));
  const text = popplerText(ziel);
  if (text === null) {
    unmeasured('J1 Haupt-Befehl: Browser-PDF über das Kit-Druckmodul, Datei ohne Druckdialog', 'pdftotext (Poppler) nicht verfügbar — der Text der Datei ist nicht gelesen');
  } else {
    const m = markerBilanz(text, SMOKE_MARKER);
    record(
      'J1 Haupt-Befehl: Browser-PDF über das Kit-Druckmodul, Datei ohne Druckdialog',
      skia && m.ok && !pdfHatVektorText(bytes),
      `${skia ? 'Producer Skia/PDF' : 'KEIN Skia/PDF-Producer — nicht der Chromium-Weg'} · ${m.detail} · ${bytes.length} Bytes · ${pdfSeiten(bytes)} Seite(n)`,
    );
  }

  // J2 — Gegenprobe zum Weg: das Druckmodul wird im Renderer durch einen Wurf ersetzt, der Export muss auf das
  // Vektor-PDF zurückfallen (Producer ohne Skia, Vektor-Leser findet die Marker) und den Hinweis zeigen.
  // --keep: das Browser-PDF zum Ansehen stehen lassen (Smoke-Browser.pdf), sonst weg.
  if (behalten) renameSync(ziel, join(vaultDir, 'Smoke-Browser.pdf'));
  else rmSync(ziel, { force: true });
  await cdp.evaluate(`
    const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}];
    window.__lhOrigPrint = p.desktopPrint;
    p.desktopPrint = async () => { throw new Error('smoke: Druckmodul abgeschaltet'); };
    return true;
  `);
  try {
    await exportPdf(cdp, 'Smoke.md', 'export-letter');
    const da2 = await warteAufDatei(ziel, 30_000);
    const hinweis = await notices(cdp);
    if (!da2) {
      record('J2 Rückfall: scheitert das Druckmodul, entsteht das Vektor-PDF und der Hinweis', false, `keine Datei nach dem Fehler des Druckmoduls · Notice: ${hinweis || '(keine)'}`);
    } else {
      const b2 = readFileSync(ziel);
      const skia2 = /\/Producer\s*\(Skia\/PDF/.test(b2.toString('latin1'));
      const m2 = markerBilanz(pdfText(b2), SMOKE_MARKER);
      const hinweisDa = /browser PDF failed/i.test(hinweis);
      record(
        'J2 Rückfall: scheitert das Druckmodul, entsteht das Vektor-PDF und der Hinweis',
        !skia2 && m2.ok && hinweisDa,
        `${skia2 ? 'Skia/PDF (Rückfall blieb aus)' : 'Vektor-PDF'} · ${m2.detail} · Hinweis ${hinweisDa ? 'ja' : 'NEIN'}: ${hinweis || '(keine Notice)'}`,
      );
    }
  } finally {
    await cdp.evaluate(`
      const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}];
      if (window.__lhOrigPrint) p.desktopPrint = window.__lhOrigPrint;
      delete window.__lhOrigPrint;
      return true;
    `);
  }
  if (!behalten) raeumePdfs(vaultDir);
}

/** Ränder einer Mehrseiten-PDF aus `pdftotext -bbox` (Poppler): je Seite die Papierhöhe und Ober- und Unterkante des Texts, in pt.
 *  Gemessen werden Seiten ab der zweiten (Folgeseiten: oben `--bk-print-margin-top-follow`) und, für den unteren Rand, alle Seiten
 *  außer der letzten (die letzte endet irgendwo). Seite 1 hat DIN-Positionen und taugt nicht für die Randmessung. */
function seitenRaender(pfad: string): { seiten: number; hoehe: number; obenFolge: number; untenVoll: number } | null {
  const r = spawnSync('pdftotext', ['-bbox', pfad, '-'], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const seiten = r.stdout.split('<page ').slice(1);
  if (seiten.length < 3) return { seiten: seiten.length, hoehe: 0, obenFolge: NaN, untenVoll: NaN };
  const hoehe = parseFloat(/height="([\d.]+)"/.exec(seiten[0])?.[1] ?? '0');
  const woerter = (blatt: string): { oben: number; unten: number }[] =>
    [...blatt.matchAll(/yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)"/g)].map((m) => ({ oben: parseFloat(m[1]), unten: parseFloat(m[2]) }));
  const folge = seiten.slice(1).flatMap(woerter);
  const voll = seiten.slice(0, -1).flatMap(woerter);
  return { seiten: seiten.length, hoehe, obenFolge: Math.min(...folge.map((w) => w.oben)), untenVoll: Math.max(...voll.map((w) => w.unten)) };
}

/** J3/J4 — die @page-Ränder des Browser-PDFs (Letterhead 1.10.2): Standard 10/25/20 mm, mit den Tokens `--bk-print-margin-*` auf 0mm
 *  bis an den Papierrand. Gemessen an der Datei (Poppler-Bounding-Boxen von Smoke-Lang), nicht am CSS. J4 ist die Gegenprobe zu J3:
 *  ohne sie wäre „Rand eingehalten“ von „Text kommt nie in die Nähe des Rands“ nicht zu trennen. */
async function pruefeSeitenraender(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nJ · @page-Ränder im Browser-PDF');
  const ID3 = 'J3 @page-Ränder im Browser-PDF: Standard 10/25/20 mm (Folgeseiten oben ab 25 mm, unten bis 20 mm)';
  const ID4 = 'J4 @page-Ränder im Browser-PDF: Tokens --bk-print-margin-* auf 0mm rücken Folgeseiten bis an den Papierrand (Gegenprobe zu J3)';
  const ziel = join(vaultDir, 'Smoke-Lang.pdf');
  const vorher = (await readSettings(cdp)).customCss as string;
  const lauf = async (css: string): Promise<ReturnType<typeof seitenRaender>> => {
    raeumePdfs(vaultDir);
    await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}', customCss: css });
    await exportPdf(cdp, 'Smoke-Lang.md', 'export-letter');
    if (!(await warteAufDatei(ziel, 30_000))) return null;
    return seitenRaender(ziel);
  };
  const mm = (pt: number): string => `${(pt / 72 * 25.4).toFixed(1)} mm`;
  try {
    const std = await lauf('');
    const null0 = await lauf(':root{--bk-print-margin-top:0mm;--bk-print-margin-top-follow:0mm;--bk-print-margin-bottom:0mm;}');
    if (!std || !null0 || std.seiten < 3 || null0.seiten < 3) {
      const grund = !std || !null0 ? 'keine Datei oder pdftotext nicht verfügbar' : `zu wenige Seiten (Standard ${std.seiten}, 0mm ${null0.seiten}; gebraucht: 3)`;
      unmeasured(ID3, grund);
      unmeasured(ID4, grund);
      return;
    }
    const PT25 = (25 / 25.4) * 72;
    const PT20 = (20 / 25.4) * 72;
    const TOL = 3;
    const obenOk = std.obenFolge >= PT25 - TOL;
    const untenOk = std.untenVoll <= std.hoehe - PT20 + TOL;
    record(ID3, obenOk && untenOk, `Folgeseiten oben ab ${mm(std.obenFolge)} (Soll ≥ 25 mm) · volle Seiten unten bis ${mm(std.hoehe - std.untenVoll)} vor der Kante (Soll ≥ 20 mm) · ${std.seiten} Seiten`);
    const obenGewinn = std.obenFolge - null0.obenFolge;
    const untenGewinn = null0.untenVoll - std.untenVoll;
    record(ID4, obenGewinn >= PT25 - 20 && untenGewinn >= 20, `Folgeseiten oben ab ${mm(null0.obenFolge)} statt ${mm(std.obenFolge)} · volle Seiten unten bis ${mm(null0.hoehe - null0.untenVoll)} vor der Kante statt ${mm(std.hoehe - std.untenVoll)} · ${null0.seiten} Seiten`);
  } finally {
    await setSettings(cdp, { customCss: vorher });
    raeumePdfs(vaultDir);
  }
}

/** J5 — Callout im Browser-PDF (und damit in Vorschau und Druckdialog, alle über buildCss): der Titel steht eingerückt NEBEN dem Symbol im Kasten. Gemessen an den Wortpositionen der Datei
 *  (Poppler): linker Textrand 25 mm = 70,9 pt; der Titel beginnt dahinter um Randstrich, Innenabstand und Symbol, der Inhalt um Randstrich und Innenabstand. Ohne die Regeln (Gegenprobe über
 *  Custom CSS) steht der Titel am Textrand und das Symbol in voller Größe auf eigener Zeile darüber. */
async function pruefeCalloutKasten(cdp: Cdp, vaultDir: string, behalten: boolean): Promise<void> {
  console.log('\nJ · Callout im Browser-PDF');
  const ID = 'J5 Callout im Browser-PDF: Titel neben begrenztem Symbol im Kasten (mit Gegenprobe ohne die Regeln)';
  const ziel = join(vaultDir, 'Smoke-Degradation.pdf');
  const vorher = (await readSettings(cdp)).customCss as string;
  const lauf = async (css: string, name: string): Promise<{ titel: number; inhalt: number } | null> => {
    raeumePdfs(vaultDir);
    await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}', customCss: css });
    await exportPdf(cdp, 'Smoke-Degradation.md', 'export-letter');
    if (!(await warteAufDatei(ziel, 30_000))) return null;
    if (behalten) bewahre(ziel, name);
    const r = spawnSync('pdftotext', ['-bbox', ziel, '-'], { encoding: 'utf8' });
    if (r.status !== 0) return null;
    const x = (wort: string): number => parseFloat(new RegExp(`xMin="([\\d.]+)"[^>]*>${wort}<`).exec(r.stdout)?.[1] ?? 'NaN');
    return { titel: x('Callout'), inhalt: x('Das') };
  };
  try {
    const std = await lauf('', 'Smoke-Callout.pdf');
    const ohne = await lauf('.bk-body .callout{ padding:0; border:0; } .bk-body .callout-title{ display:block; } .bk-body .callout-icon svg{ width:auto; height:auto; }', 'Smoke-Callout-ohne.pdf');
    if (!std || !ohne || Number.isNaN(std.titel) || Number.isNaN(std.inhalt) || Number.isNaN(ohne.titel)) {
      unmeasured(ID, `Gegenstand nicht erreicht: ${JSON.stringify({ std, ohne })}`);
      return;
    }
    const RAND = (25 / 25.4) * 72;
    const gut = (m: { titel: number; inhalt: number }): boolean => m.inhalt > RAND + 5 && m.titel > m.inhalt + 6 && m.titel < RAND + 60;
    record(ID, gut(std) && !gut(ohne), `Textrand ${RAND.toFixed(1)} pt · mit Regeln Titel ${std.titel} pt, Inhalt ${std.inhalt} pt · ohne Regeln Titel ${ohne.titel} pt, Inhalt ${ohne.inhalt} pt`);
  } finally {
    await setSettings(cdp, { customCss: vorher });
    raeumePdfs(vaultDir);
  }
}

/** Hat die Datei Vektor-Textläufe der eigenen Engine (`(...) Tj` in unkomprimierten Streams)? */
function pdfHatVektorText(bytes: Buffer): boolean {
  return pdfText(bytes).includes('MARKBODY');
}

/** K — „Namen neben dem Logo anzeigen“ (showNameWithLogo, Standard aus): mit PNG-Logo steht der Absendername
 *  (Marker MARKSENDNAME aus den Einstellungen) nur bei eingeschalteter Option im PDF. Beide Richtungen werden
 *  gemessen, auf beiden Wegen: ohne die Gegenrichtung wäre „fehlt“ von „nie gezeichnet“ nicht zu trennen.
 *  Die Rücksendezeile bekommt einen eigenen Text: automatisch setzt sie sich aus Absendername und Anschrift zusammen und
 *  trüge den Marker auch ohne die Option (erster Lauf: beide Punkte rot, „Name steht im PDF“ bei Option aus). */
async function pruefeNameNebenLogo(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nK · Name neben dem Logo');
  raeumePdfs(vaultDir);
  const ziel = join(vaultDir, 'Smoke.pdf');
  const lauf = async (befehl: string, mitName: boolean): Promise<string | null> => {
    await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}', showLogo: true, logoPath: 'assets/probe.png', showNameWithLogo: mitName, returnAddressLine: 'MARKRUECK Rücksendezeile' });
    rmSync(ziel, { force: true });
    await exportPdf(cdp, 'Smoke.md', befehl);
    if (!(await warteAufDatei(ziel, 30_000))) return null;
    const bytes = readFileSync(ziel);
    return befehl === 'export-letter' ? popplerText(ziel) : pdfText(bytes);
  };
  const urteil = (id: (typeof PUNKTE)[number], aus: string | null, an: string | null): void => {
    if (aus === null || an === null) { unmeasured(id, `Gegenstand nicht erreicht: ${aus === null ? 'ohne' : 'mit'} Option entstand keine lesbare Datei`); return; }
    const ohne = aus.includes('MARKSENDNAME');
    const mit = an.includes('MARKSENDNAME');
    record(id, !ohne && mit, `Option aus: Name ${ohne ? 'STEHT im PDF' : 'fehlt (Logo allein)'} · Option an: Name ${mit ? 'steht neben dem Logo' : 'FEHLT'}`);
  };
  try {
    const vAus = await lauf('export-letter-pdf', false);
    const vAn = await lauf('export-letter-pdf', true);
    urteil('K1 Name neben dem Logo: Vektor-PDF zeigt den Absendernamen nur mit eingeschalteter Option', vAus, vAn);
    const bAus = await lauf('export-letter', false);
    const bAn = await lauf('export-letter', true);
    urteil('K2 Name neben dem Logo: Browser-PDF zeigt den Absendernamen nur mit eingeschalteter Option', bAus, bAn);
  } finally {
    await setSettings(cdp, { showLogo: false, logoPath: '', showNameWithLogo: false, returnAddressLine: '' });
    raeumePdfs(vaultDir);
  }
}

/** `--keep` für Gruppe L: kopiert die Datei in `$SMOKE_KEEP_DIR` (Vorgabe: Ordner des Treibers im Temp-Verzeichnis), weil die
 *  Folgegruppen jedes PDF im Vault räumen. */
function bewahre(quelle: string, name: string): void {
  const dir = process.env.SMOKE_KEEP_DIR ?? join(tmpdir(), 'letterhead-smoke-keep');
  mkdirSync(dir, { recursive: true });
  copyFileSync(quelle, join(dir, name));
  console.log(`  behalten: ${join(dir, name)}`);
}

/** L — Mermaid in Callout und Zitat. Beide Wege zeichnen das Diagramm (Vektor-Weg seit obsidian-kit 0.164.0 als Bild in der hellen
 *  Vorgabe): L1 verlangt zwei Diagrammbilder, die Rahmentexte und keinen Quelltext «graph LR», L2 im Browser-PDF die Knotenbeschriftung.
 *  L2 fährt dieselbe Notiz über den Haupt-Befehl: das Chromium-PDF braucht das PNG als data:-URL (Kit `inlineImages`, das
 *  `<webview>` kennt kein app://); gelesen mit Poppler (`pdftotext`, `pdfimages`). */
async function pruefeMermaid(cdp: Cdp, vaultDir: string, behalten: boolean): Promise<void> {
  console.log('\nL · Mermaid in Callout und Zitat, Bild im Browser-PDF');
  raeumePdfs(vaultDir);
  await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}' });
  const ziel = join(vaultDir, 'Smoke-Mermaid.pdf');
  const rahmen = ['MARKMERMANFANG', 'MARKMERMCALLOUT', 'MARKMERMZITAT', 'MARKMERMENDE'];
  const knoten = ['MARKMERMKNOTENA', 'MARKMERMKNOTENB', 'MARKMERMKNOTENC', 'MARKMERMKNOTEND'];

  const notice = await exportPdf(cdp, 'Smoke-Mermaid.md', 'export-letter-pdf');
  if (!(await warteAufDatei(ziel))) {
    unmeasured('L1 Mermaid-Fence in Callout und Zitat: das Diagramm ist im Vektor-PDF gezeichnet', `Gegenstand nicht erreicht: keine Datei · Notice: ${notice || '(keine)'}`);
  } else {
    const text = pdfText(readFileSync(ziel));
    const r = markerBilanz(text, rahmen);
    const kopf = text.split('graph LR').length - 1;
    const liste = spawnSync('pdfimages', ['-list', ziel], { encoding: 'utf8' });
    // Die Diagramme sind Bilder; das PNG der Fixture (64×64) zählt nicht mit.
    const bilder = liste.stdout.split('\n').slice(2).map((z) => z.trim().split(/\s+/)).filter((c) => c[2] === 'image' && !(c[3] === '64' && c[4] === '64')).length;
    record(
      'L1 Mermaid-Fence in Callout und Zitat: das Diagramm ist im Vektor-PDF gezeichnet',
      r.ok && kopf === 0 && liste.status === 0 && bilder === 2,
      `${r.detail} · «graph LR» ${kopf}× (erwartet 0) · Diagrammbilder ${bilder} (erwartet 2)`,
    );
  }

  if (behalten && existsSync(ziel)) bewahre(ziel, 'Smoke-Mermaid-Vektor.pdf');
  rmSync(ziel, { force: true });
  await exportPdf(cdp, 'Smoke-Mermaid.md', 'export-letter');
  if (!(await warteAufDatei(ziel, 30_000))) {
    unmeasured('L2 Browser-PDF: Mermaid gezeichnet (Knotenbeschriftung, kein Quelltext), Rahmentexte und das eingebettete PNG stehen im PDF', 'Gegenstand nicht erreicht: keine Datei nach 30 s');
    return;
  }
  const text = popplerText(ziel);
  const img = spawnSync('pdfimages', ['-list', ziel], { encoding: 'utf8' });
  if (text === null || img.status !== 0) {
    unmeasured('L2 Browser-PDF: Mermaid gezeichnet (Knotenbeschriftung, kein Quelltext), Rahmentexte und das eingebettete PNG stehen im PDF', 'pdftotext oder pdfimages (Poppler) nicht verfügbar');
  } else {
    // Gezählt wird das PNG der Fixture (64×64, `make-assets.mjs`), nicht «irgendein Rasterbild»: ein Bild, das das `<webview>` nicht
    // laden kann, druckt Chromium als Symbol «kaputtes Bild» (14×16), und das zählte als Bild (Mutationsprobe: Einbetten abgeschaltet,
    // «≥ 1 Rasterbild» blieb grün).
    const zeilen = img.stdout.split('\n').slice(2).map((z) => z.trim().split(/\s+/)).filter((c) => c[2] === 'image');
    const probe = zeilen.filter((c) => c[3] === '64' && c[4] === '64').length;
    const r = markerBilanz(text, rahmen);
    const beschriftet = knoten.filter((k) => text.includes(k));
    const quelltext = text.split('graph LR').length - 1;
    record(
      'L2 Browser-PDF: Mermaid gezeichnet (Knotenbeschriftung, kein Quelltext), Rahmentexte und das eingebettete PNG stehen im PDF',
      r.ok && probe === 1 && beschriftet.length === knoten.length && quelltext === 0,
      `${r.detail} · PNG 64×64 ${probe}× im PDF (erwartet 1; Rasterbilder insgesamt ${zeilen.length}) · Knotenbeschriftung ${beschriftet.length}/${knoten.length} · «graph LR» ${quelltext}× (erwartet 0: gezeichnet)`,
    );
  }
  if (behalten) bewahre(ziel, 'Smoke-Mermaid-Browser.pdf');
  raeumePdfs(vaultDir);
}

/** M — Dekoration ist keine Grafik (1.6.3): das Icon eines Callouts darf `[Grafik]` nicht vermehren, sonst wäre die Unterscheidung
 *  dekorativ/inhaltlich kaputt und die Sammel-Notice zählte zu viel. `Smoke-Degradation.md` trägt zwei Formeln, ein rohes SVG und ein Callout:
 *  erwartet sind genau ein `[Grafik]`, zwei `[Formel: …]` und eine Notice «3 Element(e)». Beide Richtungen stehen im Punkt: das Callout
 *  muss mit seinem Text da sein (sonst wäre «kein Icon-Platzhalter» ein verlorenes Callout). */
async function pruefeDekoration(cdp: Cdp, vaultDir: string): Promise<void> {
  console.log('\nM · Dekoration ist keine Grafik');
  raeumePdfs(vaultDir);
  await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}' });
  const ziel = join(vaultDir, 'Smoke-Degradation.pdf');
  const notice = await exportPdf(cdp, 'Smoke-Degradation.md', 'export-letter-pdf');
  if (!(await warteAufDatei(ziel))) {
    unmeasured('M1 Callout-Icon ist Dekoration: genau drei vereinfachte Elemente (zwei Formeln, ein SVG), ein [Grafik]', `Gegenstand nicht erreicht: keine Datei · Notice: ${notice || '(keine)'}`);
    return;
  }
  const text = pdfText(readFileSync(ziel));
  const grafik = text.split('[Grafik]').length - 1;
  const formeln = text.split('[Formel:').length - 1;
  const zahl = /(\d+)\s*(Element|element)/.exec(notice);
  const rahmen = markerBilanz(text, ['MARKDEGCALLOUT', 'MARKDEGCALLOUTTEXT', 'MARKDEGENDE']);
  record(
    'M1 Callout-Icon ist Dekoration: genau drei vereinfachte Elemente (zwei Formeln, ein SVG), ein [Grafik]',
    grafik === 1 && formeln === 2 && zahl !== null && Number(zahl[1]) === 3 && rahmen.ok,
    `[Grafik] ${grafik}× (erwartet 1) · [Formel: …] ${formeln}× (erwartet 2) · Notice ${zahl ? `${zahl[1]} Element(e)` : `ohne Zahl: ${notice || '(keine)'}`} (erwartet 3) · ${rahmen.detail}`,
  );
  raeumePdfs(vaultDir);
}

/** N · Waisenschutz. `Smoke-Waisen.md` trägt so viele Füllzeilen, dass die Überschrift ohne Schutz als letzte Zeile der
 *  ersten Seite stünde und das Bild auf der zweiten (das Fixture ist im Unit-Test `waisenschutz.test.ts` an die Engine
 *  gebunden, samt Gegenprobe ohne Schutz). Hier gemessen wird die ganze Kette über Obsidians DOM: Überschrift und Bild
 *  stehen auf derselben Seite, und zwar auf der zweiten, die letzte Füllzeile auf der ersten. Steht die Überschrift
 *  samt Bild auf Seite 1, hat der Aufbau den Fall nicht hergestellt (Brief kürzer als erwartet): dann „nichts gemessen“. */
async function pruefeWaisenschutz(cdp: Cdp, vaultDir: string): Promise<void> {
  const name = 'N1 Waisenschutz: Überschrift steht mit dem Bild auf einer Seite, nicht allein am Seitenende';
  console.log('\nN · Waisenschutz');
  raeumePdfs(vaultDir);
  await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}' });
  const ziel = join(vaultDir, 'Smoke-Waisen.pdf');
  const notice = await exportPdf(cdp, 'Smoke-Waisen.md', 'export-letter-pdf');
  if (!(await warteAufDatei(ziel))) {
    unmeasured(name, `Gegenstand nicht erreicht: keine Datei · Notice: ${notice || '(keine)'}`);
    return;
  }
  const seiten = pdfSeitenInhalt(readFileSync(ziel));
  const seiteVon = (marker: string): number => seiten.findIndex((t) => t.includes(marker));
  const kopf = seiteVon('MARKWAISEKOPF');
  const letzteFuell = seiteVon('MARKWAISE18');
  const bild = seiten.findIndex((t) => t.includes('[Bild]'));
  const ende = seiteVon('MARKWAISEENDE');
  const lage = `${seiten.length} Seite(n) · letzte Füllzeile S${letzteFuell + 1} · Überschrift S${kopf + 1} · Bild S${bild + 1} · Schluss S${ende + 1}`;
  if (seiten.length < 2 || kopf < 0 || letzteFuell < 0 || bild < 0 || ende < 0) {
    unmeasured(name, `Gegenstand nicht erreicht (Seiten oder Marker nicht lesbar) · ${lage}`);
  } else if (kopf === 0 && bild === 0) {
    unmeasured(name, `Fall nicht hergestellt: Überschrift und Bild passen noch auf Seite 1, der Schutz wurde nicht gebraucht · ${lage}`);
  } else {
    record(name, kopf === bild && kopf === letzteFuell + 1, lage);
  }
  raeumePdfs(vaultDir);
}

/** O — Inhalt, der breiter ist als der Satzspiegel, im Browser-PDF: Chromium verkleinert die ganze Seite, sobald etwas über das Blatt hinausragt, und schneidet den Rest ab.
 *  Schriftgröße ist die Höhe des Markers gegen den gewöhnlichen Brief (`Smoke.md`), Vollständigkeit der Text ohne Leerraum: ein Umbruch im Wort trennt ihn, verliert ihn aber nicht. */
async function pruefeBreites(cdp: Cdp, vaultDir: string, behalten: boolean): Promise<void> {
  console.log('\nO · Breite Inhalte (Browser-PDF)');
  const RECHNUNG = 'O1 Rechnung mit sieben Spalten: Wörter, Datum und Preis bleiben ganz, die Tabelle steht vollständig und in voller Größe auf dem Blatt';
  const BREIT = 'O2 Tabelle breiter als das Blatt: kein Text fehlt, der Brief behält seine Größe';
  const HINWEIS = 'O3 Tabelle mit 40 Spalten: der Hinweis erscheint, bei O1 und O2 nicht';
  raeumePdfs(vaultDir);
  await setSettings(cdp, { outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}' });
  interface Wort { t: string; x0: number; x1: number; hoehe: number }
  // Woran es lag, steht im Bericht: keine Datei, Poppler gescheitert oder statt des Browser-PDFs das Vektor-PDF.
  const gruende: string[] = [];
  const druck = async (notiz: string): Promise<{ worte: Wort[]; blatt: number; warnt: boolean } | null> => {
    const ziel = join(vaultDir, `${notiz}.pdf`);
    const notice = await exportPdf(cdp, `${notiz}.md`, 'export-letter');
    if (!(await warteAufDatei(ziel, 30_000))) { gruende.push(`${notiz}: keine Datei nach 30 s, Meldung „${notice}“`); return null; }
    const r = spawnSync('pdftotext', ['-bbox', ziel, '-'], { encoding: 'utf8' });
    if (r.status !== 0) { gruende.push(`${notiz}: pdftotext Exit ${r.status ?? '—'} ${r.error?.message ?? r.stderr.trim()}`); return null; }
    if (!readFileSync(ziel).toString('latin1').includes('Skia/PDF')) { gruende.push(`${notiz}: kein Browser-PDF, Meldung „${notice}“`); return null; }
    const worte = [...r.stdout.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)</g)].map((m) => ({ t: m[5] ?? '', x0: Number(m[1]), x1: Number(m[3]), hoehe: Number(m[4]) - Number(m[2]) }));
    return { worte, blatt: Number(/<page width="([\d.]+)"/.exec(r.stdout)?.[1] ?? 0), warnt: /wider than the page|breiter als die Seite/.test(notice) };
  };
  const normal = (await druck('Smoke'))?.worte.find((w) => w.t.startsWith('MARKBODY'))?.hoehe ?? 0;
  const rechnung = await druck('Smoke-Rechnung'), breit = await druck('Smoke-Breit'), vierzig = await druck('Smoke-Breit-40');
  if (normal === 0 || rechnung === null || breit === null || vierzig === null) {
    for (const name of [RECHNUNG, BREIT, HINWEIS] as const) unmeasured(name, `Gegenstand nicht erreicht: ${gruende.join(' · ') || 'MARKBODY steht nicht im Browser-PDF von Smoke'}`);
    raeumePdfs(vaultDir);
    return;
  }
  const groesse = (d: { worte: Wort[] }): number => Math.round((1000 * (d.worte.find((w) => w.t === 'MARKBREIT')?.hoehe ?? 0)) / normal) / 10;
  const amBlatt = (d: { worte: Wort[]; blatt: number }): boolean => d.worte.every((w) => w.x0 >= 0 && w.x1 <= d.blatt);
  const ganz = ['Artikelnummer', 'Bezeichnung', 'Liefertermin', 'Einzelpreis', 'Rabattsatz', 'Steuersatz', 'Gesamtpreis', 'A-1001', 'A-1002', '14.01.2027', '15.01.2027', '489,00', '464,55', 'Bürostuhl'];
  const zerlegt = ganz.filter((g) => !rechnung.worte.some((w) => w.t === g));
  record(RECHNUNG, zerlegt.length === 0 && groesse(rechnung) > 99 && amBlatt(rechnung), `${zerlegt.length === 0 ? `${ganz.length} von ${ganz.length} Wörtern am Stück` : `nicht am Stück: ${zerlegt.join(', ')}`} · Schrift ${groesse(rechnung)} % · Text bis ${Math.max(...rechnung.worte.map((w) => w.x1)).toFixed(0)} von ${rechnung.blatt.toFixed(0)} pt`);
  // Zerlegte Wörter stehen je Zelle untereinander; gelesen wird je Spalte von oben nach unten (`-raw` folgt der Zeichenreihenfolge).
  const roh = (spawnSync('pdftotext', ['-raw', join(vaultDir, 'Smoke-Breit.pdf'), '-'], { encoding: 'utf8' }).stdout ?? '').replace(/\s+/g, '');
  const soll = Array.from({ length: 8 }, (_, i) => [`Spalte_${i + 1}_unteilbar`, `Wert_${i + 1}_ohne_Leerzeichen`]).flat();
  const fehlt = soll.filter((x) => !roh.includes(x));
  record(BREIT, fehlt.length === 0 && groesse(breit) > 99 && amBlatt(breit), `${fehlt.length === 0 ? `${soll.length} von ${soll.length} Zellen vollständig` : `fehlt: ${fehlt.join(', ')}`} · Schrift ${groesse(breit)} %`);
  record(HINWEIS, vierzig.warnt && !rechnung.warnt && !breit.warnt, `40 Spalten: ${vierzig.warnt ? 'Hinweis' : 'KEIN Hinweis'} bei ${groesse(vierzig)} % Schrift · Rechnung: ${rechnung.warnt ? 'HINWEIS' : 'keiner'} · breite Tabelle: ${breit.warnt ? 'HINWEIS' : 'keiner'}`);
  if (!behalten) raeumePdfs(vaultDir);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has('setup')) {
    setupVault();
    return;
  }

  // Kein Standardport: 9222 gehört der regulären Instanz, an der andere Sessions hängen.
  const portArg = args.value('port');
  if (!portArg || !Number.isInteger(Number(portArg))) {
    throw new Error('--port <Port> ist Pflicht (Zweitinstanz, z. B. --port 9389) — kein Standardport.');
  }
  const port = Number(portArg);
  const vaultFilter = args.value('vault') ?? REPO_NAME;
  const behalten = args.has('keep');

  const cdp = await attachTo('workspace', port, vaultFilter);
  if (!cdp) throw new Error(`Kein Obsidian-Fenster für Vault "${vaultFilter}" auf Port ${port}.`);

  let vorher: Record<string, unknown> | null = null;
  let vaultDir = '';
  // Die Test-Einstellungen (data.json des Vaults) und die erzeugten PDFs gehen als EIN Schritt beim Abbruch-Modul der
  // Bruecke zurueck (`beimAbbruch`, angemeldet VOR der ersten Aenderung). Ctrl-C/SIGTERM: das Modul sperrt den
  // Hauptzweig, faehrt den Schritt, druckt die Bilanz, Exit 130 — der fruehere lokale Handler lief neben dem `finally`
  // her (Rennen). `vorher` ist zum Zeitpunkt des Signals der jeweils aktuelle Wert (per closure, kein Snapshot).
  const zustandZurueck = async (): Promise<void> => {
    if (vorher) await setSettings(cdp, vorher);
    if (vaultDir && !behalten) raeumePdfs(vaultDir);
  };
  const zustand = beimAbbruch(zustandZurueck, 'Einstellungen und erzeugte PDFs zurücksetzen');

  try {
    await cdp.mitschnitt((zeile) => { if (/error|exception/i.test(zeile)) warnungen.push(`Renderer: ${zeile}`); });
    await requireVisible(cdp);

    const v = await vaultInfo(cdp);
    vaultDir = v.basePath;
    console.log(`Vault: ${v.name} (${v.basePath})`);

    // Läuft dieser Lauf gegen den eigenen Stand? `manifest.version` ist dagegen blind:
    // Store-Build und Repo-Build tragen dieselbe Nummer. Der Pfad kommt aus der LAUFENDEN
    // Instanz, nicht aus stagingVaultDir() — sonst prüfte der Guard eine andere Datei als
    // die benutzte.
    requireEigenerBuild(
      join(v.basePath, v.configDir, 'plugins', PLUGIN_ID, 'main.js'),
      join(REPO_ROOT, 'main.js'),
      (m) => warnungen.push(m),
    );

    // A1 zuerst, DANN der Settings-Vorwert. Andersherum bricht der Lauf bei fehlendem
    // Plugin in readSettings ab — mit `TypeError ... reading 'settings'`, einer Meldung,
    // die auf einen Defekt im Treiber zeigt statt auf den tatsächlichen Zustand. Gemessen
    // im ersten Lauf gegen einen frischen Staging-Vault (2026-09-02, 17:08).
    await pruefeGrundlage(cdp, v);

    vorher = await readSettings(cdp);
    // B0 — ein per Ctrl-C abgebrochener Vorlauf haette `vorher` NIE zurueckgeschrieben; der
    // hier gelesene Wert waere dann bereits der letzte Test-Patch (pruefeAblage schreibt zum
    // Schluss outputMode:'customFolder', outputFolder:'Export/Briefe') statt des echten
    // Ausgangszustands. Ohne diese Reparatur wuerde JEDER kuenftige Lauf den kaputten Wert als
    // "Original" uebernehmen und dauerhaft auf sich selbst zurueckschreiben — eine Korruption,
    // die sich selbst verewigt, statt beim naechsten Lauf aufzufallen.
    const kaputtesVorher = vorher.outputMode === 'customFolder' && vorher.outputFolder === 'Export/Briefe';
    record(
      'B0 Kein liegen gebliebener Test-Ausgabepfad aus einem abgebrochenen Vorlauf',
      !kaputtesVorher,
      kaputtesVorher
        ? 'outputMode/outputFolder trugen den G4-Testwert — auf Plugin-Default (nextToNote/"") zurueckgesetzt'
        : 'Ausgangszustand unauffaellig',
    );
    if (kaputtesVorher) {
      vorher = { ...vorher, outputMode: 'nextToNote', outputFolder: '', filenameTemplate: '{notiz}' };
    }
    raeumePdfs(vaultDir);
    const grundBytes = await pruefeGrundfall(cdp, vaultDir);
    pruefeBriefinhalt(grundBytes);
    await pruefeFrontmatter(cdp, vaultDir);
    await pruefeDegradation(cdp, vaultDir);
    await pruefeMehrseitig(cdp, vaultDir);
    await pruefeAblage(cdp, vaultDir, port, vaultFilter);
    await pruefeVorschau(cdp);
    await pruefeBrowserPdf(cdp, vaultDir, behalten);
    await pruefeSeitenraender(cdp, vaultDir);
    await pruefeCalloutKasten(cdp, vaultDir, behalten);
    await pruefeNameNebenLogo(cdp, vaultDir);
    await pruefeMermaid(cdp, vaultDir, behalten);
    await pruefeDekoration(cdp, vaultDir);
    await pruefeWaisenschutz(cdp, vaultDir);
    await pruefeBreites(cdp, vaultDir, behalten);
    await pruefeTeilen(cdp, vaultDir);

    skipped(
      'Druckdialog (letterhead:print-letter)',
      'ruft doPrint() und öffnet den OS-Druckdialog — ein modaler Systemdialog blockiert jede weitere CDP-Kommunikation. Bleibt Handarbeit',
    );
    skipped(
      'iOS-Share-Kaskade (navigator.canShare → share → openWithDefaultApp)',
      'der Desktop-Teil der Kaskade (canShare falsch → openWithDefaultApp) läuft in I1–I4 gegen einen Stub; `navigator.share()` und das System-Share-Sheet gibt es nur auf dem Gerät — Geräte-Gegenprobe',
    );
    skipped(
      'SVG-Logo im Briefkopf',
      'auf iOS taintet WebKit das Canvas beim drawImage eines SVG (bekannter, vorbestehender Bug); auf dem Desktop rastert Chromium korrekt, der Punkt würde die Grenze also verdecken statt sie zu messen',
    );
  } finally {
    // Nach Ctrl-C räumt das Abbruch-Modul auf, druckt die Bilanz und beendet den Prozess; dieser Zweig darf dann weder ein
    // zweites Mal aufräumen noch die Bilanz ein zweites Mal drucken.
    if (istAbgebrochen()) return;
    // Normalweg: Vorwert zurück. Die Settings des Prüflings sind das Einzige, was
    // dieser Lauf am Wirt verändert — die PDFs sind seine eigene Ausgabe.
    if (vorher) {
      try {
        await setSettings(cdp, vorher);
        const nachher = await readSettings(cdp);
        const gleich = JSON.stringify(nachher) === JSON.stringify(vorher);
        console.log(`\nEinstellungen zurückgeschrieben: ${gleich ? 'byte-gleich' : 'ABWEICHUNG — von Hand prüfen'}`);
      } catch (e) {
        console.error(`Einstellungen NICHT zurückgeschrieben: ${(e as Error).message}`);
      }
    }
    if (vaultDir && !behalten) {
      const n = raeumePdfs(vaultDir);
      console.log(`Erzeugte PDFs entfernt: ${n}`);
    }
    // Abmelden, sonst liefe ein SPAETES Signal (nach normalem Abschluss, cdp schon zu) gegen eine tote Verbindung.
    zustand();
    cdp.close();
  }

  bilanz.abschluss();
  for (const w of warnungen) console.log(`WARNUNG: ${w}`);
  console.log(
    'Nicht mechanisch geprüft: wie der Brief AUSSIEHT — DIN-Maße am Fensterkuvert, Grauwert,\n' +
    'Umbruchästhetik, Logo-Platzierung. Dafür bleibt der Blick aufs Papier.',
  );
}

runDriver(main);
