/**
 * Aufnahmen für die Store-Bilder und den README-Clip: dunkle Oberfläche, weißes Briefblatt (Vorschau und PDF).
 * Die README-Bilder bleiben bei `shots.ts`. Vertrag: `docs/images/README.md` § Store listing.
 * Gemeinsame Schritte (dunkel, Maße, Herkunft, Bild samt JSON, Sequenz): `tools/obsidian-cdp/` im Dach.
 *
 * ```bash
 * npm run build && npm run shots -- --setup
 * # Zweitinstanz mit eigenem Profil und Port starten, Lock holen (Kopf von `shots.ts`), Arbeitsbaum committet
 * npm run listing -- --port <port> [--only brief,ergebnis]
 * ```
 *
 * Jedes PDF wird mit `pdftotext` und `pdffonts` (Poppler) geprüft, bevor ein Bild davon entsteht. Ein Motiv, dessen Zustand
 * nicht zustande kommt, schreibt nichts, und der Lauf endet rot. Neben den Bildern steht `stellen.json` mit den Rechtecken der
 * Hauptstellen in Bildpixeln; daraus legt clipwerk die Ausschnitte.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv, cwd, env, exit } from 'node:process';

import { type Cdp, attachTo, bereiteInstanzVor, closeExtraLeaves, openExisting, pollUntil, requireVisible } from '../../../tools/obsidian-cdp/cdp.js';
import { mobilAus, mobilEin } from '../../../tools/obsidian-cdp/chat-layout.js';
import { bereichSetzen, dunkelBereit, herkunftAus, nimmMotiv, schriftAn, type Herkunft, type Motiv } from '../../../tools/obsidian-cdp/listing.js';
import type { Schritt } from '../../../tools/obsidian-cdp/sequenz.js';
import { aufnehmen, ergebnisSchreiben } from '../../../tools/obsidian-cdp/sequenz-aufnahme.js';
import { capture, type Rect } from '../../../tools/obsidian-cdp/shot.js';
import { requireEigenerBuild, stagingVaultDir } from '../../../tools/obsidian-cdp/vault.js';
import { ABSENDER, absenderImPdf, CLIP_MINDEST_PX, BETREFF, clipPx, EMPFAENGER, findeZeile, leseSchriften, PDF, pdfBefunde, STUFEN, TITEL, type Stil, type Stueck, type Stufe, type Weg, type Zeile } from './listing-pruefung.js';

const PLUGIN_ID = 'letterhead';
const REPO_NAME = 'obsidian-letterhead';
const OUT_DIR = 'out/listing';
const DATEN = 'docs/images/fixture/listing';
const NOTIZ = `${TITEL}.md`;
const SEQUENZ = 'brief';
/** Blatt bei 200 % für die Notiz; den Ausschnitt wählt clipwerk. */
const BLATT = [420, 340] as const;
/** Blatt bei 100 % für das PDF: hoch genug, dass Absender, Anschrift und Betreff zugleich zu sehen sind. */
const BLATT_PDF = [600, 640] as const;
/** Blatt bei 100 % für die Vorschau: so breit steht das Briefblatt unverkleinert im Fenster der Vorschau. */
const BLATT_VORSCHAU = [900, 640] as const;
/** iPhone Pro Max. */
const TELEFON: Rect = { x: 0, y: 0, width: 440, height: 956 };
const P = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]`;
const MODAL = '.briefkopf-preview-modal';
const KNOPF = `${MODAL} .briefkopf-preview-actions .mod-cta`;
const BEFEHL: Record<Weg, string> = { browser: `${PLUGIN_ID}:export-letter`, vektor: `${PLUGIN_ID}:export-letter-pdf` };

/** Alles, was die Bilder zeigen, steht hier; der Rest bleibt wie ausgeliefert. */
const EINSTELLUNGEN = {
  layout: 'din5008', stil: 'sachlich', infozeile: 'vollstaendig', dinForm: 'B', returnAddressLine: '', showFoldMarks: true, showHoleMark: true,
  showLogo: false, logoPath: '', fontFamily: '', fontSizePt: '', locale: 'en-GB', briefSprache: 'en', defaultGruss: '', printOffsetTopMm: 0,
  customCss: '', letterTheme: '', filenameTemplate: '{date} {recipient}', outputMode: 'nextToNote', outputFolder: '',
  sender: { name: ABSENDER, zusatz: '', strasse: '1 Example Lane', plzOrt: '00000 Sampletown', telefon: '+1 202 555 0143', email: 'hello@example.org', web: 'example.org' },
};

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

let vaultDir = '';
/** Rechtecke je Motiv in Bildpixeln `[x, y, Breite, Höhe]`, für die Ausschnitte in clipwerk. */
const stellen: Record<string, Record<string, number[]>> = {};

/* ------------------------------------------------------------------- Vault */

/** Alles außer `.obsidian` beiseitelegen, nur die Beispielnotiz hineinschreiben. */
async function vaultRichten(cdp: Cdp): Promise<() => Promise<void>> {
  const beiseite = `${vaultDir}.listing-beiseite`;
  const eintraege = (ordner: string): string[] => readdirSync(ordner).filter((e) => e !== '.obsidian' && e !== '.DS_Store');
  const zurueck = async (): Promise<void> => {
    if (!existsSync(beiseite)) return;
    // Gelöscht wird nur, was der Lauf geschrieben hat, oder was aus dem Beiseitegelegten zurückkommt.
    for (const e of [NOTIZ, PDF]) rmSync(join(vaultDir, e), { force: true });
    for (const e of eintraege(beiseite)) {
      rmSync(join(vaultDir, e), { recursive: true, force: true });
      renameSync(join(beiseite, e), join(vaultDir, e));
    }
    rmSync(join(beiseite, '.DS_Store'), { force: true });
    rmdirSync(beiseite);
  };
  await zurueck(); // Rest eines abgebrochenen Laufs
  mkdirSync(beiseite);
  for (const e of eintraege(vaultDir)) renameSync(join(vaultDir, e), join(beiseite, e));
  const text = readFileSync(join(cwd(), DATEN, NOTIZ), 'utf-8');
  const steht = await pollUntil<boolean>(cdp, `
    if (app.vault.getRoot().children.some((f) => f.path !== ${JSON.stringify(NOTIZ)})) return null;
    let f = app.vault.getAbstractFileByPath(${JSON.stringify(NOTIZ)});
    if (!f) f = await app.vault.create(${JSON.stringify(NOTIZ)}, ${JSON.stringify(text)});
    // Der Brief liest seine Felder aus dem Metadaten-Cache, nicht aus der Datei.
    return app.metadataCache.getFileCache(f)?.frontmatter?.recipient?.length === ${EMPFAENGER.length} && (await app.vault.read(f)) === ${JSON.stringify(text)};
  `, 15_000, 500);
  if (!steht) { await zurueck(); throw new Error(`${NOTIZ} steht nicht im Vault`); }
  return zurueck;
}

/* ---------------------------------------------------------- Gemeinsame Griffe */

async function einstellen(cdp: Cdp, stil: Stil = 'sachlich', pt: Stufe['pt'] = ''): Promise<void> {
  await cdp.evaluate(`const p = ${P}; Object.assign(p.settings, ${JSON.stringify({ ...EINSTELLUNGEN, stil, fontSizePt: pt })}); await p.saveSettings(); return true;`);
}

/** Palette und Vorschau schließen, mit echter Escape-Taste. */
async function alleszu(cdp: Cdp): Promise<void> {
  const k = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
  for (let i = 0; i < 3 && (await cdp.evaluate<boolean>('return !!document.querySelector(".prompt, .modal");')); i++) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
    await sleep(500);
  }
}

async function notizOeffnen(cdp: Cdp, modus: 'preview' | 'source' = 'preview'): Promise<void> {
  await alleszu(cdp);
  // Quelltext ohne Live-Vorschau: dort stehen die Felder als YAML-Zeilen.
  await cdp.evaluate(`app.vault.setConfig("livePreview", ${modus !== 'source'}); app.vault.setConfig("propertiesInDocument", "visible"); return true;`);
  if (!(await openExisting(cdp, NOTIZ, modus))) throw new Error(`${NOTIZ} ließ sich nicht öffnen`);
  await closeExtraLeaves(cdp);
}

/** Rechtecke in CSS-Pixeln des Fensters ablegen, umgerechnet auf den Ausschnitt `box` und `dichte` Bildpixel je CSS-Pixel. */
function merke(motiv: string, box: Rect, dichte: number, rechtecke: Record<string, Rect | null>): void {
  const eintrag = (stellen[motiv] ??= {});
  for (const [name, r] of Object.entries(rechtecke)) {
    if (r) eintrag[name] = [r.x - box.x, r.y - box.y, r.width, r.height].map((n) => Math.round(n * dichte));
  }
}

const rechteck = (cdp: Cdp, selektor: string): Promise<Rect | null> => cdp.evaluate<Rect | null>(`
  const e = document.querySelector(${JSON.stringify(selektor)});
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
`);

const fenster = (cdp: Cdp): Promise<Rect> => cdp.evaluate<Rect>('const r = document.querySelector(".app-container").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };');

/* ------------------------------------------------------------------ Vorschau */

/** Seitenseitig: Rahmen, Dokument und Maßstab der Vorschau, sobald die Blätter stehen. */
const RAHMEN_JS = `
  const rahmen = document.querySelector(${JSON.stringify(`${MODAL} iframe`)});
  const doc = rahmen?.contentDocument;
  const blatt = doc?.querySelector(".bk-sheet");
