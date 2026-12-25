// vendored from obsidian-kit@0.171.0, src/pure/pdf/dropped-chars.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Zählt, was der Core-14-Weg wegließ, an der Quelle (IR) statt an den Zeichenbefehlen: der Umbruch wirft ein Wort, das nach WinAnsi leer ist (reines Emoji, ein CJK-Satz ohne Leerzeichen), schon vor dem Zeichnen weg
// (`wrap`), und eine Kopf- oder Fußzeile stünde einmal je Seite. Kein DOM, kein `obsidian`-Import.
import { countUnencodable } from './encoding';
import type { Block, Inline } from './ir';

// Ein Kommentar zählt einmal, auch wenn mehrere Läufe ihn tragen.
const runs = (inlines: readonly Inline[]): number => inlines.reduce((n, r, i) => n + countUnencodable(r.text)
  + (r.comment && inlines.findIndex((o) => o.comment === r.comment) === i ? countUnencodable(r.comment.text) + countUnencodable(r.comment.author ?? '') : 0), 0);

function inBlock(b: Block): number {
  switch (b.type) {
    case 'heading':
    case 'paragraph': return runs(b.inlines);
    case 'list': return b.items.reduce((n, it) => n + runs(it.inlines) + countDroppedChars(it.children ?? []), 0);
    case 'blockquote': return countDroppedChars(b.blocks);
    case 'callout': return runs(b.title) + countDroppedChars(b.blocks);
    case 'code': return countUnencodable(b.text);
    case 'table': return [b.header, ...b.rows].reduce((n, row) => n + row.reduce((m, c) => m + runs(c.inlines), 0), 0);
    case 'metadata': return b.entries.reduce((n, e) => n + countUnencodable(e.key) + countUnencodable(e.value), 0);
    case 'unsupported': return countUnencodable(b.text);
    default: return 0;
  }
}

/** Entfallene Zeichen eines Dokuments. `extraTexts`: was der Verbraucher außerhalb des IR druckt (Titel, Kopfzeile, Briefkopf), jeder Text zählt einmal. */
export function countDroppedChars(blocks: readonly Block[], extraTexts: readonly string[] = []): number {
  return blocks.reduce((n, b) => n + inBlock(b), 0) + extraTexts.reduce((n, t) => n + countUnencodable(t), 0);
}
