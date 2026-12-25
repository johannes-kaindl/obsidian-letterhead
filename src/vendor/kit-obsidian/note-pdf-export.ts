// vendored from obsidian-kit@0.171.0, src/obsidian/note-pdf-export.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Notiz als PDF, Verdrahtung mit Obsidian (Welle 40, Umzugs-Pilot obsidian-paperize; gehoben aus obsidian-paperize@0.6.2 `src/obsidian/export-desktop.ts` und `main.ts` `renderVector`, `decodeImage`).
//
// Zwei Wege, ein Ergebnis in Bytes; Ablauf, Ausgabeziel, Fortschritt und Texte gehören dem Verbraucher:
//   - `renderDesktopNotePdf`: die Notiz in Obsidians Renderer zeichnen, CSS einsammeln, in einem unsichtbaren `<webview>` drucken (`print-to-pdf`). Echte Vektor-PDF im Stil des Themes (Profile Papier und Bildschirm).
//   - `renderVectorNotePdf`: die Notiz in die pure Engine (`dom-to-ir`, `renderPdf`) geben: iPhone, iPad und Rückfall am Desktop. Nur Standardschriften (Core 14), nicht Unterstütztes wird ein Platzhalter und gezählt.
// Der Haltepunkt `checkpoint` ist async (der des Kits, `export-progress`): er gibt die Oberfläche frei und wirft `ExportCancelled`, wenn der Nutzer abgebrochen hat.
//
// Vertrag zum Inhalt (Welle 47): hinein geht nur Notiztext des Nutzers (`body` und `title` aus der Datei, die er exportiert), **nie Modelltext** und keine fremde Quelle. Beide Wege zeichnen mit
// `MarkdownRenderer.render` ohne Wächter (`renderMarkdownGuarded`, `neutralizeModelMarkdown`): entfernte Bilder und Einbettungen lädt Obsidian dabei wie in der Leseansicht. Wer Modelltext als PDF braucht,
// neutralisiert ihn vorher und trägt sich in `tests/note-pdf-export-aufrufer.test.ts` ein; der Test nennt die geprüften Aufrufer und wird bei jedem neuen rot.
//
// Unterschiede zum Träger, mit Grund:
//  1. Der Desktop-Weg rendert über `withRenderedNote` (`render-note`) statt mit eigenem Host: Frist, Mermaid-Wartezeit und die Ruhe-Regel (Dataview, Bases) kommen von dort, die Befunde (`render-timeout`, `mermaid-missing`,
//     `not-settled`) gehen als Warnung in die Konsole wie beim Träger. Der Host trägt `okit-render-note-host` (CSS: `RENDER_NOTE_CSS`) und liegt im Sichtbereich statt bei `left: -10000px`; der Export wartet mindestens
//     `RENDER_NOTE_SETTLE_QUIET_MS` (250 ms) auf Ruhe. Ein verstecktes Fenster zeichnet nicht (`window-hidden`): der Desktop-Weg meldet das als Wurf, der Verbraucher fällt auf den Vektor-Weg zurück.
//  2. `withTimeout` ist das von code-kit (Union-Ergebnis, `timedOut`), nicht die eigene Fassung des Trägers (`T | null`).
//  3. Die Vault-Quelle eines `<img>` löst `resolveLinkTarget` auf (Prozent-Kodierung, `./`, Umlaut-Kandidaten), nicht ein eigenes `decodeURIComponent` plus `getFirstLinkpathDest`.
//  4. Klassen heißen `okit-note-pdf-…` statt `paperize-…` (`NOTE_PDF_CSS` ist die eine Zeile, die der Verbraucher in seine `styles.css` kopiert).
import { MarkdownRenderer, Component, requestUrl, type App, type TFile } from "obsidian";
import { withTimeout } from "../kit/timeout";
import { bytesToBase64, mimeForExtension } from "../kit/data-url";
import { countFences } from "../kit/fences";
import { collectDocumentCss } from "../kit/collect-css";
import { buildPrintDocument, supportsPageMarginBoxes } from "../kit/print-document";
import { PRINT_PAGE_CLASS } from "../kit/print-css";
import { imageMime, imageSourceKind } from "../kit/image-source";
import { domToIrSync, resolveImages, type PdfPlaceholders } from "../kit/pdf/dom-to-ir";
import { codeLinesToLeave, drawWithCode, extractCodeBlocks, parseCodePlaceholder, settlePlaceholders, type Drawn } from "../kit/pdf/code-blocks";
import { imageToJpeg } from "../kit/pdf/image";
import { renderPdf } from "../kit/pdf";
import { countDroppedChars } from "../kit/pdf/dropped-chars";
import type { Block } from "../kit/pdf/ir";
import {
  NOTE_PDF_BREAK_CLASS, buildMetadataEntries, desktopExtraCss, diagramPagePx, leadingH1, printBackgroundFor, profileBodyClass, renderWidthPx, settingsToLayoutOptions,
  type DesktopPageSettings, type DesktopProfile, type DesktopThemeLayer, type NotePdfSettings, type PageColors,
} from "../kit/pdf/note-export-core";
import type { LayoutOptions } from "../kit/pdf/options";
import { realClock } from "./clock";
import { inlineImages } from "./inline-images";
import { fitDiagramsToPages } from "./print-diagrams";
import { loadExternalLinkIcon } from "./external-link-icon";
import { resolveLinkTarget } from "./resolve-link";
import { renderMermaidSvg } from "./mermaid-svg";
import { rasterizeSvg } from "./rasterize-svg";
import { parseViewBoxSize } from "../kit/svg-size";
import { withRenderedNote, type RenderNoteFinding } from "./render-note";
import type { printHtmlToPdf } from "./print-to-pdf";

