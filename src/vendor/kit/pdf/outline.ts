// vendored from obsidian-kit@0.117.0, src/pure/pdf/outline.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/outline.ts
// Lesezeichen-Gliederung (PDF `/Outlines`) — Welle 40, kw40c Teil B. Rein, kein DOM.
// Das Kit schreibt eine FERTIGE Gliederung (`PdfWriter.setOutline`, `renderPdf(…, { outline })`); wer sie zusammensetzt, entscheidet der Träger: ein Ordnerbaum als Buch (Kapitel = Ordner, Seiten darin),
// ein einzelnes Dokument nach seinen Überschriften (`outlineFromHeadings`). Die Zielseiten kennt nur das Layout: `layoutDocument` liefert je Überschrift ihre Seite und Höhe (`headings`).
// Herkunft des Wunsches: epub-exporter „docs/-Ordner als Buch“ (Task im Cockpit obsidian-paperize, 2026-10-27).

/** Ein Eintrag der Gliederung. `page` ist der Index der Zielseite ab 0, `y` die Oberkante des Ziels in PDF-Punkten (Ursprung unten links; ohne `y` zeigt der Leser die ganze Seite). */
export interface PdfOutlineItem {
  title: string;
  page: number;
  y?: number;
  children?: PdfOutlineItem[];
  /** Der Eintrag erscheint im Leser zunächst eingeklappt (seine Kinder sind erst nach dem Aufklappen sichtbar). */
  closed?: boolean;
}

/** Was das Layout von einer Überschrift weiß: Ebene (1 bis 6), Text ohne Auszeichnung, Seite ab 0 und Oberkante der ersten Zeile. */
export interface HeadingMark { level: number; text: string; page: number; y: number }

/** Gliederung nach Überschriften: eine Ebene tiefer ist ein Kind (h1 → h2 → h3), eine flachere schließt die tieferen; springt eine Überschrift über Ebenen (h1 → h3), hängt sie direkt unter der vorigen.
 *  Überschriften ohne Text (nur ein Bild, nur ein Leerzeichen) fehlen. `maxLevel` schneidet tiefere ab (Standard 6). Passt als `outline: outlineFromHeadings` in `renderPdf`. */
export function outlineFromHeadings(headings: readonly HeadingMark[], opts?: { maxLevel?: number }): PdfOutlineItem[] {
  const maxLevel = opts?.maxLevel ?? 6;
  const root: PdfOutlineItem[] = [];
  const stack: { level: number; item: PdfOutlineItem }[] = [];
  for (const h of headings) {
    const title = (h.text || '').replace(/\s+/g, ' ').trim();
    if (!title || h.level > maxLevel) continue;
    const item: PdfOutlineItem = { title, page: h.page, y: h.y };
    while (stack.length && (stack[stack.length - 1]?.level ?? 0) >= h.level) stack.pop();
    const parent = stack[stack.length - 1]?.item;
    if (parent) (parent.children ??= []).push(item); else root.push(item);
    stack.push({ level: h.level, item });
  }
  return root;
}
