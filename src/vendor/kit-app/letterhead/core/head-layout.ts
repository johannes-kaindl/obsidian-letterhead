// vendored from obsidian-kit@0.171.0, src/apps/letterhead/core/head-layout.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  PDF · Letterhead HEAD pass — sender/contact, head separator,
 *  address field, info-block/date line, fold+hole marks — as absolute
 *  DrawOp[] on page 0.
 *
 *  Ported VERBATIM from main.js.reference:1892-1994 (the head portion of
 *  the old `layoutLetter`; the body/pagination portion — lines 1996-2033,
 *  the `page`/`y` cursor loop, Betreff/Anrede/body blocks/Gruß/
 *  Unterschrift/Anlagen — belongs to C5's `layoutBody`, NOT here).
 *
 *  Coordinate math (`baseAt`/`mmDown`, DIN mm offsets, separator-line
 *  calc, fold/hole mark positions) is envelope-window-critical — do not
 *  alter any numeric value or offset.
 * ------------------------------------------------------------------ */

import { mmToPt, yTopMmToPt, pageSizePt, PT_PER_MM } from '../../../kit/pdf/geometry';
import { textWidthPt } from '../../../kit/pdf/metrics';
import type { DrawOp } from '../../../kit/pdf';
import { dinGeometry, hexToRgb01, parseLenPt, styleFonts, resolveTokens, STILE, type LetterModel, type LetterheadSettings } from './model';
import { normStil, asText } from './frontmatter';

// DIN letters are always A4 (matches main.js.reference's PAGE_W_PT=595.28 / PAGE_H_PT=841.89).
const { wPt: PAGE_W_PT, hPt: PAGE_H_PT } = pageSizePt('A4');

export interface LetterHeadLabels {
  telPrefix?: string;
  datum?: string;
  steuernummer?: string;
  ihrZeichen?: string;
  ihrSchreiben?: string;
  unserZeichen?: string;
  telefon?: string;
}

export interface LetterHeadModel extends LetterModel {
  senderName?: string;
  senderZusatz?: string;
  senderStrasse?: string;
  senderPlzOrt?: string;
  senderTelefon?: string;
  senderEmail?: string;
  senderWeb?: string;
  logo?: string;
  /** Size of the logo as drawn, in mm — only needed to place the name next to it (showNameWithLogo). */
  logoWidthMm?: number;
  logoHeightMm?: number;
  ruecksende?: string;
  recipient?: string[];
  infozeile?: string;
  ort?: string;
  datum?: string;
  steuernummer?: string;
  ihrZeichen?: string;
  ihrSchreiben?: string;
  unserZeichen?: string;
  telefonBezug?: string;
  infoExtra?: [string, string][];
  labels?: LetterHeadLabels;
}

export interface LayoutHeadResult {
  ops: DrawOp[];
  contentTopMm: number;
}

/* Positions the letterhead HEAD (name/contact/address/info-block/fold+hole
   marks) as absolute Draw-Ops (PDF-pt, origin bottom-left), all on page 0.
   The logo image is NOT drawn here — it is added by the orchestration (D4)
   as a separate image op, per main.js.reference:1924. */
/* Greedy-Umbruch an Leerzeichen auf höchstens drei Zeilen; ein Wort, das allein zu breit ist, bleibt ganz (kein Trennen). */
function wrapWords(text: string, maxWidthPt: number, width: (s: string) => number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && width(next) > maxWidthPt && lines.length < 2) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [text];
}

