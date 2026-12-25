// vendored from obsidian-kit@0.171.0, src/obsidian/wide-tables.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Eine Tabelle, die über das Papier hinausragt, für den Druck schmaler machen: im Wort brechen nur die Zellen, die ihren Anteil am Platz sprengen, alle anderen behalten ihre Wörter.
 *
 *  Anlass (letterhead, 2026-12-25): Chromium verkleinert beim Druck die ganze Seite auf bis zu zwei Drittel, wenn etwas breiter ist als das Papier, und schneidet den
 *  Rest rechts ab. CSS allein löst das nicht: `overflow-wrap: anywhere` in jeder Zelle senkt die Mindestbreite jeder Spalte auf ein Zeichen und zerlegt damit auch
 *  schmale Spalten in Tabellen, die gepasst hätten. Darum wird gemessen und nur dort gebrochen, wo es fehlt.
 *
 *  Der Aufrufer nimmt {@link WIDE_TABLE_RULES} in das Dokument, das er misst UND druckt, und gibt der Tabelle `max-width: 100%` (ohne sie bleibt eine breite Tabelle bei
 *  ihrer Wunschbreite, auch wenn sie brechen dürfte). Ein Umbruch an Leerzeichen kommt immer zuerst.
 *
 *  Gemessen wird in einem Rahmen mit {@link MEASURE_FRAME_CLASS} und {@link MEASURE_FRAME_SIZE} und nach {@link applyPrintMedia}: sonst rechnen `vw` und `@media` gegen
 *  den Bildschirm statt gegen das Papier.
 *
 *  NICHT im Barrel, direkt importieren. */

export const BREAK_ANYWHERE_CLASS = "okit-break-anywhere";
const CELL_WIDTHS_CLASS = "okit-cell-widths";

/** Gehört in das gemessene und gedruckte Dokument. Die zweite Regel gilt nur für den Augenblick der Messung: jede Zelle zeigt die Breite, unter die ihr Inhalt nicht kommt. */
export const WIDE_TABLE_RULES = `
  .${BREAK_ANYWHERE_CLASS}{ overflow-wrap:anywhere; }
  .${CELL_WIDTHS_CLASS} > * > tr > *{ display:block !important; width:min-content !important; }
`;

export const MEASURE_FRAME_CLASS = "okit-measure-frame";

/** Ein Blatt A4 in px, als Attribute des Rahmens: `vw` und `@media (max-width)` rechnen damit wie auf dem Papier, auch wo {@link MEASURE_FRAME_CSS} fehlt. */
export const MEASURE_FRAME_SIZE = { width: "794", height: "1123" } as const;

/** Gehört ins Stylesheet des Plugins: der Rahmen steht neben dem Bild, nicht verborgen (ein verborgener Rahmen hat kein Layout). */
export const MEASURE_FRAME_CSS = `
.okit-measure-frame {
  position: fixed;
  left: -9999px;
  top: 0;
  width: 210mm;
  height: 297mm;
  border: 0;
}
`;

/** 5 mm in px: so nah kommt eine Tabelle, die nachgeben muss, der Papierkante höchstens. Viele Drucker bedrucken die letzten Millimeter nicht. */
const PAPER_EDGE = 19;

/** Eine Medienabfrage, wie sie auf dem Papier gilt, für ein Dokument am Bildschirm: `print` trifft immer zu, `screen` nie; alles andere bleibt. */
export function asPrintQuery(query: string): string {
  const [, not, type, rest] = /^\s*(?:only\s+|(not)\s+)?(print|screen)\b(.*)$/is.exec(query) ?? [];
  if (type === undefined) return query;
  if (type.toLowerCase() === "print") return `${not ? "not " : ""}all${rest ?? ""}`;
  return not ? "all" : "not all";
}

