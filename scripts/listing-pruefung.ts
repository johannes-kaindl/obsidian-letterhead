/**
 * Die Prüfungen von `listing.ts`, ohne Obsidian: was das exportierte PDF tragen muss und wie groß die Schrift im README-Clip steht.
 */

/** Name der Beispielnotiz und Zeilen aus `docs/images/fixture/listing/Offer.md`. */
export const TITEL = 'Offer';
export const EMPFAENGER = ['Alex Sample', 'Example Industries', '12 Sample Street', '00000 Sampletown'] as const;
export const BETREFF = 'Quote 2026-42';
export const ABSENDER = 'Example Co';
/** Vorlage `{date} {recipient}` mit dem Datum der Notiz. */
export const PDF = `2026-10-10 ${EMPFAENGER[0]}.pdf`;

/** `browser`: Desktop-Druck (Chromium). `vektor`: die Engine, die auf iPhone und iPad läuft. */
export type Weg = 'browser' | 'vektor';
export type Stil = 'sachlich' | 'klassisch' | 'technisch';

export interface PdfSchrift { name: string; eingebettet: boolean }

/** Ausgabe von `pdffonts`: zwei Kopfzeilen, dann je Schrift `name typ kodierung emb sub uni objekt id`; der Typ kann Leerzeichen tragen, deshalb von rechts gelesen. */
export function leseSchriften(ausgabe: string): PdfSchrift[] {
  return ausgabe.split('\n').slice(2).map((z) => z.trim().split(/\s+/)).filter((t) => t.length >= 7)
    .map((t) => ({ name: t[0] ?? '', eingebettet: t[t.length - 5] === 'yes' }));
}

/** Die Zeile des Absendernamens, wie das PDF sie schreibt (Stil C setzt ihn in Großbuchstaben). */
export function absenderImPdf(text: string): string | null {
  const wo = text.toLowerCase().indexOf(ABSENDER.toLowerCase());
  return wo < 0 ? null : text.slice(wo, wo + ABSENDER.length);
}

/** Standardschrift des Namens je Stil in der Vektor-Engine (`styleFonts` im Kit). */
const NAMENSSCHRIFT: Record<Stil, RegExp> = { sachlich: /^Helvetica/, klassisch: /^Times/, technisch: /^Courier/ };

/** Befunde zu einem PDF, leer = in Ordnung. Die Schriften trennen die beiden Wege: Chromium bettet ein, die Vektor-Engine nennt nur uneingebettete Standardschriften. */
export function pdfBefunde(weg: Weg, stil: Stil, text: string, schriften: PdfSchrift[]): string[] {
  const flach = text.replace(/\s+/g, ' ');
  const befunde: string[] = [];
  // Stil C setzt Name und Betreff in Großbuchstaben; nur dort zählt die Schreibweise nicht.
  const gleich = (t: string): string => (stil === 'technisch' ? t.toLowerCase() : t);
  for (const teil of [...EMPFAENGER, BETREFF]) if (!gleich(flach).includes(gleich(teil))) befunde.push(`Text ohne "${teil}"`);
  if (absenderImPdf(flach) === null) befunde.push(`Text ohne "${ABSENDER}"`);
  if (schriften.length === 0) befunde.push('pdffonts nennt keine Schrift');
  if (weg === 'browser') {
    for (const s of schriften) if (!s.eingebettet) befunde.push(`Schrift ${s.name} ist nicht eingebettet (nicht der Desktop-Druck)`);
  } else {
    for (const s of schriften) if (s.eingebettet || !/^(Helvetica|Courier|Times)/.test(s.name)) befunde.push(`Schrift ${s.name} gehört nicht zur Vektor-Engine`);
    if (!schriften.some((s) => NAMENSSCHRIFT[stil].test(s.name))) befunde.push(`Stil ${stil}: keine passende Schrift für den Namen`);
  }
  return befunde;
}

/** Ein Stück der Textebene des PDF-Betrachters, in CSS-Pixeln des Fensters. */
export interface Stueck { x: number; y: number; width: number; height: number; text: string }
export interface Zeile { x: number; y: number; width: number; height: number; /** Höhe des Stücks, in dem der Anker beginnt: die Schrift auf dem Schirm. */ schrift: number }