`;

async function vorschauWarten(cdp: Cdp): Promise<void> {
  const da = await pollUntil<boolean>(cdp, `${RAHMEN_JS} return blatt && blatt.getBoundingClientRect().width > 50 && blatt.textContent.includes(${JSON.stringify(EMPFAENGER[0])});`, 20_000, 200);
  if (!da) throw new Error('die Vorschau zeigt den Brief nicht');
  await sleep(800);
}

async function vorschauOeffnen(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:open-preview"); return true;`);
  await vorschauWarten(cdp);
}

/** Rechteck eines Elements im Briefblatt in Fenster-Pixeln; `sichtbar`: ganz im Rahmen. */
const imBrief = (cdp: Cdp, selektor: string): Promise<(Rect & { sichtbar: boolean }) | null> => cdp.evaluate(`
  ${RAHMEN_JS}
  const e = blatt?.querySelector(${JSON.stringify(selektor)});
  if (!e) return null;
  const r = e.getBoundingClientRect(), f = rahmen.getBoundingClientRect();
  return { x: f.x + rahmen.clientLeft + r.x, y: f.y + rahmen.clientTop + r.y, width: r.width, height: r.height,
    sichtbar: r.top >= -1 && r.left >= -1 && r.bottom <= rahmen.clientHeight + 1 && r.right <= rahmen.clientWidth + 1 };
`);