export const NOTE_PDF_IMAGE_TIMEOUT_MS = 15000;
export const NOTE_PDF_RENDER_TIMEOUT_MS = 10000;
/** Keine Skripte, keine Frames; Stile und Bilder nur inline, als data: oder https. */
export const NOTE_PDF_PRINT_CSP = "default-src 'none'; style-src 'unsafe-inline' https:; font-src data: https:; img-src data: https:";

/** Ein Probe-Element, aus dem die ausgeschriebenen Seitenfarben gelesen werden. Der Verbraucher kopiert die Zeile wortgleich in seine `styles.css` (das Kit injiziert kein CSS). Nur Theme-Variablen. */
export const NOTE_PDF_PROBE_CLASS = "okit-note-pdf-probe";
export const NOTE_PDF_CSS: string = `
.okit-note-pdf-probe { background-color: var(--background-primary); color: var(--text-muted); }
`;

/** Haltepunkt des Aufrufers: wirft `ExportCancelled`, wenn abgebrochen wurde (der des Kits, `startExportProgress().checkpoint`). */
export type NotePdfCheckpoint = () => Promise<void>;

/** Befunde des Renderers, die den Export nicht verhindern; der Verbraucher meldet sie, wie er will. Standard: Konsole. */
export type NotePdfWarn = (message: string, detail?: unknown) => void;
const consoleWarn: NotePdfWarn = (message, detail) => { console.warn(message, detail); };

/** Ein gewähltes Theme für den Desktop-Druck (gebaut von `note-pdf-theme`). */
export interface DesktopNotePdfTheme extends DesktopThemeLayer {
  /** Text des aktiven Obsidian-Themes: sein Stilblatt fällt aus dem gesammelten CSS, weil ein anderes Theme gewählt ist. */
  dropActiveCss?: string;
  /** CSS des gewählten Themes; steht hinter dem gesammelten, vor dem Seiten-CSS. */
  css?: string;
  /** Seitenfarben statt der im Fenster gelesenen. */
  pageColors?: PageColors;
}

const sheetSource = (text: string): string => text.replace(/\r\n?/g, "\n").trim();

