// vendored from obsidian-kit@0.171.0, src/pure/pdf/diagram-parts.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Ein Diagramm auf Druckseiten verteilen (Welle 50, SK-25): Chromium verkleinert ein breites Diagramm auf die Seitenbreite, bis niemand die Schrift mehr lesen kann, und zerschneidet ein hohes am Seitenende.
// Gemessen (b-druck, Obsidian 1.16.2): 2466 px Breite ergeben rund 2,8 pt Schrift. Die Rechnung selbst ist code-kit `planTiles`; hier steht, was sie für ein Diagramm bedeutet: Untergrenze der Schrift, Überlappung, Schnittkanten.
//
// Regel: Passt es lesbar auf die Seite, bleibt es, wie es ist. Passt es verkleinert und lesbar auf EINE Seite, wird es verkleinert. Sonst entstehen Ausschnitte in der kleinsten lesbaren Größe. Sie überlappen um mindestens den größten Kasten oder Text, höchstens um
// `MAX_OVERLAP` der Seite: Wo ein Schnitt durch einen Kasten geht, steht er im Nachbarn ganz. Was breiter ist als diese Grenze, kann über zwei Ausschnitte laufen.
import { planTiles } from "../plan-tiles";

/** 7 pt in CSS-Pixeln: darunter liest es niemand mehr bequem. */
export const DIAGRAM_MIN_FONT_PX = (7 * 96) / 72;
/** Mehr Ausschnitte setzt niemand mehr zusammen; das Diagramm bleibt dann, wie es gezeichnet ist (`wanted` nennt die Zahl). Auf eine Seite verkleinert wäre es nie größer: Eine Kette aus 380 Schritten stand dort in 0,3 statt 12 pt. */
export const DIAGRAM_MAX_PARTS = 24;
/** Platz für die Zählzeile unter einem Ausschnitt, in CSS-Pixeln. */
export const DIAGRAM_CAPTION_PX = 24;
const MIN_OVERLAP_PX = 24;
/** Eine verschwindend kleine Mindestschrift heißt „immer auf eine Seite“. */
const ANY_SIZE = Number.MIN_VALUE;
const MAX_OVERLAP = 0.4;

export interface DiagramInput {
  /** Der gezeichnete Bereich (die `viewBox`), in Einheiten des Diagramms. */
  box: { x: number; y: number; w: number; h: number };
  /** Die kleinste Schrift im Diagramm, in seinen Einheiten; `null` ohne Text. */
  fontPx: number | null;
  /** Der größte Kasten oder Text, in Einheiten des Diagramms. */
  largestNode: { w: number; h: number } | null;
  /** Der Satzspiegel in CSS-Pixeln. */
  page: { width: number; height: number };
}

export interface DiagramPart {
  /** Der Ausschnitt in Einheiten des Diagramms (seine `viewBox`). */
  x: number; y: number; w: number; h: number;
  /** Seine Größe auf dem Papier, in CSS-Pixeln. */
  width: number; height: number;
  col: number; row: number;
  /** Kanten, hinter denen das Diagramm weitergeht. */
  cut: { left: boolean; right: boolean; top: boolean; bottom: boolean };
}

export type DiagramPlan =
  /** `wanted`: so viele Ausschnitte hätte es gebraucht; gesetzt nur, wenn das zu viele sind. */
  | { kind: "keep"; wanted?: number }
  | { kind: "parts"; scale: number; cols: number; rows: number; parts: DiagramPart[] };

const positive = (n: number): boolean => Number.isFinite(n) && n > 0;

export function planDiagramParts(input: DiagramInput): DiagramPlan {
  const { box, page } = input;
  if (![box.w, box.h, page.width, page.height].every(positive) || !Number.isFinite(box.x) || !Number.isFinite(box.y)) return { kind: "keep" };
  const font = input.fontPx !== null && positive(input.fontPx) ? input.fontPx : null;
  const shown = Math.min(1, page.width / box.w);
  if (box.h * shown <= page.height && (font === null || font * shown >= Math.min(font, DIAGRAM_MIN_FONT_PX))) return { kind: "keep" };

  const readable = font === null ? 0 : Math.min(1, DIAGRAM_MIN_FONT_PX / font);
  const pageH = page.height - DIAGRAM_CAPTION_PX;
  const node = input.largestNode === null ? 0 : Math.max(input.largestNode.w, input.largestNode.h) * readable;
  const overlap = Math.min(Math.max(MIN_OVERLAP_PX, Number.isFinite(node) ? node : 0), MAX_OVERLAP * Math.min(page.width, pageH));
  const plan = planTiles({ contentW: box.w, contentH: box.h, pageW: page.width, pageH, fontPx: font ?? 1, minFontPx: font === null ? ANY_SIZE : DIAGRAM_MIN_FONT_PX, overlap });
  if (plan.tiles.length > DIAGRAM_MAX_PARTS) return { kind: "keep", wanted: plan.tiles.length };
  return {
    kind: "parts", scale: plan.scale, cols: plan.cols, rows: plan.rows,
    parts: plan.tiles.map((t) => ({
      x: box.x + t.x, y: box.y + t.y, w: t.w, h: t.h, width: t.w * plan.scale, height: t.h * plan.scale, col: t.col, row: t.row,
      cut: { left: t.col > 0, right: t.col < plan.cols - 1, top: t.row > 0, bottom: t.row < plan.rows - 1 },
    })),
  };
}