/** Schrift im Briefblatt, wie sie auf dem Schirm steht: die Vorschau verkleinert das Blatt per `transform`. */
async function briefSchrift(cdp: Cdp, selektor: string): Promise<number> {
  const px = await cdp.evaluate<number | null>(`
    ${RAHMEN_JS}
    const e = blatt?.querySelector(${JSON.stringify(selektor)});
    return e ? parseFloat(doc.defaultView.getComputedStyle(e).fontSize) * blatt.getBoundingClientRect().width / blatt.offsetWidth : null;
  `);
  if (px === null || !(px > 0)) throw new Error(`keine Schrift im Brief für ${selektor}`);
  return px;
}

/** Name im Briefkopf: je Stil eine andere Schrift. Sonst hätte die Einstellung nicht gegriffen. */
async function stilPruefen(cdp: Cdp, stil: Stil): Promise<void> {
  const s = await cdp.evaluate<{ familie: string; versal: string } | null>(`
    ${RAHMEN_JS}
    const e = blatt?.querySelector(".bk-head-name");
    if (!e) return null;
    const c = doc.defaultView.getComputedStyle(e);
    return { familie: c.fontFamily, versal: c.textTransform };
  `);
  const passt = s && { sachlich: /^"?Helvetica/.test(s.familie) && s.versal === 'none', klassisch: /Iowan|Palatino/.test(s.familie), technisch: /Mono|Menlo/.test(s.familie) && s.versal === 'uppercase' }[stil];
  if (!passt) throw new Error(`Stil ${stil} steht nicht im Briefkopf: ${JSON.stringify(s)}`);
}

/** Mit dem Mausrad im Rahmen scrollen, bis die Anschrift oben steht, und nachsehen, dass sie ganz sichtbar ist. */
async function zurAnschrift(cdp: Cdp): Promise<void> {
  const rahmen = await rechteck(cdp, `${MODAL} iframe`);
  const oben = await imBrief(cdp, '.bk-return');
  if (!rahmen || !oben) throw new Error('keine Anschrift in der Vorschau');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rahmen.x + rahmen.width / 2, y: rahmen.y + rahmen.height / 2, deltaX: 0, deltaY: oben.y - rahmen.y - 8 });
  await sleep(700);
  for (const teil of ['.bk-return', '.bk-recipient']) {
    if (!(await imBrief(cdp, teil))?.sichtbar) throw new Error(`${teil} steht nach dem Scrollen nicht ganz im Rahmen der Vorschau`);
  }
}

/* ----------------------------------------------------------------------- PDF */

function pdfPruefen(weg: Weg, stil: Stil): string {
  const pfad = join(vaultDir, PDF);
  const lies = (werkzeug: string, args: string[]): string => execFileSync(werkzeug, args, { encoding: 'utf-8' });
  const text = lies('pdftotext', ['-layout', pfad, '-']);
  const befunde = pdfBefunde(weg, stil, text, leseSchriften(lies('pdffonts', [pfad])));
  if (befunde.length) throw new Error(`PDF (${weg}, ${stil}): ${befunde.join('; ')}`);
  return text;
}

async function pdfWeg(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`
    for (const l of app.workspace.getLeavesOfType("pdf")) l.detach();
    const f = app.vault.getAbstractFileByPath(${JSON.stringify(PDF)});
    if (f) await app.vault.delete(f);
    return true;
  `);
}