/** Die Stilblätter des Dokuments ohne das, dessen `<style>`-Text genau `css` ist; `dropped` zählt, wie viele wegfielen. */
export function styleSheetsWithout(doc: Document, css: string): { styleSheets: CSSStyleSheet[]; dropped: number } {
  const all = Array.from(doc.styleSheets);
  const wanted = sheetSource(css);
  const styleSheets = all.filter((sheet) => sheetSource(sheet.ownerNode?.textContent ?? "") !== wanted);
  return { styleSheets, dropped: all.length - styleSheets.length };
}

export interface DesktopNotePdfInput {
  app: App;
  file: TFile;
  /** Der Text ohne Frontmatter-Block. */
  body: string;
  title: string;
  profile: DesktopProfile;
  settings: NotePdfSettings;
  dateStr: string;
  checkpoint: NotePdfCheckpoint;
  print: typeof printHtmlToPdf;
  warn?: NotePdfWarn;
  /** Wie viele Bilder sich nicht laden ließen und im PDF als kaputtes Bild stehen; gerufen nur ab eins, vor dem Druck. `warn` nennt jedes einzeln (für die Konsole). */
  onMissingImages?: (count: number) => void;
  theme?: DesktopNotePdfTheme;
}

export function desktopPageSettings(s: NotePdfSettings, title: string, dateStr: string): DesktopPageSettings {
  return {
    pageSize: s.pageSize,
    marginMm: s.marginMm,
    pageNumbers: s.pageNumbers,
    footer: s.runningHeaderFooter ? { left: title, right: dateStr } : null,
    imageMaxWidthPct: s.imageMaxWidthPct,
    keepTablesTogether: s.keepTablesTogether,
    repeatTableHeader: s.repeatTableHeader,
    keepImagesTogether: s.keepImagesTogether,
    keepCodeTogether: s.keepCodeTogether,
    headingKeepWithLines: s.headingKeepWithLines,
  };
}

function isClear(color: string): boolean {
  const c = color.trim().toLowerCase();
  return c === "" || c === "transparent" || /^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(c);
}

/** Liest zwei ausgeschriebene Farben für `@page` aus einem Probe-Element (dort wirken keine Variablen). */
function probeColors(host: HTMLElement): PageColors {
  const probe = host.createDiv({ cls: NOTE_PDF_PROBE_CLASS });
  try {
    const cs = activeWindow.getComputedStyle(probe);
    return {
      background: isClear(cs.backgroundColor) ? null : cs.backgroundColor,
      muted: isClear(cs.color) ? null : cs.color,
    };
  } finally {
    probe.remove();
  }
}

