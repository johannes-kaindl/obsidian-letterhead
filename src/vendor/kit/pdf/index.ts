// vendored from obsidian-kit@0.171.0, src/pure/pdf/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/index.ts
import { pageSizePt } from './geometry';
import { PdfWriter } from './writer';
import type { PdfOutlineItem, HeadingMark } from './outline';
import { layoutDocument } from './layout';
import { Block } from './ir';
import { LayoutOptions } from './options';

export * from './ir';
export * from './options';
export * from './dom-to-ir';
export * from './code-blocks';
export { countUnencodable } from './encoding';
export * from './dropped-chars';
export * from './callout-kinds';
export { COMMENT_ACCENT } from './comments';
export * from './outline';
export { imageToJpeg } from './image';
export { layoutDocument } from './layout';
export type { DrawOp } from './layout';

// End-to-end: IR + options → PDF bytes. Synchronous; images must be pre-decoded.
// `extra.outline` (seit Welle 40): Lesezeichen-Gliederung. Eine fertige Baumstruktur (`PdfOutlineItem[]`) oder eine Funktion, die aus den Überschriften des Layouts eine baut
// (`outlineFromHeadings` für die Gliederung nach Überschriften, oder eine eigene, die Seiten und Höhen aus `HeadingMark` nimmt). Ohne `outline` ist das PDF byte-gleich zum Stand davor.
export function renderPdf(doc: Block[], options: LayoutOptions, extra?: { outline?: PdfOutlineItem[] | ((headings: HeadingMark[]) => PdfOutlineItem[]) }): Uint8Array {
  const { pageCount, ops, headings } = layoutDocument(doc, options);
  const { wPt, hPt } = pageSizePt(options.page.size);
  const writer = new PdfWriter(wPt, hPt);
  const pages = [];
  for (let i = 0; i < pageCount; i++) pages.push(writer.addPage());
  const imgNames = new Map<Uint8Array, string>();
  for (const op of ops) {
    const pg = pages[op.page] || pages[pages.length - 1];
    if (!pg) continue;
    if (op.kind === 'text') pg.text(op.x, op.y, op.str, op.fontKey, op.sizePt, op.rgb);
    else if (op.kind === 'line') pg.line(op.x1, op.y1, op.x2, op.y2, op.wPt, op.rgb);
    else if (op.kind === 'rect') pg.rect(op.x, op.y, op.w, op.h, op.rgb);
    else if (op.kind === 'image') {
      let name = imgNames.get(op.data);
      if (!name) { name = writer.addJpeg(op.data, op.wPx, op.hPx); imgNames.set(op.data, name); }
      pg.image(name, op.x, op.y, op.w, op.h);
    }
  }
  const outline = extra?.outline;
  if (outline) writer.setOutline(typeof outline === 'function' ? outline(headings) : outline);
  return writer.build();
}