/** Exportieren, prüfen, im Viewer öffnen und auf die gezeichnete weiße Seite warten; liefert den Text des PDF. */
async function pdfZeigen(cdp: Cdp, weg: Weg, stil: Stil = 'sachlich'): Promise<string> {
  await einstellen(cdp, stil);
  await pdfWeg(cdp);
  await notizOeffnen(cdp);
  await cdp.evaluate(`app.commands.executeCommandById(${JSON.stringify(BEFEHL[weg])}); return true;`);
  const fertig = await pollUntil<boolean>(cdp, `return Boolean(app.vault.getAbstractFileByPath(${JSON.stringify(PDF)}));`, 30_000, 250);
  if (!fertig) throw new Error(`kein "${PDF}" nach dem Export`);
  await sleep(800);
  const text = pdfPruefen(weg, stil);
  const gezeichnet = await cdp.evaluate<boolean>(`
    const leaf = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
    await leaf.openFile(app.vault.getAbstractFileByPath(${JSON.stringify(PDF)}));
    app.workspace.setActiveLeaf(leaf, { focus: true });
    return true;
  `) && await pollUntil<boolean>(cdp, `
    const wurzel = app.workspace.getMostRecentLeaf(app.workspace.rootSplit)?.view?.containerEl;
    const flaeche = [...(wurzel?.querySelectorAll("canvas") ?? [])].find((c) => c.width > 50 && c.getBoundingClientRect().width > 50);
    const ecke = flaeche?.getContext("2d")?.getImageData(4, 4, 1, 1).data;
    if (!ecke || ecke[3] === 0 || ecke[0] < 240 || ecke[1] < 240 || ecke[2] < 240) return null;
    return (wurzel.querySelector(".textLayer")?.textContent ?? "").includes("Sample");
  `, 20_000, 400);
  if (!gezeichnet) throw new Error('keine gezeichnete weiße PDF-Seite');
  await sleep(600);
  return text;
}

/** Seitenseitig: die Stücke der Textebene und die sichtbare Fläche des Blatts. */
const TEXTEBENE_JS = `
  const view = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view;
  const kasten = (r) => ({ x: r.left, y: r.top, width: r.width, height: r.height });
  let knoten = [...view.containerEl.querySelectorAll(".textLayer .textLayerNode")];
  if (knoten.length === 0) knoten = [...view.containerEl.querySelectorAll(".textLayer span")].filter((s) => !s.querySelector("span"));
  const stuecke = knoten.map((s) => ({ ...kasten(s.getBoundingClientRect()), text: s.textContent }));
  const sicht = kasten(view.contentEl.getBoundingClientRect());
`;

/** Die PDF-Zeile, in der `anker` steht; wirft, wenn sie nicht ganz zu sehen ist. */
async function pdfZeile(cdp: Cdp, anker: string): Promise<Zeile> {
  const { stuecke, sicht } = await cdp.evaluate<{ stuecke: Stueck[]; sicht: Rect }>(`${TEXTEBENE_JS} return { stuecke, sicht };`);
  const zeile = findeZeile(stuecke, anker, sicht);
  if (!zeile) throw new Error(`Zeile "${anker}" der PDF-Seite ist nicht sichtbar (${stuecke.length} Stücke in der Textebene)`);
  return zeile;
}

/** Nur zur Fehlersuche: HTML der Textebene und die gemessenen Rechtecke neben das Diagnosebild legen. */
async function textebeneAblegen(cdp: Cdp, ordner: string, name: string): Promise<void> {
  const lage = await cdp.evaluate<{ html: string } | null>(`
    ${TEXTEBENE_JS}
    const ebenen = [...view.containerEl.querySelectorAll(".textLayer")];
    if (ebenen.length === 0) return null;
    const seiten = [...view.containerEl.querySelectorAll("canvas")].map((c) => kasten(c.getBoundingClientRect()));
    return { html: ebenen.map((e) => e.outerHTML).join("\\n"), sicht, seiten, zoom: window.require("electron").webFrame.getZoomFactor(), stuecke };
  `);
  if (!lage) return;
  const { html, ...masse } = lage;
  writeFileSync(join(ordner, `${name}-textebene.html`), html);
  writeFileSync(join(ordner, `${name}-rechtecke.json`), `${JSON.stringify(masse, null, 2)}\n`);
}

async function pdfStellen(cdp: Cdp, name: string, box: Rect, dichte: number, text: string): Promise<void> {
  merke(name, box, dichte, {
    absender: await pdfZeile(cdp, absenderImPdf(text) ?? ABSENDER),
    empfaenger_oben: await pdfZeile(cdp, EMPFAENGER[0]),
    empfaenger_unten: await pdfZeile(cdp, EMPFAENGER[3]),
    betreff: await pdfZeile(cdp, BETREFF),
  });
}

/* --------------------------------------------------------------- Standbilder */

interface Vorlage {
  name: string;
  mobil: boolean;
  zoom: number;
  blatt: readonly [number, number];
  hauptstelle: string;
  schrift?: (cdp: Cdp) => Promise<number>;
  /** Stellt den Zustand her, legt die Stellen ab und sagt, ob der Ausschnitt das ganze Fenster ist. */
  stelle(cdp: Cdp, box: Rect, dichte: number): Promise<'blatt' | 'fenster'>;
}

/** Schrift der PDF-Textebene an der Zeile `text`. */
const imPdf = (text: string) => async (cdp: Cdp): Promise<number> => (await pdfZeile(cdp, text)).schrift;
/** Name im PDF, wie ihn der letzte geprüfte Export geschrieben hat. */
let nameImPdf: string = ABSENDER;

async function ergebnis(cdp: Cdp, name: string, weg: Weg, box: Rect, dichte: number): Promise<void> {
  const text = await pdfZeigen(cdp, weg);
  await pdfStellen(cdp, name, box, dichte, text);
}

