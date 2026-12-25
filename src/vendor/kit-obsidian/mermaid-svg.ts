// vendored from obsidian-kit@0.171.0, src/obsidian/mermaid-svg.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * `renderMermaidSvg`: eine Mermaid-Quelle zu einem SVG, das `checkSvg` besteht (ohne `foreignObject`, ohne `click`), über das `loadMermaid()` von Obsidian (Welle 40, kw40f, Teil B).
 * Für hypertext-exporter, svg-studio und den PDF-Vektorweg, die ein Diagramm als Vektor brauchen und es nicht selbst zeichnen wollen.
 *
 * ## Messbefund (Pilot `mermaid-svg`, Obsidian 1.16.2, gemessen 2026-12-25; 1.15.1 am 2026-12-02 mit demselben Ergebnis für die ersten dreizehn Typen)
 *
 * - **Obsidians eigene Zeichnung trägt kein `foreignObject`, solange keine Beschriftung eine Formel enthält**, weder im Standard noch wenn die Quelle `htmlLabels: true` verlangt (Anweisung `%%{init}%%` und Frontmatter `config:` beide gemessen: 0 `foreignObject`, `checkSvg` nimmt an).
 *   Zweiundzwanzig Diagrammtypen (Flussdiagramm, Sequenz, Klassen, Zustand, ER, Gantt, Mindmap, Torte, Journey, Timeline, gitGraph, Quadrant, C4, xychart, sankey, block, packet, requirement, kanban, architecture, radar, treemap) bestehen den Wächter unverändert. Eine eigene Einstellung `htmlLabels: false` ist deshalb nicht nötig, und
 *   Mermaids globale Konfiguration wird nie verstellt (`mermaid.initialize` wird nicht gerufen): die Darstellung aller anderen Notizen bleibt, wie sie ist (Konfiguration und eine Notiz vorher und nachher gleich gemessen).
 *   Frühere Obsidian-Versionen (1.12.4 zeichnete laut Task hypertext-exporter mit `foreignObject`) liegen unter dem Floor und sind nicht Gegenstand.
 * - **Eine Formel (`$$x^2$$`) in einer Beschriftung zeichnet Obsidian als HTML in ein `foreignObject`**; das Ergebnis ist `rejected` (gemessen im Knoten und an der Kante eines Flussdiagramms, in Sequenz, Klasse und Zustand: 5 von 5).
 *   Der Wächter bleibt dabei streng; die Verbraucher lassen den Code stehen.
 * - **Was der Wächter sonst an der rohen Zeichnung ablehnt, ist `click`:** `click A "https://…"` erzeugt `<a>` (Befunde `forbidden-element:a`, `external-reference:a`). Genau dafür steht der Baustein.
 *
 * ## Was er tut
 *
 * - **`click`-Zeilen fallen vor dem Rendern** und werden gezählt (`strippedClicks`); der Kit-Vertrag von `svg-guard` bleibt, wie er ist.
 * - **Das Ergebnis geht durch `checkSvg`.** Ein SVG, das der Wächter ablehnt (etwa nach einem Mermaid-Update, das `foreignObject` zurückbringt), kommt als `rejected` mit den Befunden zurück, nie still als „ok“; ein SVG, das ihn besteht, kommt als **Text des
 *   geprüften Baums** (nicht der Text, den Mermaid lieferte) zurück, samt `cost`. Weiter geht es mit `rasterizeSvg` (PNG, Pilot: 21 der 22 Typen ergeben ein PNG mit Inhalt, `architecture` liegt über der Kostengrenze: `too-costly`) oder dem Einsetzen des Baums.
 * - **Fehler als Wert, nie ein Wurf:** leere Quelle, kein Mermaid zu haben (`unavailable`), ein Zeichenfehler oder eine Frist (`timeoutMs`, Standard 15 000) sind `render-failed`; ein Rest im DOM (`#d<id>`) wird entfernt (gemessen: 0 Reste nach einem Syntaxfehler).
 *
 * ## Grenzen
 *
 * - Die `id`s im Ergebnis sind die von Mermaid (`okit-mermaid-N-…`); eine eigene `id`-Vergabe nach dem Vertrag des Verbrauchers (svg-studio `assignMissingIds`) liegt dort.
 * - Er braucht `loadMermaid()` aus der Obsidian-API (Floor 1.15.1).
 * - Das Layout misst Mermaid im DOM der laufenden App (`getBBox`): der Baustein läuft nur dort, nicht im Node-Test (dort über `ports.loadMermaid`).
 */

import { loadMermaid } from "obsidian";
import { errorMessage } from "../kit/error-message";
import { checkSvg, type SvgGuardOptions, type SvgGuardResult, type SvgProblem } from "../kit/svg-guard";

/** Was von Mermaids Umfang gebraucht wird. */
export interface MermaidLike { render(id: string, text: string): Promise<{ svg: string }> }

export interface MermaidSvgOptions {
  /** Weitere Grenzen für `checkSvg`. */
  guard?: SvgGuardOptions;
  /** Frist des Zeichnens in Millisekunden. Standard 15 000. */
  timeoutMs?: number;
}