export function layoutHead(model: LetterHeadModel, settings: LetterheadSettings): LayoutHeadResult {
  const g = dinGeometry(settings.dinForm);
  const off = Number(settings.printOffsetTopMm) || 0;
  const stilKey = (normStil(model.stil || settings.stil) || 'sachlich') as keyof typeof STILE;
  const fonts = styleFonts(stilKey);
  const tokens = resolveTokens(stilKey, settings, model.themeTokens);
  const sizePt = tokens.fontSizePt;
  const nameSizePt = parseLenPt(tokens.nameSize, sizePt + 5);
  // Sizes of the monospaced accents follow the technical style's CSS (`.bk-head-contact`, `.bk-return`, `.bk-info-label`, `.bk-dateline`).
  const tech = stilKey === 'technisch';
  const contactPt = tech ? 7.5 : sizePt - 1.5;
  const returnPt = tech ? 6.5 : 7;
  const datelinePt = tech ? 9 : sizePt;
  const labelPt = tech ? 7 : 9;
  const upperName = String(tokens.nameTransform || '').indexOf('upper') >= 0;
  const TEXTCOL = hexToRgb01(tokens.colorText);
  const MUTED = hexToRgb01(tokens.colorMuted);
  const RULE = hexToRgb01(tokens.colorRule);
  const HAIRLINE = hexToRgb01(tokens.colorHairline);
  const leftPt = mmToPt(g.marginLeftMm);
  const rightEdge = PAGE_W_PT - mmToPt(g.marginRightMm);
  // DIN-Positionen sind Text-OBERKANTEN (wie CSS top); die Baseline liegt um die
  // Ascent tiefer. ascent≈0.78·Schriftgröße deckt die Core-14-Fonts gut ab.
  const ASCENT = 0.78;
  const baseAt = (topMm: number, szPt: number) => yTopMmToPt(topMm + off, PAGE_H_PT) - ASCENT * szPt;
  const mmDown = (pt: number) => pt / PT_PER_MM; // pt → mm (für Folgepositionen)
  const ops: DrawOp[] = [];
  const T = (page: number, x: number, y: number, str: unknown, fontKey: string, sz?: number, rgb?: [number, number, number]) => {
    if (str !== '' && str != null) ops.push({ page, kind: 'text', x, y, str: asText(str), fontKey, sizePt: sz || sizePt, rgb: rgb || TEXTCOL });
  };
  const L = (page: number, x1: number, y1: number, x2: number, y2: number, w: number, rgb?: [number, number, number]) =>
    ops.push({ page, kind: 'line', x1, y1, x2, y2, wPt: w, rgb: rgb || RULE });

  // ---- Seite 0: Briefkopf (Name links — Logo ergänzt die Orchestrierung als Bild) ----
  const headTopMm = g.headTopMm;
  // Kontakt rechts (rechtsbündig, gleiche Oberkante wie der Name)
  const contact = [
    [model.senderStrasse, model.senderPlzOrt].filter(Boolean).join(' · '),
    [model.senderTelefon ? ((model.labels && model.labels.telPrefix) || '') + model.senderTelefon : '', model.senderEmail].filter(Boolean).join(' · '),
    model.senderWeb || ''
  ].filter(Boolean);
  // Mit Logo ersetzt das Bild den Namen — außer die Einstellung showNameWithLogo ist an: dann steht der Name
  // rechts neben dem Logo, auf dessen Höhe zentriert.
  const nameWithLogo = Boolean(model.logo && model.senderName && settings.showNameWithLogo);
  // Unterkante des Namensblocks unter der Kopf-Oberkante, für die Trennlinie.
  let nameBottomMm = 0;
  if ((!model.logo || nameWithLogo) && model.senderName) {
    const nm = upperName ? String(model.senderName).toUpperCase() : model.senderName;
    // Neben dem Logo steht der Name höchstens in 12 pt (das Logo ist dann auf 14 mm Höhe begrenzt, siehe main.ts).
    let nameSz = nameWithLogo ? Math.min(nameSizePt, 12) : nameSizePt;
    const nameX = leftPt + (nameWithLogo ? mmToPt((model.logoWidthMm || 0) + 4) : 0);
    // Links der Kontaktzeilen ist die Breite begrenzt: ein langer Name bricht an Wortgrenzen um (höchstens drei Zeilen).
    // Reicht die Höhe über der Anschrift dafür nicht (Form A) oder ist ein Wort allein zu breit, wird die Schrift kleiner, bis 9 pt.
    const contactW = contact.reduce((w, c) => Math.max(w, textWidthPt(fonts.accent, contactPt, c)), 0);
    const availPt = Math.max(mmToPt(20), rightEdge - (contact.length ? contactW + mmToPt(6) : 0) - nameX);
    const zusatzMm = model.senderZusatz ? mmDown(9) * 1.2 : 0;
    const blockMm = (lines: string[]) => lines.length * mmDown(nameSz) * 1.15 + zusatzMm;
    const wrap = () => wrapWords(nm, availPt, (str) => textWidthPt(fonts.name, nameSz, str));
    const fits = (lines: string[]) => (lines.length === 1 || blockMm(lines) <= g.addrTopMm - headTopMm - 4)
      && lines.every((line) => textWidthPt(fonts.name, nameSz, line) <= availPt);
    let nameLines = wrap();
    while (nameSz > 9 && !fits(nameLines)) {
      nameSz = Math.max(9, nameSz - 0.5);
      nameLines = wrap();
    }
    const nameLineMm = mmDown(nameSz) * 1.15;
    const nameTop = headTopMm + (nameWithLogo ? Math.max(0, ((model.logoHeightMm || 0) - blockMm(nameLines)) / 2) : 0);
    nameBottomMm = nameTop - headTopMm + blockMm(nameLines);
    nameLines.forEach((line, i) => T(0, nameX, baseAt(nameTop + i * nameLineMm, nameSz), line, fonts.name, nameSz));
    if (model.senderZusatz) T(0, nameX, baseAt(nameTop + (nameLines.length - 1) * nameLineMm + mmDown(nameSz) + 1.2, 9), model.senderZusatz, fonts.body, 9, MUTED);
  }
  for (let i = 0; i < contact.length; i++) {
    const wpt = textWidthPt(fonts.accent, contactPt, contact[i] ?? '');
    T(0, rightEdge - wpt, baseAt(headTopMm + mmDown(i * contactPt * 1.4), contactPt), contact[i], fonts.accent, contactPt, MUTED);
  }

  // Trennlinie unter dem Briefkopf (entspricht border-bottom von .bk-head)
  if (model.logo || model.senderName || contact.length) {
    const logoMm = model.logo ? Math.min(22, g.addrTopMm - headTopMm - 8) : 0;
    const contactBlockMm = mmDown(contact.length * contactPt * 1.4);
    let sepMm = headTopMm + Math.max(nameBottomMm, contactBlockMm, logoMm, 5) + 1.5;
    if (sepMm > g.addrTopMm - 3) sepMm = g.addrTopMm - 3;
    L(0, leftPt, yTopMmToPt(sepMm + off, PAGE_H_PT), rightEdge, yTopMmToPt(sepMm + off, PAGE_H_PT), 0.3 * PT_PER_MM, HAIRLINE);
  }

  // ---- Anschriftfeld: Rücksendezeile + Empfänger ----
  let recipTopMm = g.addrTopMm;
  if (model.ruecksende) {
    T(0, leftPt, baseAt(g.addrTopMm, returnPt), model.ruecksende, fonts.accent, returnPt, MUTED);
    const ulMm = g.addrTopMm + mmDown(returnPt) + 1.2;
    L(0, leftPt, yTopMmToPt(ulMm + off, PAGE_H_PT), leftPt + mmToPt(g.addrWidthMm), yTopMmToPt(ulMm + off, PAGE_H_PT), 0.25 * PT_PER_MM, RULE);
    recipTopMm = g.addrTopMm + 9;
  }
  const recipientLines = model.recipient || [];
  for (let i = 0; i < recipientLines.length; i++) {
    T(0, leftPt, baseAt(recipTopMm + mmDown(i * sizePt * 1.4), sizePt), recipientLines[i], fonts.body, sizePt);
  }

  // ---- Infoblock oder Datumzeile ----
  if (model.infozeile === 'nurdatum') {
    const dl = (model.ort ? model.ort + ', ' : '') + model.datum;
    const wpt = textWidthPt(fonts.accent, datelinePt, dl);
    T(0, rightEdge - wpt, baseAt(g.dateTopMm, datelinePt), dl, fonts.accent, datelinePt);
  } else {
    const L0 = model.labels || {};
    const rows: Array<[string, unknown]> = [];
    const add = (lab: string | undefined, val: unknown) => { if (val) rows.push([lab || '', val]); };
    add(L0.steuernummer, model.steuernummer); add(L0.ihrZeichen, model.ihrZeichen);
    add(L0.ihrSchreiben, model.ihrSchreiben); add(L0.unserZeichen, model.unserZeichen);
    add(L0.telefon, model.telefonBezug);
    for (const [k, v] of (model.infoExtra || [])) add(k, v);
    rows.push([L0.datum || 'Datum', model.datum]);
    const ix = rightEdge - mmToPt(64);
    for (let i = 0; i < rows.length; i++) {
      const yMm = g.infoTopMm + mmDown(i * 9 * 1.35);
      const label = rows[i]?.[0] ?? '';
      T(0, ix, baseAt(yMm, 9), tech ? label.toUpperCase() : label, fonts.accent, labelPt, MUTED);
      const vw = textWidthPt(fonts.body, 9, String(rows[i]?.[1]));
      T(0, rightEdge - vw, baseAt(yMm, 9), String(rows[i]?.[1]), fonts.body, 9);
    }
  }

  // ---- Falz-/Lochmarken (nur Seite 0, x1 = 0 am Blattrand) ----
  if (settings.showFoldMarks) {
    L(0, 0, yTopMmToPt(g.fold1Mm, PAGE_H_PT), mmToPt(5), yTopMmToPt(g.fold1Mm, PAGE_H_PT), 0.3 * PT_PER_MM);
    L(0, 0, yTopMmToPt(g.fold2Mm, PAGE_H_PT), mmToPt(5), yTopMmToPt(g.fold2Mm, PAGE_H_PT), 0.3 * PT_PER_MM);
  }
  if (settings.showHoleMark) {
    L(0, 0, yTopMmToPt(g.holeMm, PAGE_H_PT), mmToPt(8), yTopMmToPt(g.holeMm, PAGE_H_PT), 0.3 * PT_PER_MM);
  }

  return { ops, contentTopMm: g.contentTopMm };
}