async function quelltext(cdp: Cdp, name: string, box: Rect, dichte: number): Promise<void> {
  await einstellen(cdp);
  await notizOeffnen(cdp, 'source');
  const zeilen = await cdp.evaluate<Rect | null>(`
    const view = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view;
    const alle = [...view.containerEl.querySelectorAll(".cm-content .cm-line")];
    const von = alle.find((l) => l.textContent.startsWith("recipient:")), bis = alle.find((l) => l.textContent.includes(${JSON.stringify(EMPFAENGER[3])}));
    if (!von || !bis) return null;
    const a = von.getBoundingClientRect(), b = bis.getBoundingClientRect(), v = view.contentEl.getBoundingClientRect();
    if (a.top < v.top || b.bottom > v.bottom) return null;
    return { x: a.x, y: a.y, width: a.width, height: b.bottom - a.top };
  `);
  if (!zeilen) throw new Error('die Zeilen von recipient sind im Quelltext nicht sichtbar');
  merke(name, box, dichte, { empfaenger: zeilen });
}

async function vorschau(cdp: Cdp, name: string, stil: Stil, box: Rect, dichte: number): Promise<void> {
  await einstellen(cdp, stil);
  await notizOeffnen(cdp);
  await vorschauOeffnen(cdp);
  await stilPruefen(cdp, stil);
  merke(name, box, dichte, {
    modal: await rechteck(cdp, `${MODAL}`),
    knopf: await rechteck(cdp, KNOPF),
    absender: await imBrief(cdp, '.bk-head-name'),
    kopf: await imBrief(cdp, '.bk-head'),
    anschrift: await imBrief(cdp, '.bk-recipient'),
    text: await imBrief(cdp, '.bk-body'),
  });
}

async function stilPdf(cdp: Cdp, name: string, stil: Stil, box: Rect, dichte: number): Promise<void> {
  const text = await pdfZeigen(cdp, 'vektor', stil);
  nameImPdf = absenderImPdf(text) ?? ABSENDER;
  await pdfStellen(cdp, name, box, dichte, text);
}

const STILE: readonly (readonly [string, Stil])[] = [['a', 'sachlich'], ['b', 'klassisch'], ['c', 'technisch']];

const desktop = (name: string, rest: Omit<Vorlage, 'name' | 'mobil'>): Vorlage => ({ name, mobil: false, ...rest });
const mobil = (name: string, rest: Omit<Vorlage, 'name' | 'mobil' | 'zoom' | 'blatt'>): Vorlage => ({ name, mobil: true, zoom: 1, blatt: BLATT, ...rest });

const VORLAGEN: Vorlage[] = [
  desktop('ergebnis', { zoom: 1, blatt: BLATT_PDF, hauptstelle: '.textLayer', schrift: imPdf(EMPFAENGER[0]), stelle: async (cdp, box, d) => { await ergebnis(cdp, 'ergebnis', 'browser', box, d); return 'blatt'; } }),
  desktop('vorher', { zoom: 2, blatt: BLATT, hauptstelle: '.cm-line', stelle: async (cdp, box, d) => { await quelltext(cdp, 'vorher', box, d); return 'blatt'; } }),
  desktop('vorschau', { zoom: 1, blatt: BLATT_VORSCHAU, hauptstelle: KNOPF, stelle: async (cdp, box, d) => { await vorschau(cdp, 'vorschau', 'sachlich', box, d); return 'fenster'; } }),
  ...STILE.map(([kurz, stil]) => desktop(`stil-${kurz}`, {
    zoom: 1, blatt: BLATT_VORSCHAU, hauptstelle: MODAL, schrift: (cdp) => briefSchrift(cdp, '.bk-head-name'),
    stelle: async (cdp, box, d) => { await vorschau(cdp, `stil-${kurz}`, stil, box, d); return 'fenster'; },
  })),
  mobil('ergebnis-mobil', { hauptstelle: '.textLayer', schrift: imPdf(EMPFAENGER[0]), stelle: async (cdp, box, d) => { await ergebnis(cdp, 'ergebnis-mobil', 'vektor', box, d); return 'blatt'; } }),
  mobil('vorher-mobil', { hauptstelle: '.cm-line', stelle: async (cdp, box, d) => { await quelltext(cdp, 'vorher-mobil', box, d); return 'blatt'; } }),
  mobil('vorschau-mobil', { hauptstelle: KNOPF, stelle: async (cdp, box, d) => { await vorschau(cdp, 'vorschau-mobil', 'sachlich', box, d); return 'blatt'; } }),
  ...STILE.map(([kurz, stil]) => mobil(`stil-${kurz}-mobil`, {
    hauptstelle: '.textLayer', schrift: (cdp) => imPdf(nameImPdf)(cdp),
    stelle: async (cdp, box, d) => { await stilPdf(cdp, `stil-${kurz}-mobil`, stil, box, d); return 'blatt'; },
  })),
];