/** Ohne Leerraum und Groß-/Kleinschreibung: Stil C setzt Name und Betreff in Großbuchstaben. */
const ohneLeerraum = (t: string): string => t.replace(/\s+/g, '').toLowerCase();

/**
 * Die oberste Zeile, in der `anker` steht und die ganz in `sicht` liegt. Der Betrachter zerlegt eine Zeile in mehrere Stücke, nicht zwingend in
 * Leserichtung und nicht zwingend mit Leerzeichen; deshalb wird nach Lage sortiert und ohne Leerraum verglichen. Eine große waagrechte Lücke
 * trennt zwei Zeilen auf gleicher Höhe (Anschrift links, Infoblock rechts).
 */
export function findeZeile(stuecke: readonly Stueck[], anker: string, sicht: { x: number; y: number; width: number; height: number }): Zeile | null {
  const mitte = (s: Stueck): number => s.y + s.height / 2;
  const reihen: Stueck[][] = [];
  for (const s of stuecke.filter((t) => t.height > 1 && t.width > 0).sort((a, b) => mitte(a) - mitte(b))) {
    const reihe = reihen.at(-1);
    const erstes = reihe?.[0];
    if (reihe && erstes && Math.abs(mitte(s) - mitte(erstes)) < Math.min(s.height, erstes.height) / 2) reihe.push(s);
    else reihen.push([s]);
  }
  const zeilen: Stueck[][] = [];
  for (const reihe of reihen) {
    let rechts = -Infinity;
    for (const s of reihe.sort((a, b) => a.x - b.x)) {
      if (s.x - rechts > 3 * s.height) zeilen.push([]);
      zeilen.at(-1)?.push(s);
      rechts = s.x + s.width;
    }
  }
  const gesucht = ohneLeerraum(anker);
  for (const zeile of zeilen) {
    const wo = ohneLeerraum(zeile.map((s) => s.text).join('')).indexOf(gesucht);
    if (wo < 0) continue;
    const x = Math.min(...zeile.map((s) => s.x)), y = Math.min(...zeile.map((s) => s.y));
    const width = Math.max(...zeile.map((s) => s.x + s.width)) - x, height = Math.max(...zeile.map((s) => s.y + s.height)) - y;
    if (x < sicht.x || y < sicht.y || x + width > sicht.x + sicht.width || y + height > sicht.y + sicht.height) continue;
    let bis = 0;
    const anfang = zeile.find((s) => (bis += ohneLeerraum(s.text).length) > wo);
    return { x, y, width, height, schrift: anfang?.height ?? height };
  }
  return null;
}

/** Größtes Fenster des Clips auf der Leinwand und kleinste Schrift der Hauptstelle (clipwerk, `docs/reference/plugin-stuecke.md`). */
export const CLIP_FENSTER = { breite: 1728, hoehe: 688 } as const;
export const CLIP_MINDEST_PX = 26;

/** Schriftgröße im fertigen Clip: das Fenster der Aufnahme wird bei gleichem Seitenverhältnis in das Clip-Fenster eingepasst. */
export function clipPx(schriftCssPx: number, breiteCss: number, hoeheCss: number): number {
  return schriftCssPx * Math.min(CLIP_FENSTER.breite / breiteCss, CLIP_FENSTER.hoehe / hoeheCss);
}

/** `pt: ''` = Schriftgröße des Stils (10 pt), sonst die Einstellung „Print size“. */
export interface Stufe { breite: number; hoehe: number; pt: '' | 11 }

/** Reihenfolge der Versuche, bis die Schrift im Clip reicht: zuerst wie ausgeliefert, dann „Print size“ 11 pt, eine normale Einstellung. */
export const STUFEN: readonly Stufe[] = [
  { breite: 900, hoehe: 316, pt: '' },
  { breite: 860, hoehe: 316, pt: '' },
  { breite: 800, hoehe: 316, pt: 11 },
  { breite: 880, hoehe: 340, pt: 11 },
  { breite: 900, hoehe: 360, pt: 11 },
];
