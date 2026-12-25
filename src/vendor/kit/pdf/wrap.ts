// vendored from obsidian-kit@0.171.0, src/pure/pdf/wrap.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/wrap.ts
// Pure PDF line wrapping (AFM-accurate). No Obsidian, no DOM.
// Ported from obsidian-letterhead/main.js

import { textWidthPt } from './metrics';

// Auszeichnung eines Laufs, die den Umbruch nicht verändert, aber Segmente trennt: das Layout zeichnet je Segment seine Linien und Farbe.
// `note` ist die Nummer einer Kommentar-Ziffer: sie wird nie allein in die nächste Zeile umbrochen und meldet dem Layout die Zeile als Anker.
export interface WrapStyle { strike?: boolean; underline?: boolean; color?: string; background?: string; note?: number }
export interface WrapRun extends WrapStyle { text: string; fontKey: string }
export interface WrapSegment extends WrapStyle { text: string; fontKey: string; xPt: number }
export interface WrapLine { segments: WrapSegment[]; widthPt: number }

/* ------------------------------------------------------------------ *
 *  PDF · Textumbruch (pur) — AFM-genaue Zeilen
 * ------------------------------------------------------------------ */
/* Bricht eine Folge stilisierter Runs in Zeilen ≤ maxWidthPt. Wörter sind
   durch Whitespace getrennt; Stilwechsel (fontKey) bleiben erhalten. Ein zu
   langes Einzelwort bleibt ungebrochen in eigener Zeile. */
type Tok = { w: string; fontKey: string; space: boolean; style: WrapStyle };

// Nur gesetzte Eigenschaften: ein Segment ohne Auszeichnung behält genau die drei Schlüssel, die es immer hatte.
export function wrapStyle(s: WrapStyle): WrapStyle {
  return { ...(s.strike ? { strike: true } : {}), ...(s.underline ? { underline: true } : {}), ...(s.color ? { color: s.color } : {}), ...(s.background ? { background: s.background } : {}), ...(s.note ? { note: s.note } : {}) };
}

export function wrapRuns(runs: WrapRun[], maxWidthPt: number, sizePt: number): WrapLine[] {
  const widthOf = (t: Tok) => textWidthPt(t.fontKey, sizePt, t.w);
  const raw: Tok[] = [];
  for (const r of runs) {
    const parts = String(r.text).split(/(\s+)/);
    const style = wrapStyle(r);
    for (const part of parts) {
      if (part === '') continue;
      raw.push({ w: /^\s+$/.test(part) ? ' ' : part, fontKey: r.fontKey, space: /^\s+$/.test(part), style });
    }
  }
  // Normalise: a non-space token that renders to zero width (e.g. an emoji fully
  // dropped by WinAnsi encoding) leaves a "ghost" — drop it, and collapse the
  // consecutive spaces it would strand so headings/lines start flush.
  const toks: Tok[] = [];
  for (const t of raw) {
    if (!t.space && widthOf(t) === 0) continue;
    if (t.space && (toks.length === 0 || toks[toks.length - 1]?.space)) continue;
    toks.push(t);
  }
  const lines = [];
  let cur = [], curW = 0;
  for (const t of toks) {
    const tw = widthOf(t);
    if (t.space) { if (cur.length === 0) continue; cur.push(t); curW += tw; continue; }
    if (curW + tw > maxWidthPt && cur.length > 0 && !t.style.note) {
      while (cur.length && cur[cur.length - 1]?.space) curW -= widthOf(cur.pop()!);
      lines.push(cur); cur = []; curW = 0;
    }
    cur.push(t); curW += tw;
  }
  if (cur.length) { while (cur.length && cur[cur.length - 1]?.space) cur.pop(); lines.push(cur); }
  return lines.map((lineToks) => {
    const segs: WrapSegment[] = []; let x = 0;
    for (const t of lineToks) {
      const last = segs[segs.length - 1];
      if (last && last.fontKey === t.fontKey && !last.strike === !t.style.strike && !last.underline === !t.style.underline && last.color === t.style.color && last.background === t.style.background && last.note === t.style.note) last.text += t.w;
      else segs.push({ text: t.w, fontKey: t.fontKey, xPt: x, ...t.style });
      x += widthOf(t);
    }
    return { segments: segs, widthPt: x };
  });
}