export interface MermaidSvgPorts {
  /** Voreinstellung `loadMermaid()` aus `obsidian`. */
  loadMermaid?: () => Promise<MermaidLike>;
  /** Voreinstellung `checkSvg`. */
  check?: (text: string, options?: SvgGuardOptions) => SvgGuardResult;
  /** Der geprüfte Baum als Text. Voreinstellung `XMLSerializer`. */
  serialize?: (svg: SVGSVGElement) => string;
  /** Räumt, was ein abgebrochenes Zeichnen im DOM liegen ließ (`#d<id>`). Voreinstellung: entfernt es aus dem aktiven Dokument. */
  cleanup?: (id: string) => void;
  /** Eine Folge-Nummer für die `id`. Voreinstellung: ein Zähler des Moduls. */
  nextId?: () => number;
  /** Die Uhr der Frist. Voreinstellung `window` (Store-Regel `prefer-window-timers`); ein Test gibt eine eigene hinein. */
  clock?: { setTimeout(fn: () => void, ms: number): number; clearTimeout(handle: number): void };
}

export type MermaidSvgErrorKind = "empty-source" | "unavailable" | "render-failed" | "rejected";

export interface MermaidSvgError {
  ok: false;
  kind: MermaidSvgErrorKind;
  detail: string;
  /** Nur bei `rejected`: die Befunde von `checkSvg`. */
  problems?: SvgProblem[];
}

export interface MermaidSvgOk {
  ok: true;
  /** Der geprüfte Baum als SVG-Text; besteht `checkSvg` ein zweites Mal. */
  svg: string;
  /** Die geschätzten Zeichenkosten (siehe `SVG_RENDER_COST`). */
  cost: number;
  /** Die `id`, die Mermaid dem Diagramm gab. */
  id: string;
  /** Wie viele `click`-Zeilen vor dem Zeichnen entfielen. */
  strippedClicks: number;
}

export type MermaidSvgResult = MermaidSvgOk | MermaidSvgError;

/** `click`-Zeilen entfernen (Mermaid-Syntax: eine Zeile, die mit `click` und einem Leerzeichen beginnt, eingerückt oder nicht). */
export function prepareMermaidSource(source: string): { text: string; strippedClicks: number } {
  let stripped = 0;
  const kept = source.replace(/\r\n?/g, "\n").split("\n").filter((line) => {
    if (/^\s*click\s/i.test(line)) { stripped++; return false; }
    return true;
  });
  return { text: kept.join("\n").replace(/\s+$/, "") + "\n", strippedClicks: stripped };
}

let counter = 0;
const defaultNextId = (): number => ++counter;
const defaultSerialize = (svg: SVGSVGElement): string => new XMLSerializer().serializeToString(svg);
const defaultCleanup = (id: string): void => {
  if (typeof activeDocument === "undefined") return;
  activeDocument.getElementById("d" + id)?.remove();
  activeDocument.getElementById(id)?.remove();
};

const fail = (kind: MermaidSvgErrorKind, detail: string, problems?: SvgProblem[]): MermaidSvgError => (problems ? { ok: false, kind, detail, problems } : { ok: false, kind, detail });

/** Mermaid-Quelle zu einem SVG, das `checkSvg` besteht. Siehe Kopf. Wirft nie. */
export async function renderMermaidSvg(source: string, opts: MermaidSvgOptions = {}, ports: MermaidSvgPorts = {}): Promise<MermaidSvgResult> {
  try { return await render(source, opts, ports); }
  catch (e) { return fail("render-failed", `unexpected failure while drawing the diagram: ${errorMessage(e)}`); }
}

async function render(source: string, opts: MermaidSvgOptions, ports: MermaidSvgPorts): Promise<MermaidSvgResult> {
  if (typeof source !== "string" || source.trim() === "") return fail("empty-source", "the Mermaid source is empty or not a text");
  let mermaid: MermaidLike;
  try {
    mermaid = await (ports.loadMermaid ?? (loadMermaid as () => Promise<MermaidLike>))();
    if (!mermaid || typeof mermaid.render !== "function") return fail("unavailable", "loadMermaid() returned no renderer");
  } catch (e) {
    return fail("unavailable", `loadMermaid() failed: ${errorMessage(e)}`);
  }
  const prepared = prepareMermaidSource(source);
  const id = `okit-mermaid-${(ports.nextId ?? defaultNextId)()}`;
  let svgText: string;
  try {
    const frist = opts.timeoutMs ?? 15_000;
    let timer: number | undefined;
    const clock = ports.clock ?? window;
    const timeout = new Promise<never>((_, reject) => { timer = clock.setTimeout(() => reject(new Error(`Mermaid did not finish within ${frist} ms`)), frist); });
    try { svgText = (await Promise.race([mermaid.render(id, prepared.text), timeout])).svg; }
    finally { if (timer !== undefined) clock.clearTimeout(timer); }
  } catch (e) {
    (ports.cleanup ?? defaultCleanup)(id);
    return fail("render-failed", `Mermaid could not draw the diagram: ${errorMessage(e)}`);
  }
  (ports.cleanup ?? defaultCleanup)(id);
  const checked = (ports.check ?? checkSvg)(svgText, opts.guard);
  if (!checked.ok) {
    const codes = [...new Set(checked.problems.map((p) => p.code))];
    return fail("rejected", `checkSvg refused the Mermaid SVG: ${codes.join(", ")}`, checked.problems);
  }
  return { ok: true, svg: (ports.serialize ?? defaultSerialize)(checked.svg), cost: checked.cost, id, strippedClicks: prepared.strippedClicks };
}
