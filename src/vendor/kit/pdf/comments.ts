// vendored from obsidian-kit@0.171.0, src/pure/pdf/comments.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Kommentare eines Dokuments nummerieren (Randspalte, Redline-PDF). Kein DOM, kein `obsidian`-Import.
import type { Block, Cell, Inline, ListItem, PdfComment } from './ir';

/** Farbe der Ziffer `[n]` im Text und in der Randspalte. */
export const COMMENT_ACCENT = '#8a5a00';

/** Ein Lauf, der als Kommentar-Ziffer eingefügt wurde, trägt `note`. */
export type MarkedInline = Inline & { note?: number };

/** Kopie des Dokuments mit den Ziffern `[n]` hinter den kommentierten Stellen, dazu die Kommentare in Nummernfolge (Reihenfolge des ersten Auftretens). Ohne Kommentare kommt das Dokument selbst zurück. */
export function numberComments(doc: Block[]): { doc: Block[]; comments: PdfComment[] } {
  const numbers = new Map<PdfComment, number>();
  const last = new Map<PdfComment, Inline>();
  eachRunList(doc, (inlines) => {
    for (const r of inlines) {
      if (!r.comment) continue;
      if (!numbers.has(r.comment)) numbers.set(r.comment, numbers.size + 1);
      last.set(r.comment, r);
    }
    return inlines;
  });
  if (!numbers.size) return { doc, comments: [] };
  const marked = eachRunList(doc, (inlines) => inlines.flatMap((r): Inline[] => {
    if (!r.comment || last.get(r.comment) !== r) return [r];
    const n = numbers.get(r.comment) ?? 0;
    const mark: MarkedInline = { text: `[${n}]`, color: COMMENT_ACCENT, note: n };
    return [r, mark];
  }));
  return { doc: marked, comments: [...numbers.keys()] };
}

// Alle Lauf-Folgen in Lesereihenfolge; `f` darf sie ersetzen.
function eachRunList(blocks: Block[], f: (inlines: Inline[]) => Inline[]): Block[] {
  const items = (list: ListItem[]): ListItem[] => list.map((it) => ({ ...it, inlines: f(it.inlines), ...(it.children ? { children: eachRunList(it.children, f) } : {}) }));
  const cells = (row: Cell[]): Cell[] => row.map((c) => ({ ...c, inlines: f(c.inlines) }));
  return blocks.map((b): Block => {
    switch (b.type) {
      case 'heading':
      case 'paragraph': return { ...b, inlines: f(b.inlines) };
      case 'list': return { ...b, items: items(b.items) };
      case 'blockquote': return { ...b, blocks: eachRunList(b.blocks, f) };
      case 'callout': { const title = f(b.title); return { ...b, title, blocks: eachRunList(b.blocks, f) }; }
      case 'table': { const header = cells(b.header); return { ...b, header, rows: b.rows.map(cells) }; }
      default: return b;
    }
  });
}