const motiv = (v: Vorlage): Motiv<Cdp> => ({
  name: v.name, mobil: v.mobil, hauptstelle: v.hauptstelle, ...(v.schrift ? { schrift: v.schrift } : {}),
  async run(cdp) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, buttons: 0 });
    await alleszu(cdp);
    const blatt = v.mobil ? null : await bereichSetzen(cdp, ...v.blatt);
    const dichte = v.mobil ? 4 : 2 * v.zoom;
    delete stellen[v.name];
    // Der Ausschnitt steht vor dem Zustand fest, damit die Stellen dagegen gerechnet werden können.
    const ganz = v.blatt === BLATT_VORSCHAU && !v.mobil;
    const box = v.mobil ? TELEFON : ganz ? await fenster(cdp) : (blatt as Rect);
    await v.stelle(cdp, box, dichte);
    await sleep(400);
    return box;
  },
});

/* ------------------------------------------------------------------- Sequenz */

/** Das ganze Fenster auf `breite` × `hoehe`; Vorschau und Befehlspalette richten sich nach ihm. */
async function clipFenster(cdp: Cdp, breite: number, hoehe: number): Promise<Rect> {
  const rand = await cdp.evaluate<{ dx: number; dy: number }>(`
    const b = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.contentEl.getBoundingClientRect();
    return { dx: window.innerWidth - b.width, dy: window.innerHeight - b.height };
  `);
  await bereichSetzen(cdp, breite - rand.dx, hoehe - rand.dy);
  const m = await fenster(cdp);
  if (Math.abs(m.width - breite) > 3 || Math.abs(m.height - hoehe) > 3) throw new Error(`Fenster misst ${Math.round(m.width)} × ${Math.round(m.height)} statt ${breite} × ${hoehe}`);
  return m;
}

const EIGENSCHAFT = '.markdown-reading-view .metadata-property[data-property-key="recipient"]';

/** Kleinste Schrift der beiden Hauptstellen: die Eigenschaft in der Notiz und die Anschrift in der Vorschau. */
async function clipSchrift(cdp: Cdp): Promise<{ eigenschaft: number; anschrift: number }> {
  const eigenschaft = await schriftAn(cdp, `${EIGENSCHAFT} .multi-select-pill-content`);
  await vorschauOeffnen(cdp);
  const anschrift = await briefSchrift(cdp, '.bk-recipient');
  return { eigenschaft, anschrift };
}

/** Erste Stufe, in der die Schrift im Clip reicht und die Anschrift nach dem Scrollen ganz im Rahmen steht; reicht keine, ist der Lauf rot. */
async function stufeWaehlen(cdp: Cdp): Promise<Stufe> {
  const gemessen: string[] = [];
  for (const stufe of STUFEN) {
    await einstellen(cdp, 'sachlich', stufe.pt);
    await notizOeffnen(cdp);
    await clipFenster(cdp, stufe.breite, stufe.hoehe);
    try {
      const s = await clipSchrift(cdp);
      const px = clipPx(Math.min(s.eigenschaft, s.anschrift), stufe.breite, stufe.hoehe);
      gemessen.push(`${stufe.breite}×${stufe.hoehe} ${stufe.pt || 10} pt: ${px.toFixed(1)} px`);
      console.log(`      · ${gemessen.at(-1)}`);
      if (px < CLIP_MINDEST_PX) continue;
      await zurAnschrift(cdp);
      return stufe;
    } catch (e) {
      gemessen.push(`${stufe.breite}×${stufe.hoehe}: ${(e as Error).message}`);
      console.log(`      · ${gemessen.at(-1)}`);
    } finally {
      await alleszu(cdp);
    }
  }
  throw new Error(`Keine Stufe passt in den Clip: ${gemessen.join(', ')}`);
}