async function inlineFontUrl(url: string): Promise<string | null> {
  try {
    const r = await withTimeout(activeWindow.fetch(url), NOTE_PDF_IMAGE_TIMEOUT_MS, realClock);
    if (r.timedOut || !r.value.ok) return null;
    const ext = /\.(woff2?|ttf|otf)(?:[?#].*)?$/i.exec(url)?.[1] ?? "";
    const mime = mimeForExtension(ext) ?? "application/octet-stream";
    return `data:${mime};base64,${bytesToBase64(new Uint8Array(await r.value.arrayBuffer()))}`;
  } catch { return null; }
}

function addTitleAndMetadata(host: HTMLElement, input: DesktopNotePdfInput): void {
  const { settings, body, title, app, file } = input;
  const top: HTMLElement[] = [];
  if (settings.showTitle && leadingH1(body) === null) top.push(createEl("h1", { text: title, cls: "okit-note-pdf-title" }));
  if (settings.showFrontmatter) {
    const entries = buildMetadataEntries(app.metadataCache.getFileCache(file)?.frontmatter);
    if (entries.length) {
      const table = createEl("table", { cls: "okit-note-pdf-meta" });
      for (const e of entries) {
        const tr = table.createEl("tr");
        tr.createEl("th", { text: e.key });
        tr.createEl("td", { text: e.value });
      }
      top.push(table);
    }
  }
  host.prepend(...top);
}

function markPageBreaks(host: HTMLElement, marker: string): void {
  if (!marker) return;
  for (const p of Array.from(host.querySelectorAll("p"))) {
    if ((p.textContent ?? "").trim() === marker) p.replaceWith(createDiv({ cls: NOTE_PDF_BREAK_CLASS }));
  }
}

function describeFinding(f: RenderNoteFinding): string | null {
  switch (f.kind) {
    case "render-timeout": return `render did not return within ${String(f.ms)} ms; the tree is incomplete`;
    case "render-failed": return `render failed: ${f.message}`;
    case "mermaid-missing": return `${String(f.expected - f.drawn)} Mermaid diagram(s) not drawn in time`;
    case "not-settled": return `the note was still changing after ${String(f.ms)} ms (${String(f.placeholders)} placeholder(s))`;
    default: return null;
  }
}

/** Der Desktop-Druckweg. Wirft, wenn der Renderer das Fenster nicht zeichnen darf (`window-hidden`); der Verbraucher fällt dann auf `renderVectorNotePdf` zurück. */
export async function renderDesktopNotePdf(input: DesktopNotePdfInput): Promise<Uint8Array> {
  const { app, file, body, profile, settings, checkpoint } = input;
  const warn = input.warn ?? consoleWarn;
  const page = desktopPageSettings(settings, input.title, input.dateStr);
  // Ohne extractCodeBlocks: Mermaid und fremde Prozessoren sollen zeichnen dürfen.
  const mermaidCount = countFences(body, "mermaid");
  return withRenderedNote(
    { app, markdown: body, sourcePath: file.path, widthPx: renderWidthPx(page), renderTimeoutMs: NOTE_PDF_RENDER_TIMEOUT_MS, expectedMermaid: mermaidCount },
    async ({ root: host, findings }) => {
      if (findings.some((f) => f.kind === "window-hidden")) throw new Error("Obsidian window is hidden; the note cannot be drawn");
      for (const f of findings) { const m = describeFinding(f); if (m !== null) warn(`note-pdf-export: ${m}`, f); }
      await checkpoint();
      addTitleAndMetadata(host, input);
      markPageBreaks(host, settings.pageBreakMarker);
      for (const n of fitDiagramsToPages(host, diagramPagePx(page)).unreadable) warn(`note-pdf-export: a diagram would need ${String(n)} pieces to be readable on paper; it is printed as drawn`);
      // Der Gast hat kein app://-Origin: Bilder gehen als data:-URL hinein (Kit-Baustein `inlineImages`, 15 s je Bild), was scheitert, bleibt stehen.
      const images = await inlineImages(host, { timeoutMs: NOTE_PDF_IMAGE_TIMEOUT_MS, onFail: (src, e) => { warn(`note-pdf-export: image not inlined ${src}`, e); } });
      if (images.failed.length > 0) input.onMissingImages?.(images.failed.length);
      const theme = input.theme ?? {};
      // Was ein gewähltes Theme nicht wörtlich nennt, kommt für die Seitenzahl aus dem laufenden Dokument; ohne Farbe stünde sie schwarz auf dunklem Grund.
      const probed = probeColors(host);
      const colors = theme.pageColors ? { background: theme.pageColors.background, muted: theme.pageColors.muted ?? probed.muted } : probed;
      let source: Parameters<typeof collectDocumentCss>[0] = activeDocument;
      if (theme.dropActiveCss) {
        const without = styleSheetsWithout(activeDocument, theme.dropActiveCss);
        if (without.dropped === 0) warn("note-pdf-export: the style sheet of the active theme was not found; the chosen theme is laid over it");
        source = without;
      }
      const collected = await collectDocumentCss(source, { inlineUrl: inlineFontUrl });
      const css = theme.css ? `${collected.css}\n${theme.css}` : collected.css;
      const linkIcon = await loadExternalLinkIcon({ timeoutMs: NOTE_PDF_IMAGE_TIMEOUT_MS });
      await checkpoint();

      const marginBoxes = supportsPageMarginBoxes(activeWindow.navigator.userAgent);
      const html = buildPrintDocument({
        css,
        extraCss: desktopExtraCss(profile, page, colors, marginBoxes, linkIcon, theme),
        htmlClass: activeDocument.documentElement.className,
        bodyClass: profileBodyClass(profile, activeDocument.body.className),
        bodyStyle: activeDocument.body.getAttribute("style") ?? "",
        lang: activeDocument.documentElement.lang || "en",
        contentHtml: `<div class="${PRINT_PAGE_CLASS}"><div class="markdown-preview-view markdown-rendered">${host.innerHTML}</div></div>`,
        csp: NOTE_PDF_PRINT_CSP,
      });
      await checkpoint();
      const bytes = await input.print(activeDocument, html, { pageSize: settings.pageSize, printBackground: printBackgroundFor(profile) });
      await checkpoint();
      return bytes;
    },
  );
}

export interface VectorNotePdfInput {
  app: App;
  file: TFile;
  body: string;
  title: string;
  settings: NotePdfSettings;
  dateStr: string;
  checkpoint: NotePdfCheckpoint;
  /** Die Platzhalter stehen IM PDF und folgen der Oberflächensprache; die Engine hat kein i18n, also reicht der Verbraucher die Texte durch. */
  placeholders: PdfPlaceholders;
  warn?: NotePdfWarn;
  /** Farben eines gewählten Themes (gebaut von `note-pdf-theme`). */
  theme?: { colors?: Partial<LayoutOptions["colors"]>; calloutColors?: Record<string, string> };
}

/** Marke für herausgezogene Codeblöcke (kein Text, den eine Notiz trägt). */
const CODE_PREFIX = "OKITNOTEPDFCODE";

/** Ein `<img src>` (app://, data:, https: oder Vault-relativ) als JPEG-Bytes. Ein hängendes Laden (offline, toter Host) blockiert den Export nicht: nach `NOTE_PDF_IMAGE_TIMEOUT_MS` kommt `null`, der Aufrufer schreibt den Platzhalter. */
export async function decodeNoteImage(app: App, src: string, file: TFile, warn: NotePdfWarn = consoleWarn): Promise<{ data: Uint8Array; wPx: number; hPx: number } | null> {
  try {
    const kind = imageSourceKind(src);
    let url = src;
    let revoke: string | null = null;
    if (kind === "vault") {
      const hit = resolveLinkTarget(app, src, file.path);
      if (hit.ok) url = app.vault.getResourcePath(hit.file);
    } else if (kind === "remote") {
      // Ein Remote-`<img>` verfärbt das Canvas (kein CORS): die Bytes über `requestUrl` holen und `imageToJpeg` eine gleich-ursprüngliche Blob-URL geben.
      const r = await withTimeout(requestUrl({ url: src, throw: false }), NOTE_PDF_IMAGE_TIMEOUT_MS, realClock);
      if (r.timedOut) return null;
      const res = r.value;
      if (res.status < 200 || res.status >= 300) return null;
      const bytes = new Uint8Array(res.arrayBuffer);
      url = URL.createObjectURL(new Blob([bytes], { type: imageMime(res.headers["content-type"] ?? "", bytes, src) }));
      revoke = url;
    }
    try {
      const r = await withTimeout(imageToJpeg(url, () => createEl("canvas"), 1600), NOTE_PDF_IMAGE_TIMEOUT_MS, realClock);
      return r.timedOut ? null : r.value;
    } finally {
      if (revoke) URL.revokeObjectURL(revoke);
    }
  } catch (e) { warn("note-pdf-export: image decode failed", e); return null; }
}

const MERMAID_MAX_WIDTH_PX = 2000;

/** Ein Mermaid-Diagramm als JPEG, doppelt so fein wie seine Eigengröße (für zu teure Zeichnungen einfach); `null`, wenn Zeichnen oder Rastern scheitert. */
async function mermaidImage(source: string, warn: NotePdfWarn): Promise<Extract<Block, { type: "image" }> | null> {
  // Helles Grundthema: das Bild steht auf weißem Papier, ein dunkles Fenster lieferte sonst helle Schrift. Eine eigene Angabe der Quelle (`%%{init}%%`, Frontmatter) bleibt.
  const themed = /^\s*(---|%%\{)/.test(source) ? source : `%%{init: {"theme": "default"}}%%\n${source}`;
  const drawn = await renderMermaidSvg(themed);
  if (!drawn.ok) { warn(`note-pdf-export: mermaid diagram not drawn (${drawn.kind}: ${drawn.detail})`, drawn); return null; }
  const box = parseViewBoxSize(/viewBox="([^"]+)"/.exec(drawn.svg)?.[1]);
  if (!box) { warn("note-pdf-export: mermaid diagram has no viewBox", drawn.id); return null; }
  for (const scale of [2, 1]) {
    const width = Math.max(1, Math.round(Math.min(box.w * scale, MERMAID_MAX_WIDTH_PX)));
    const height = Math.max(1, Math.round((width * box.h) / box.w));
    const r = await rasterizeSvg(drawn.svg, { format: "jpeg", quality: 0.92, width, height });
    if (r.ok) return { type: "image", data: r.bytes, wPx: r.width, hPx: r.height, widthPx: Math.max(1, Math.round(box.w)), alt: "Mermaid" };
    if (r.kind !== "too-costly" || scale === 1) { warn(`note-pdf-export: mermaid diagram not rasterized (${r.kind}: ${r.detail})`, r); return null; }
  }
  return null;
}

/** Ersetzt die Codeblöcke der Sprache `mermaid` (auch in Zitat, Callout und Liste) durch ihr gezeichnetes Bild; was nicht gelingt, bleibt Codekasten. Ein JPEG nur, wenn das Ergebnis auf dieser Plattform lesbar ist. */
export async function drawNoteMermaid(blocks: Block[], checkpoint: NotePdfCheckpoint, warn: NotePdfWarn = consoleWarn): Promise<Block[]> {
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.type === "code" && b.lang === "mermaid") {
      await checkpoint();
      out.push((await mermaidImage(b.text, warn)) ?? b);
    } else if (b.type === "blockquote" || b.type === "callout") out.push({ ...b, blocks: await drawNoteMermaid(b.blocks, checkpoint, warn) });
    else if (b.type === "list") {
      const items = [];
      for (const it of b.items) items.push(it.children ? { inlines: it.inlines, children: await drawNoteMermaid(it.children, checkpoint, warn) } : it);
      out.push({ ...b, items });
    } else out.push(b);
  }
  return out;
}