/** Stellt alle Stylesheets von `doc` auf {@link asPrintQuery} um, damit eine Messung am Bildschirm die Regeln des Drucks sieht. Nur im CSSOM: der Text der Seite bleibt. */
export function applyPrintMedia(doc: Document): void {
  const swap = (media: MediaList): void => {
    const now = Array.from(media);
    const then = now.map(asPrintQuery);
    if (then.some((query, i) => query !== now[i])) media.mediaText = then.join(", ");
  };
  const visit = (rules: CSSRuleList): void => {
    // `in` statt `instanceof`: die Regeln stammen aus dem Fenster des Rahmens, nicht aus diesem.
    for (const rule of Array.from(rules)) {
      if ("media" in rule) swap(rule.media as MediaList);
      if ("cssRules" in rule) visit(rule.cssRules as CSSRuleList);
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    swap(sheet.media);
    try { visit(sheet.cssRules); } catch { /* fremde Herkunft: nicht lesbar */ }
  }
}

/** Wie breit darf eine Spalte höchstens werden? `widths` sind die Breiten, unter die die Spalten ohne Bruch im Wort nicht kommen. Der Platz wird gleich verteilt; was eine
 *  schmale Spalte nicht braucht, geht an die übrigen. Passen alle, gibt es keine Grenze. */
export function fairShare(widths: readonly number[], available: number): number {
  let rest = available;
  let open = widths.length;
  for (const width of [...widths].sort((a, b) => a - b)) {
    if (width > rest / open) return rest / open;
    rest -= width;
    open--;
  }
  return Infinity;
}

/** Ragt `el` links oder rechts über das Blatt hinaus? Erst dann verkleinert Chromium die Seite. */
export function sticksOut(el: HTMLElement, sheet: HTMLElement): boolean {
  const box = el.getBoundingClientRect(), page = sheet.getBoundingClientRect();
  return box.right > page.right + 1 || box.left < page.left - 1;
}

/** Markiert in jeder Tabelle, die über `sheet` hinausragt, die Zellen, die im Wort brechen dürfen, damit sie auf das Blatt passt. `sheet` ist das Blatt samt Rand und muss
 *  gelayoutet sein (in einem Dokument, nicht verborgen). Verteilt wird der Platz bis kurz vor die Blattkante, nicht nur der bis zum Rand: so brechen weniger Wörter.
 *  Eine Tabelle, die nur in den Rand ragt, steht vollständig auf dem Papier und bleibt unberührt; ebenso eine,
 *  die durch die Marken nicht schmaler würde.
 *  @returns ob sich etwas geändert hat. */
export function breakWideTables(sheet: HTMLElement): boolean {
  let changed = false;
  for (const table of Array.from(sheet.querySelectorAll("table"))) {
    if (!sticksOut(table, sheet)) continue;
    const box = table.getBoundingClientRect(), page = sheet.getBoundingClientRect(), before = table.offsetWidth;
    const room = Math.min(box.right, page.right - PAPER_EDGE) - Math.max(box.left, page.left + PAPER_EDGE);
    const cells = Array.from(table.rows).flatMap((row) => Array.from(row.cells));
    // Die linke Kante nennt die Spalte, auch neben verbundenen Zellen; der Zellenindex täte es dort nicht.
    const placed = cells.map((cell) => ({ cell, column: cell.offsetLeft }));
    table.classList.add(CELL_WIDTHS_CLASS);
    const measured = placed.map(({ cell, column }) => ({ cell, column, need: cell.offsetWidth }));
    table.classList.remove(CELL_WIDTHS_CLASS);
    const widths = new Map<number, number>();
    for (const { cell, column, need } of measured) if (cell.colSpan === 1) widths.set(column, Math.max(widths.get(column) ?? 0, need));
    // Eigener Zellabstand (`border-spacing`) liegt vor, zwischen und hinter den Spalten und fehlt ihnen am Platz.
    const look = table.ownerDocument.defaultView?.getComputedStyle(table);
    const gaps = look?.borderCollapse === "separate" ? (parseFloat(look.borderSpacing) || 0) * (widths.size + 1) : 0;
    const share = fairShare([...widths.values()], room - gaps);
    for (const { cell, need } of measured) if (need > share * cell.colSpan) cell.classList.add(BREAK_ANYWHERE_CLASS);
    // Reicht das nicht, geben erst die verbundenen Zellen nach, dann alle.
    if (sticksOut(table, sheet)) for (const cell of cells) if (cell.colSpan > 1) cell.classList.add(BREAK_ANYWHERE_CLASS);
    const allGiveWay = sticksOut(table, sheet);
    if (allGiveWay) for (const cell of cells) cell.classList.add(BREAK_ANYWHERE_CLASS);
    if (table.offsetWidth >= before) {
      for (const cell of cells) cell.classList.remove(BREAK_ANYWHERE_CLASS);
      continue;
    }
    changed = true;
    // Den Rest verteilt der Browser nach Textlänge: eine kurze Überschrift neben einer langen Beschreibung stünde Buchstabe unter Buchstabe. Darum hält jede Zelle, die nachgibt,
    // ihren Anteil fest. Müssen alle nachgeben, hält eine unteilbare (ein Bild) mehr als ihren Anteil; dann bleibt es bei der Verteilung des Browsers.
    if (allGiveWay) continue;
    for (const { cell, need } of measured) if (cell.colSpan === 1 && need > share) cell.style.setProperty("min-width", `${Math.floor(share)}px`);
    if (sticksOut(table, sheet)) for (const cell of cells) cell.style.removeProperty("min-width");
  }
  return changed;
}
