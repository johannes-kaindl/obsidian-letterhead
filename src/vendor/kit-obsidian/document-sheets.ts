// vendored from obsidian-kit@0.171.0, src/obsidian/document-sheets.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Ein Stylesheet des Plugins in jedem offenen Fenster, ohne `<style>`-Element und ohne eine Datei anzufassen (Constructable Stylesheets, Muster `folder-hide`). Für Farben, die nur am Bildschirm gelten sollen:
 *  Obsidians PDF-Export kopiert `<style>`-Elemente in sein Druckdokument, dieses Stylesheet nicht. Ohne Constructable Stylesheets geschieht nichts.
 *
 *  Herkunft: `PaletteSheets` der Wada Workbench (2026-12); dazu kamen das Kennzeichen, {@link DocumentSheets.without} und dass ein offenes Fenster sein Stylesheet behält, auch wenn der Aufrufer es nicht nennt.
 *
 *  **Kennzeichen:** Die erste Regel jedes Stylesheets setzt {@link OVERLAY_MARK}. Wer die Farben des Themes lesen will und nicht die darübergelegten, liest in {@link withoutOverlaySheets}: Das nimmt die gekennzeichneten
 *  Stylesheets **aller** Plugins für die Dauer des Lesens heraus (`theme-probe` tut es). Ein Verzeichnis im Speicher ginge nicht, jedes Plugin bringt seine eigene Kopie dieses Moduls mit. */

export const OVERLAY_MARK = "--okit-overlay";
const MARK_RULE = `:root { ${OVERLAY_MARK}: 1; }`;

const adopted = (doc: Document): readonly CSSStyleSheet[] => (doc as { adoptedStyleSheets?: readonly CSSStyleSheet[] }).adoptedStyleSheets ?? [];

function isOverlay(sheet: CSSStyleSheet): boolean {
  try { return sheet.cssRules[0]?.cssText.includes(OVERLAY_MARK) === true; } catch { return false; }
}

/** Ruft `read`, während die mit {@link OVERLAY_MARK} gekennzeichneten Stylesheets fehlen, und stellt danach die vorige Liste her, auch wenn `read` wirft. `read` muss synchron sein: Dann zeichnet der Browser nichts dazwischen. */
export function withoutOverlaySheets<T>(doc: Document, read: () => T): T {
  const before = adopted(doc);
  const rest = before.filter((sheet) => !isOverlay(sheet));
  if (rest.length === before.length) return read();
  const all = [...before];
  doc.adoptedStyleSheets = rest;
  try {
    return read();
  } finally {
    doc.adoptedStyleSheets = all;
  }
}

export class DocumentSheets {
  private readonly sheets = new Map<Document, CSSStyleSheet>();
  private disposed = false;

  /** `onError` bekommt, was der Browser beim Setzen wirft (ein Fenster schließt sich gerade). */
  constructor(private readonly onError: (e: unknown) => void) {}

  /** Zeigt `css` in allen genannten und allen schon gefärbten, noch offenen Fenstern; `null` nimmt es überall zurück. */
  show(docs: Iterable<Document>, css: string | null): void {
    for (const doc of [...this.sheets.keys()]) if (css === null || doc.defaultView === null) this.remove(doc);
    if (css === null || this.disposed) return;
    for (const doc of new Set([...docs, ...this.sheets.keys()])) {
      try {
        this.sheetFor(doc)?.replaceSync(`${MARK_RULE}\n${css}`);
      } catch (e) {
        this.onError(e);
      }
    }
  }

  /** Nimmt alles zurück, und zwar endgültig: Was danach noch aus laufendem Lesen kommt, bleibt ohne Wirkung. */
  dispose(): void { this.disposed = true; this.show([], null); }

  private sheetFor(doc: Document): CSSStyleSheet | null {
    const known = this.sheets.get(doc);
    if (known !== undefined) return known;
    const Sheet = doc.defaultView?.CSSStyleSheet;
    if (Sheet === undefined || !("replaceSync" in Sheet.prototype) || !("adoptedStyleSheets" in doc)) return null;
    const sheet = new Sheet();
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    this.sheets.set(doc, sheet);
    return sheet;
  }

  private remove(doc: Document): void {
    const sheet = this.sheets.get(doc);
    this.sheets.delete(doc);
    try {
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet);
    } catch (e) {
      this.onError(e);
    }
  }
}