async function sequenz(cdp: Cdp, herkunft: Herkunft): Promise<string> {
  await cdp.evaluate('window.require("electron").webFrame.setZoomFactor(1); await new Promise((r) => setTimeout(r, 500)); return true;');
  const stufe = await stufeWaehlen(cdp);
  await einstellen(cdp, 'sachlich', stufe.pt);
  await pdfWeg(cdp);
  await notizOeffnen(cdp);
  const box = await clipFenster(cdp, stufe.breite, stufe.hoehe);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, buttons: 0 });
  await sleep(800);

  const klicks: { key: string; x: number; y: number }[] = [];
  delete stellen[SEQUENZ];
  merke(SEQUENZ, box, 2, { eigenschaft: await rechteck(cdp, EIGENSCHAFT) });
  if (!stellen[SEQUENZ]?.['eigenschaft']) throw new Error('die Eigenschaft recipient steht nicht in der Notiz');
  const herk: Record<string, unknown> = {
    ...herkunft, license: 'AGPL-3.0-or-later', theme: 'Standard dunkel (Obsidian)', inhalt: `Fixture ${NOTIZ}`, klicks, stellen: stellen[SEQUENZ],
    print_size_pt: stufe.pt || 'Stil (10)',
  };
  let schriftPx = Infinity;
  const schritte: Schritt[] = [
    { key: 'Mod+P', kind: 'key', target: 'palette', halt: 0.6, aktion: async () => {
      schriftPx = await schriftAn(cdp, `${EIGENSCHAFT} .multi-select-pill-content`);
      const taste = { key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80, modifiers: process.platform === 'darwin' ? 4 : 2 };
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...taste });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...taste });
      if (!(await pollUntil<boolean>(cdp, 'return Boolean(document.querySelector(".prompt input"));', 5_000, 100))) throw new Error('die Befehlspalette ging mit der Taste nicht auf');
      await sleep(300);
    } },
    { key: 'preview', kind: 'text', target: 'palette', halt: 0.6, aktion: async () => {
      await cdp.send('Input.insertText', { text: 'letter preview' });
      await sleep(600);
      const erste = await cdp.evaluate<string>('return document.querySelector(".prompt .suggestion-item")?.textContent ?? "";');
      if (!erste.includes('Open letter preview')) throw new Error(`erster Eintrag der Palette ist "${erste}"`);
      merke(SEQUENZ, box, 2, { palette: await rechteck(cdp, '.prompt'), eintrag: await rechteck(cdp, '.prompt .suggestion-item') });
    } },
    { key: 'Open', kind: 'key', target: 'palette', halt: 0.8, aktion: async () => {
      const r = await rechteck(cdp, '.prompt .suggestion-item');
      if (!r) throw new Error('der Eintrag in der Palette fehlt');
      const p = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      klicks.push({ key: 'Open', x: Number(((p.x - box.x) / box.width).toFixed(4)), y: Number(((p.y - box.y) / box.height).toFixed(4)) });
      const m = { ...p, button: 'left', clickCount: 1 };
      await cdp.send('Input.dispatchMouseEvent', { ...m, type: 'mouseMoved', button: 'none' });
      const geklickt = Date.now();
      await cdp.send('Input.dispatchMouseEvent', { ...m, type: 'mousePressed' });
      await cdp.send('Input.dispatchMouseEvent', { ...m, type: 'mouseReleased' });
      if (!(await pollUntil<boolean>(cdp, `${RAHMEN_JS} return blatt?.textContent.includes(${JSON.stringify(EMPFAENGER[0])});`, 20_000, 50))) throw new Error('die Vorschau kam nicht');
      herk.wartezeit_ms = Date.now() - geklickt;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, buttons: 0 });
      await sleep(900);
      merke(SEQUENZ, box, 2, { modal: await rechteck(cdp, MODAL), anschrift_vorher: await imBrief(cdp, '.bk-address') });
    } },
    { key: 'Scroll', kind: 'key', target: 'preview', halt: 0.8, aktion: async () => {
      await zurAnschrift(cdp);
      schriftPx = Math.min(schriftPx, await briefSchrift(cdp, '.bk-recipient'));
      merke(SEQUENZ, box, 2, { anschrift: await imBrief(cdp, '.bk-address'), empfaenger: await imBrief(cdp, '.bk-recipient') });
    } },
  ];

  const dpr = await cdp.evaluate<number>('return window.devicePixelRatio;');
  const ergebnisSeq = await aufnehmen(cdp, SEQUENZ, schritte, { outDir: join(OUT_DIR, SEQUENZ), modus: 'schritt', clip: box, scale: 2 / dpr, anschlag: 0.1, vorhalt: 0.8, herkunft: herk });
  if (!ergebnisSeq.pixel_je_css) throw new Error('die Sequenz trägt kein pixel_je_css');
  const imClip = clipPx(schriftPx, stufe.breite, stufe.hoehe);
  if (!(imClip >= CLIP_MINDEST_PX)) throw new Error(`Schrift der Sequenz steht im Clip bei ${imClip.toFixed(1)} px, nichts geschrieben`);
  herk.schrift_im_clip_px = Number(imClip.toFixed(1));
  return ergebnisSchreiben(join(OUT_DIR, SEQUENZ), { ...ergebnisSeq, schrift_px: Number(schriftPx.toFixed(2)), dichte: ergebnisSeq.pixel_je_css } as typeof ergebnisSeq);
}

/* ---------------------------------------------------------------------- Lauf */

/** Am emulierten Telefon reicht der Export das PDF an das System weiter und öffnete es in einem Programm des Rechners. Beides für den Lauf stilllegen. */
async function teilenStilllegen(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`
    if (!window.__listingOeffnen) window.__listingOeffnen = app.openWithDefaultApp;
    app.openWithDefaultApp = async () => {};
    Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true });
    return true;
  `);
}

