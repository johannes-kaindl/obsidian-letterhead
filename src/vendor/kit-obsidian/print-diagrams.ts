// vendored from obsidian-kit@0.171.0, src/obsidian/print-diagrams.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Mermaid-Diagramme im gezeichneten Notizbaum für den Druck aufteilen (Welle 50, SK-25). Die Rechnung steht in `pure/pdf/diagram-parts`, hier die Messung am DOM und der Umbau.
//
// Ein Ausschnitt ist eine Kopie des ganzen SVG mit engerer `viewBox`: Der Browser schneidet, das Bild bleibt Vektor, und Text bleibt Text. Gleiche `id`s in den Kopien stören nicht, weil jede Kopie dasselbe enthält.
// Gestrichelte Kanten zeigen, wo das Diagramm weitergeht; die Zählzeile („2/4“) braucht keine Übersetzung. Die Regeln dazu stehen in {@link PRINT_DIAGRAM_CSS}, das `desktopExtraCss` ins Druckdokument schreibt.
import { planDiagramParts, type DiagramInput } from "../kit/pdf/diagram-parts";
import { PRINT_DIAGRAM_CALLOUT_CLASS, PRINT_DIAGRAM_PART_CLASS, PRINT_DIAGRAM_SPLIT_CLASS } from "../kit/pdf/note-export-core";

export interface PrintDiagramResult {
  /** Diagramme, die jetzt anders stehen als gezeichnet (verkleinert oder geteilt). */
  changed: number;
  /** Diagramme, die für eine lesbare Schrift zu viele Ausschnitte bräuchten und deshalb unverändert stehen: je Eintrag die Zahl der Ausschnitte. */
  unreadable: number[];
}

/** `viewBox` als Zahlen, sonst `null` (ohne sie ist nichts zu teilen). */
function viewBoxOf(svg: Element): DiagramInput["box"] | null {
  const n = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const [x, y, w, h] = n;
  return n.length === 4 && n.every(Number.isFinite) && x !== undefined && y !== undefined && w !== undefined && h !== undefined ? { x, y, w, h } : null;
}

/** Die kleinste Schrift mit Text. `tspan` zählt nicht: Eine Hochzahl soll das Diagramm nicht vergrößern. */
function smallestFont(svg: Element): number | null {
  let min: number | null = null;
  for (const el of Array.from(svg.querySelectorAll("text, foreignObject"))) {
    if ((el.textContent ?? "").trim() === "") continue;
    const px = Number.parseFloat(activeWindow.getComputedStyle(el).fontSize);
    if (Number.isFinite(px) && px > 0 && (min === null || px < min)) min = px;
  }
  return min;
}

/** Der größte Kasten oder Text: So breit überlappen die Ausschnitte (höchstens 40 % der Seite), damit jeder in einem von ihnen ganz steht. `text` deckt Gruppentitel, Commit-Namen und Notizen im Sequenzdiagramm ab.
 *  `.pele-…` zeichnet Obsidian selbst (gemessen an 1.15.1 und 1.16.2), `.node` und `.edgeLabel` das Mermaid-Original. */
function largestNode(svg: Element): { w: number; h: number } | null {
  let w = 0, h = 0;
  for (const el of Array.from(svg.querySelectorAll<SVGGraphicsElement>(".pele-node, .pele-edge-label, .node, .edgeLabel, text"))) {
    try { const b = el.getBBox(); w = Math.max(w, b.width); h = Math.max(h, b.height); } catch { /* nicht gezeichnet: zählt nicht */ }
  }
  return w > 0 && h > 0 ? { w, h } : null;
}

/** Innere Breite eines Elements, ohne Rand und Innenabstand. */
function innerWidth(el: HTMLElement): number {
  const cs = activeWindow.getComputedStyle(el);
  const px = (v: string): number => Number.parseFloat(v) || 0;
  return el.getBoundingClientRect().width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
}

/** Teilt oder verkleinert jedes Mermaid-Diagramm unter `host`, das auf der Druckseite unlesbar würde oder höher als sie wäre. `page` ist der Satzspiegel in CSS-Pixeln. Der Baum muss im Dokument stehen (Maße). */
export function fitDiagramsToPages(host: HTMLElement, page: { width: number; height: number }): PrintDiagramResult {
  const result: PrintDiagramResult = { changed: 0, unreadable: [] };
  const diagrams = Array.from(host.querySelectorAll(".mermaid > svg"));
  if (diagrams.length === 0) return result;
  const hostWidth = innerWidth(host);
  for (const svg of diagrams) {
    const box = viewBoxOf(svg);
    const wrap = svg.parentElement;
    if (box === null || wrap === null) continue;
    // In einem Callout oder einer Liste ist weniger Platz als auf der Seite: dieselbe Einrückung gilt im Druck.
    const inset = Math.max(0, hostWidth - innerWidth(wrap));
    const width = page.width - inset;
    if (!(width > 0)) continue;
    const plan = planDiagramParts({ box, fontPx: smallestFont(svg), largestNode: largestNode(svg), page: { width, height: page.height } });
    if (plan.kind === "keep") {
      if (plan.wanted !== undefined) result.unreadable.push(plan.wanted);
      continue;
    }
    result.changed++;
    wrap.addClass(PRINT_DIAGRAM_SPLIT_CLASS);
    for (let c = wrap.closest(".callout"); c !== null; c = c.parentElement?.closest(".callout") ?? null) c.classList.add(PRINT_DIAGRAM_CALLOUT_CLASS);
    plan.parts.forEach((p, i) => {
      const cut = (["left", "right", "top", "bottom"] as const).filter((side) => p.cut[side]).map((side) => ` is-cut-${side}`).join("");
      const part = wrap.createDiv({ cls: PRINT_DIAGRAM_PART_CLASS });
      const frame = part.createDiv({ cls: `${PRINT_DIAGRAM_PART_CLASS}-frame${cut}` });
      const copy = svg.cloneNode(true) as Element;
      copy.setAttribute("viewBox", [p.x, p.y, p.w, p.h].join(" "));
      copy.setAttribute("width", String(p.width));
      copy.setAttribute("height", String(p.height));
      frame.appendChild(copy);
      if (plan.parts.length > 1) part.createDiv({ cls: `${PRINT_DIAGRAM_PART_CLASS}-count`, text: `${String(i + 1)}/${String(plan.parts.length)}` });
    });
    svg.remove();
  }
  return result;
}
