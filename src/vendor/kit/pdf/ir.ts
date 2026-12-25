// vendored from obsidian-kit@0.171.0, src/pure/pdf/ir.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/ir.ts
// Platform-free intermediate representation — the kit contract.
export type Align = 'left' | 'center' | 'right';

export interface Inline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: string;
  /** Durchgestrichen (`<del>`, `<s>`). */
  strike?: boolean;
  /** Unterstrichen (`<ins>`, `<u>`). */
  underline?: boolean;
  /** Hintergrundfarbe (`#rrggbb`) hinter diesem Lauf (Markierung, `<mark>`). */
  background?: string;
  /** Kommentar zu diesem Lauf: nummeriert in der Randspalte, die Ziffer `[n]` steht hinter dem letzten Lauf mit demselben Objekt. Läufe, die eine Stelle gemeinsam kommentieren, tragen dasselbe Objekt. */
  comment?: PdfComment;
  /** Farbe dieses Laufs (`#rrggbb`) für Text und Linien; ohne sie gilt die Farbe des Blocks. */
  color?: string;
}

export interface PdfComment {
  text: string;
  author?: string;
}

export interface ListItem {
  inlines: Inline[];
  children?: Block[];
}

export interface Cell {
  inlines: Inline[];
  align?: Align;
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: Inline[] }
  | { type: 'paragraph'; inlines: Inline[] }
  | { type: 'list'; ordered: boolean; items: ListItem[] }
  | { type: 'blockquote'; blocks: Block[] }
  // Obsidian-Callout (seit Welle 40): `kind` ist der geschriebene Typ in Kleinschreibung (`note`, `hint`, `meintyp`), `title` der Titel mit Auszeichnung (ohne eigenen Titel liefert Obsidian den Typnamen),
  // `blocks` der Körper, `collapsed` ist wahr, wenn der Callout in der Vorschau eingeklappt war (`data-callout-fold="-"`); der Körper steht dann trotzdem vollständig im IR, das Layout zeichnet ihn aus.
  | { type: 'callout'; kind: string; title: Inline[]; blocks: Block[]; collapsed?: boolean }
  | { type: 'code'; lang?: string; text: string }
  | { type: 'table'; header: Cell[]; rows: Cell[][] }
  // `widthPx` ist die in der Notiz verlangte Breite in CSS-Pixeln (`![[bild.png|180]]`); ohne Angabe fehlt der Schlüssel und das Layout nimmt die natürliche Breite.
  | { type: 'image'; data: Uint8Array; wPx: number; hPx: number; alt?: string; widthPx?: number }
  | { type: 'hr' }
  | { type: 'metadata'; entries: { key: string; value: string }[] }
  | { type: 'unsupported'; text: string }
  | { type: 'pagebreak' };

export type Document = Block[];

// Flatten inline runs to plain text (for measuring / degradation).
export function inlineText(inlines: Inline[]): string {
  return (inlines || []).map((r) => r.text).join('');
}