export interface NoteBlocksInput {
  app: App;
  markdown: string;
  sourcePath: string;
  /** Anfang der Platzhalter-Wörter, nur Buchstaben; ein Wort, das in keiner Notiz steht. */
  prefix: string;
  timeoutMs: number;
  decode: (src: string) => Promise<{ data: Uint8Array; wPx: number; hPx: number } | null>;
  pageBreakMarker?: string;
  placeholders?: PdfPlaceholders;
  checkpoint?: NotePdfCheckpoint;
  /** Bekommt den Befund, wenn das Zeichnen nicht fertig wurde. */
  warn?: NotePdfWarn;
}

/** Markdown → abgehängter DOM mit Obsidians eigenem Parser → Blöcke der PDF-Engine, die Bilder geladen. `unsupported` zählt die Elemente, die als Platzhalter dastehen. */
export async function drawNoteBlocks(input: NoteBlocksInput): Promise<{ blocks: Block[]; unsupported: number }> {
  const { app, markdown: body, sourcePath, prefix, placeholders } = input;
  const checkpoint = input.checkpoint ?? ((): Promise<void> => Promise.resolve());
  return drawWithCode(async (leave, last): Promise<Drawn<{ blocks: Block[]; unsupported: number }>> => {
    const holder = createDiv();
    const comp = new Component();
    try {
      // Fenced Code VOR dem Rendern herausziehen: `MarkdownRenderer` ruft jeden Nachbearbeiter, auch den anderer Plugins; ein Codeblock-Prozessor (etwa json_viewer auf ```json) ersetzt das `<pre>` durch sein eigenes DOM,
      // und der Code wäre daraus nicht wiederzugewinnen. Der letzte Versuch nimmt nichts heraus: lieber ein Block, den ein anderes Plugin gezeichnet hat, als fehlender Text.
      const { markdown, codes, spans } = last ? { markdown: body, codes: [], spans: [] } : extractCodeBlocks(body, prefix, leave);
      // `render()` kehrt erst zurück, wenn jede Einbettung fertig ist: ein Remote-Bild auf einem Host, der nie antwortet, hielte den Export ewig. Nach der Frist gilt der bisherige DOM; das noch ladende `<img>` fällt
      // durch in `decode` (eigene Frist → Platzhalter).
      const rendered = await withTimeout(MarkdownRenderer.render(app, markdown, holder, sourcePath, comp), input.timeoutMs, realClock);
      if (rendered.timedOut) {
        // Derselbe Befund wie auf dem Desktop-Weg (`withRenderedNote`), damit der Verbraucher beide gleich behandelt.
        const finding: RenderNoteFinding = { kind: "render-timeout", ms: input.timeoutMs };
        input.warn?.(`note-pdf-export: ${String(describeFinding(finding))}`, finding);
      } else if (codes.length > 0) {
        // Ein unfertiger Baum sagt nichts über einen fehlenden Platzhalter.
        const missing = codeLinesToLeave(spans, settlePlaceholders(holder, prefix));
        if (missing.length > 0) return { leave: missing };
      }
      await checkpoint();
      const extracted = domToIrSync(holder, { pageBreakMarker: input.pageBreakMarker, codes, resolvePlaceholder: (t) => parseCodePlaceholder(t, prefix), placeholders });
      const resolved = await resolveImages(extracted.blocks, extracted.imageEls, input.decode, placeholders);
      return { done: { blocks: resolved.blocks, unsupported: extracted.unsupportedCount + resolved.unsupportedAdded } };
    } finally {
      comp.unload();
    }
  });
}