async function main(): Promise<void> {
  const namen = [SEQUENZ, ...VORLAGEN.map((v) => v.name)];
  if (argv.includes('--list')) { console.log(namen.join('\n')); return; }
  const port = Number(flag('--port'));
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('--port <1024-65535> ist Pflicht (Port der eigenen Zweitinstanz), es gibt keinen Standardport.');
  const nur = flag('--only')?.split(',');
  const unbekannt = (nur ?? []).filter((n) => !namen.includes(n));
  if (unbekannt.length > 0) throw new Error(`Unbekanntes Motiv ${unbekannt.join(', ')}; bekannt: ${namen.join(', ')}`);
  const dran = namen.filter((n) => !nur || nur.includes(n));
  for (const werkzeug of ['pdftotext', 'pdffonts']) execFileSync(werkzeug, ['-v'], { stdio: 'ignore' });
  // Was dieser Lauf neu aufnimmt, ist vorher weg: ein rotes Motiv hinterlässt kein Bild eines früheren Laufs.
  for (const name of dran) for (const rest of [name, `${name}.png`, `${name}.json`]) rmSync(join(OUT_DIR, rest), { recursive: true, force: true });
  const stellenDatei = join(OUT_DIR, 'stellen.json');
  if (existsSync(stellenDatei)) Object.assign(stellen, JSON.parse(readFileSync(stellenDatei, 'utf-8')));
  for (const name of dran) delete stellen[name];

  const haenge = async (): Promise<Cdp> => {
    const c = await attachTo('workspace', port, REPO_NAME);
    if (!c) throw new Error(`Kein Obsidian-Fenster mit dem Vault "${REPO_NAME}" auf Port ${port}.`);
    await requireVisible(c);
    console.log(`Instanz: ${(await bereiteInstanzVor(c, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: 'en' })).hinweis}`);
    return c;
  };
  let cdp = await haenge();
  const sprache = await cdp.evaluate<string>('return document.documentElement.lang;');
  if (sprache !== 'en') throw new Error(`Die Oberfläche steht auf "${sprache}", die Bilder müssen englisch sein.`);
  const lage = await cdp.evaluate<{ pfad: string; konfig: string }>('return { pfad: app.vault.adapter.basePath, konfig: app.vault.configDir };');
  vaultDir = stagingVaultDir(REPO_NAME);
  if (realpathSync(lage.pfad) !== realpathSync(vaultDir)) throw new Error(`Die Instanz zeigt ${lage.pfad}, erwartet ${vaultDir}; nichts angefasst.`);
  requireEigenerBuild(join(vaultDir, lage.konfig, 'plugins', PLUGIN_ID, 'main.js'), join(cwd(), 'main.js'));

  const herkunft = await herkunftAus(cdp, cwd(), PLUGIN_ID);
  const vorher = await cdp.evaluate<Record<string, unknown>>(`return JSON.parse(JSON.stringify(${P}.settings));`);
  const zurueck = await vaultRichten(cdp);
  let fehler = 0;
  let istMobil = false;
  try {
    const bereit = async (zoom: number): Promise<void> => {
      await cdp.evaluate('for (const [k, v] of [["showRibbon", false], ["readableLineLength", false], ["showInlineTitle", false]]) app.vault.setConfig(k, v); return true;');
      await closeExtraLeaves(cdp).catch(() => undefined);
      await dunkelBereit(cdp, { zoom });
    };
    await bereit(1);
    for (const name of dran) {
      try {
        await alleszu(cdp);
        if (name === SEQUENZ) {
          await bereit(1);
          console.log(`  ✓ ${await sequenz(cdp, herkunft)}`);
          continue;
        }
        const v = VORLAGEN.find((x) => x.name === name) as Vorlage;
        if (v.mobil && !istMobil) {
          await cdp.evaluate('window.require("electron").webFrame.setZoomFactor(1); return true;');
          istMobil = true;
          cdp = await mobilEin(cdp, haenge, { dichte: 4, breite: TELEFON.width, hoehe: TELEFON.height });
          await teilenStilllegen(cdp);
        }
        await bereit(v.zoom);
        console.log(`  ✓ ${await nimmMotiv(cdp, motiv(v), { outDir: OUT_DIR, dichte: v.mobil ? 4 : 2, herkunft })}`);
      } catch (e) {
        fehler++;
        delete stellen[name];
        console.log(`  ✗ ${name}: ${(e as Error).message}`);
        const ordner = env['LISTING_DIAGNOSE'];
        if (ordner) await capture(cdp).then((b) => writeFileSync(join(ordner, `${name}.png`), b)).catch(() => undefined);
        mkdirSync(ordner ?? OUT_DIR, { recursive: true });
        await textebeneAblegen(cdp, ordner ?? OUT_DIR, name).catch(() => undefined);
      }
    }
  } finally {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(stellenDatei, `${JSON.stringify(stellen, null, 2)}\n`);
    await alleszu(cdp).catch(() => undefined);
    await pdfWeg(cdp).catch(() => undefined);
    await cdp.evaluate(`const p = ${P}; Object.assign(p.settings, ${JSON.stringify(vorher)}); await p.saveSettings(); return true;`)
      .catch((e: Error) => { fehler++; console.log(`  ✗ Einstellungen stehen nicht wieder: ${e.message}`); });
    await zurueck().catch((e: Error) => { fehler++; console.log(`  ✗ Vault steht nicht wieder: ${e.message}`); });
    await cdp.evaluate('if (window.__listingOeffnen) { app.openWithDefaultApp = window.__listingOeffnen; delete navigator.canShare; } return true;').catch(() => undefined);
    if (istMobil) await mobilAus(cdp);
    cdp.close();
  }
  if (fehler > 0) throw new Error(`${fehler} Motiv(e) offen`);
  console.log('\nJetzt die Bilder ANSEHEN.');
}

main().then(() => exit(0), (e: Error) => { console.error(e.message); exit(1); });