/** Der Vektor-Weg (Core-14-Engine): iPhone, iPad und Rückfall am Desktop. `unsupported` zählt die Elemente, die als Platzhalter im PDF stehen, `droppedChars` die Zeichen, die der Standardschrift fehlen und nirgends im PDF stehen. */
export async function renderVectorNotePdf(input: VectorNotePdfInput): Promise<{ bytes: Uint8Array; unsupported: number; droppedChars: number }> {
  const { app, file, body, title, settings, dateStr, checkpoint, placeholders } = input;
  const warn = input.warn ?? consoleWarn;
  const { blocks: drawn, unsupported: totalUnsupported } = await drawNoteBlocks({
    app, markdown: body, sourcePath: file.path, prefix: CODE_PREFIX, timeoutMs: NOTE_PDF_RENDER_TIMEOUT_MS, pageBreakMarker: settings.pageBreakMarker, placeholders, checkpoint, warn,
    decode: (src) => decodeNoteImage(app, src, file, warn),
  });

  await checkpoint();
  // Trägt die Notiz ihren Titel schon als eigene H1, wird er oben NICHT noch einmal gedruckt.
  const options = settingsToLayoutOptions(settings, title, dateStr, leadingH1(body) !== null);
  if (input.theme?.colors) options.colors = { ...options.colors, ...input.theme.colors };
  if (input.theme?.calloutColors) options.callout = { colors: input.theme.calloutColors };

  // Frontmatter als saubere Metadaten-Liste oben (nach dem Titel).
  const blocks: Block[] = await drawNoteMermaid(drawn, checkpoint, warn);
  if (settings.showFrontmatter) {
    const entries = buildMetadataEntries(app.metadataCache.getFileCache(file)?.frontmatter);
    if (entries.length) blocks.unshift({ type: "metadata", entries });
  }
  const hf = options.frame.runningHeaderFooter;
  const printed = [options.frame.title, hf?.left, hf?.center, hf?.right].filter((t): t is string => !!t);
  return { bytes: renderPdf(blocks, options), unsupported: totalUnsupported, droppedChars: countDroppedChars(blocks, [...new Set(printed)]) };
}
