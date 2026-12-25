// vendored from obsidian-kit@0.171.0, src/pure/pdf/note-export-core.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Notiz als PDF, reiner Teil (Welle 40, Umzugs-Pilot obsidian-paperize; gehoben aus obsidian-paperize@0.6.2 `src/core/desktop-print.ts`, `prepare.ts`, `frontmatter.ts`, `filename.ts`).
//
// Was hier steht, gilt für jeden Exporter, der eine Notiz als PDF druckt: die zwei Profile des Desktop-Wegs (Papier, wie in Obsidian), das CSS nach dem gesammelten Theme-CSS (Rücksetzung, Profil, Pfeilsymbol,
// Paginierung, `@page`), der Titel einer Notiz (erste H1, sonst der Dateiname), der Metadaten-Block aus dem Frontmatter und das Dateiname-Schema mit `{version}`. Die Verdrahtung mit Obsidian steht in
// `src/obsidian/note-pdf-export.ts`; kein `obsidian`-Import hier (PROF-OBS-03/04). Gehört ins Kit und nicht nach code-kit, weil das CSS die Klassen von `print-css` und Obsidians Renderer (`.callout`, `.mermaid`)
// kennt und der Frontmatter-Teil Obsidians Systemfelder.
//
// Unterschiede zum Träger, mit Grund:
//  1. `stripFrontmatter` ist `splitFrontmatter(text).body` (`pure/frontmatter`), keine eigene Regex mehr. Das Verhalten folgt damit Obsidians `getFrontMatterInfo`: ein leerer Block (`---` auf `---`) ist ein Block, ein BOM
//     vor dem Zaun ergibt keinen (die Regex des Trägers nahm `U+FEFF (BOM) optional` an und schnitt den Block ab, Obsidian zeigt ihn als Text). Die Änderung ist gewollt (Angleichen, nicht Drift).
//  2. Das Dateiname-Schema trägt `lastResort` als Parameter statt `t('file.fallbackName')` (kein i18n in der reinen Schicht).
//  3. Die Umbruch-Klasse heißt `okit-note-pdf-break` statt `paperize-break` (kein Pluginname im Kit).
import { pageCss } from "../print-document";
import { buildFilename as fillTemplate } from "../filename-template";
import { toPrintValues, type PrintMode } from "../print-profile";
import { parseCssColor } from "../css-color";
import { mapThemeValues } from "../theme-roles";
import { PRINT_PAGE_CLASS, externalLinkIconCss, obsidianPrintResetCss, paperProfileCss } from "../print-css";
import { splitFrontmatter } from "../frontmatter";
import { DEFAULT_OPTIONS, type FontChoice, type LayoutOptions } from "./options";

/* ── Einstellungen des Exports ──────────────────────────────────────────── */

/** Die Einstellungen, die der Export liest (der Verbraucher trägt mehr: Ausgabeziel, Dateischema, Oberfläche). Eine Wahrheit für den Desktop-Weg und den Vektor-Weg. */
export interface NotePdfSettings extends Omit<DesktopPageSettings, "footer"> {
  fontChoice: FontChoice;
  baseSizePt: number;
  lineHeight: number;
  showFrontmatter: boolean;
  showTitle: boolean;
  runningHeaderFooter: boolean;
  /** Ein Absatz, der genau diesen Text trägt, erzwingt einen Seitenumbruch; leer = aus. */
  pageBreakMarker: string;
}

/** Die Einstellungen als Optionen der reinen PDF-Engine (Vektor-Weg).
 *
 *  `titleInBody` sagt, dass die Notiz ihren Titel schon als eigene H1 trägt: der gedruckte Titel entfällt dann, sonst steht dasselbe zweimal auf Seite eins (gemessen 2026-09-02 am Hero-Bild der README). Die laufende
 *  Fußzeile behält den Titel in jedem Fall: dort ist er eine Seitenmarke, keine Wiederholung. */
export function settingsToLayoutOptions(s: NotePdfSettings, title: string | null, dateStr?: string, titleInBody = false): LayoutOptions {
  return {
    page: { size: s.pageSize, marginMm: { top: s.marginMm, right: s.marginMm, bottom: s.marginMm, left: s.marginMm } },
    fonts: { body: s.fontChoice, baseSizePt: s.baseSizePt, lineHeight: s.lineHeight, headingScale: DEFAULT_OPTIONS.fonts.headingScale },
    colors: { ...DEFAULT_OPTIONS.colors },
    frame: {
      title: s.showTitle && !titleInBody ? title : null,
      pageNumbers: s.pageNumbers,
      runningHeaderFooter: s.runningHeaderFooter ? { position: "footer", left: title ?? "", right: dateStr ?? "" } : null,
    },
    image: { maxWidthPct: s.imageMaxWidthPct },
    pagination: {
      keepTablesTogether: s.keepTablesTogether,
      repeatTableHeader: s.repeatTableHeader,
      keepImagesTogether: s.keepImagesTogether,
      keepCodeTogether: s.keepCodeTogether,
      headingKeepWithLines: s.headingKeepWithLines,
    },
  };
}

/* ── Desktop-Profile und Seiten-CSS ─────────────────────────────────────── */

/** Das Druckprofil (Theme-Quelle, Runde C): `screen` wie in Obsidian, `color` auf Weiß mit den für Papier aufbereiteten Farben des Themes, `mono` schwarz auf weiß ohne
 *  Flächen (das frühere Profil „Papier“, unverändert; Bilder und Zeichnungen behalten ihre Farben). */
export type DesktopProfile = "screen" | PrintMode;

/** Ein gespeicherter oder getippter Wert als Profil. `paper` ist der frühere Name von `mono`; Unbekanntes ist `fallback`. */
export function normalizeDesktopProfile(v: unknown, fallback: DesktopProfile = "mono"): DesktopProfile {
  if (v === "paper") return "mono";
  return v === "screen" || v === "color" || v === "mono" ? v : fallback;
}

/** Ein Export-Befehl; `profile: null` folgt der Einstellung. */
export interface ExportCommandDef { id: string; nameKey: string; profile: DesktopProfile | null }

/** Befehle je Plattform: die zwei benannten Profile gibt es nur am Desktop. Die Kennung `export-pdf-paper` bleibt (Tastenkürzel der Nutzer), sie druckt `mono`. */
export function exportCommands(isDesktop: boolean): ExportCommandDef[] {
  const base: ExportCommandDef[] = [{ id: "export-pdf", nameKey: "cmd.export", profile: null }];
  if (!isDesktop) return base;
  return [
    ...base,
    { id: "export-pdf-screen", nameKey: "cmd.exportScreen", profile: "screen" },
    { id: "export-pdf-paper", nameKey: "cmd.exportPaper", profile: "mono" },
  ];
}

export interface DesktopPageSettings {
  pageSize: "A4" | "Letter";
  marginMm: number;
  pageNumbers: boolean;
  footer: { left?: string; right?: string } | null;
  imageMaxWidthPct: number;
  keepTablesTogether: boolean;
  repeatTableHeader: boolean;
  keepImagesTogether: boolean;
  keepCodeTogether: boolean;
  headingKeepWithLines: number;
}

/** Ausgeschriebene Farben aus dem Theme für `@page` (dort wirken keine CSS-Variablen). */
export interface PageColors { background: string | null; muted: string | null }

const PAGE_WIDTH_MM = { A4: 210, Letter: 215.9 } as const;
const PAGE_HEIGHT_MM = { A4: 297, Letter: 279.4 } as const;

/** Die Druckprofile erzwingen das helle Theme (Mermaid, Inline-Code), Bildschirm lässt die Klassen unberührt. */
export function profileBodyClass(profile: DesktopProfile, bodyClass: string): string {
  if (profile === "screen") return bodyClass;
  const rest = bodyClass.split(/\s+/).filter((c) => c !== "" && c !== "theme-dark" && c !== "theme-light");
  return ["theme-light", ...rest].join(" ");
}

export function printBackgroundFor(profile: DesktopProfile): boolean {
  return profile !== "mono";
}

/** Breite des Satzspiegels in CSS-Pixeln (96 dpi): der Render-Container hat dieselbe Breite wie der Druck. */
export function renderWidthPx(s: Pick<DesktopPageSettings, "pageSize" | "marginMm">): number {
  return Math.round((PAGE_WIDTH_MM[s.pageSize] - 2 * s.marginMm) / 25.4 * 96);
}

/** Eine volle Box (Callout, Code-Block) endet auf der Kante des Satzspiegels; Chromium schneidet dort die Hälfte der rechten Rahmenlinie ab
 *  (gemessen 2026-11-08: links zwei Pixelspalten bei 200 dpi, rechts eine). Zwei CSS-Pixel Luft rechts halten den Rahmen im Satzspiegel. */
export const EDGE_GUARD_CSS = ".okit-print-page { padding-right: 2px; box-sizing: border-box; }";

/** Der Satzspiegel, in den ein Diagramm-Ausschnitt samt Schnittkanten passen muss, in CSS-Pixeln: die Seite ohne Ränder, rechts die zwei Pixel aus {@link EDGE_GUARD_CSS}, dazu je zwei für die Kanten. Unten bleibt etwas Luft,
 *  weil Chromium einen Block, der genau so hoch ist wie die Seite, auf die nächste schiebt. */
export function diagramPagePx(s: Pick<DesktopPageSettings, "pageSize" | "marginMm">): { width: number; height: number } {
  return { width: renderWidthPx(s) - 4, height: Math.floor((PAGE_HEIGHT_MM[s.pageSize] - 2 * s.marginMm) / 25.4 * 96) - 6 };
}

/** Obsidians Mermaid-Zeichner hängt Zoom-Knöpfe an das Diagramm; im Ausdruck haben sie nichts zu suchen. Er begrenzt ein breites Diagramm auch auf die Breite, die es beim Zeichnen hatte: im Druck gilt die der Seite.
 *  Ein eingepasstes Diagramm bekommt außerdem 42 px Rand rechts für die Knöpfe, inline: Er schöbe es über die Seite hinaus, und Chromium verkleinerte dann die ganze Notiz (gemessen: 6 %). */
const DIAGRAM_CONTROLS_CSS = ".pele-zoom { display: none !important; }\n.mermaid svg { margin: 0 !important; }\n.mermaid > svg { max-width: 100% !important; }";

/** Obsidian begrenzt eine Notiz, die im Listenpunkt oder im Absatz eingebettet ist, auf 4000 px und lässt sie dort rollen. Im Druck fehlte alles darunter, ohne Hinweis (gemessen im Druck von Chrome mit Obsidians app.css, Welle 50). */
const EMBED_HEIGHT_CSS = ".inline-embed > .markdown-embed-content { max-height: none !important; overflow: visible !important; }";

/** Ein Diagramm in Ausschnitten (`obsidian/print-diagrams`): Hülle, Ausschnitt, Rahmen mit Schnittkanten, Zählzeile. Ein Callout darum darf umbrechen, sonst rutschte er ganz auf die nächste Seite. */
export const PRINT_DIAGRAM_SPLIT_CLASS = "okit-print-split";
export const PRINT_DIAGRAM_PART_CLASS = "okit-print-part";
export const PRINT_DIAGRAM_CALLOUT_CLASS = "okit-print-split-callout";
export const PRINT_DIAGRAM_CSS = [
  `.${PRINT_DIAGRAM_SPLIT_CLASS} { break-inside: auto !important; overflow: visible !important; }`,
  `.${PRINT_DIAGRAM_CALLOUT_CLASS} { break-inside: auto !important; }`,
  `.${PRINT_DIAGRAM_PART_CLASS} { break-inside: avoid; }`,
  `.${PRINT_DIAGRAM_PART_CLASS}-frame { width: fit-content; line-height: 0; }`,
  `.${PRINT_DIAGRAM_PART_CLASS}-frame > svg { max-width: none !important; max-height: none !important; overflow: hidden !important; }`,
  ...["left", "right", "top", "bottom"].map((side) => `.${PRINT_DIAGRAM_PART_CLASS}-frame.is-cut-${side} { border-${side}: 1px dashed #777; }`),
  `.${PRINT_DIAGRAM_PART_CLASS}-count { height: 20px; font-size: 8pt; line-height: 20px; color: #777; }`,
].join("\n");

/** Klasse eines Absatzes, der einen Seitenumbruch erzwingt. */
export const NOTE_PDF_BREAK_CLASS = "okit-note-pdf-break";

export function paginationCss(s: DesktopPageSettings): string {
  const rules: string[] = [];
  if (s.keepTablesTogether) rules.push("table { break-inside: avoid; }");
  if (s.keepImagesTogether) rules.push("img, .mermaid { break-inside: avoid; }");
  if (s.keepCodeTogether) rules.push("pre { break-inside: avoid; }");
  rules.push(".callout { break-inside: avoid; }");
  if (s.headingKeepWithLines > 0) rules.push("h1, h2, h3, h4, h5, h6 { break-after: avoid; }");
  if (!s.repeatTableHeader) rules.push("thead { display: table-row-group; }");
  rules.push(`img { max-width: ${String(s.imageMaxWidthPct)}%; }`);
  rules.push(`.${NOTE_PDF_BREAK_CLASS} { break-after: page; }`);
  return rules.join("\n");
}

/** Farbdruck: Grund weiß, Flächen hell, Text fast schwarz, Akzent und Signale aus dem Theme, für Papier aufbereitet (code-kit `print-profile`). `light` sind die Werte der hellen Seite
 *  eines Themes; ohne sie (eingebauter Stil) gelten die festen Papierwerte, alles Übrige liefert das helle CSS des Dokuments. Geschrieben werden nur einzelne Farben, mit `!important`
 *  an `body`, damit sie auch Theme-Regeln mit höherer Spezifität schlagen. */
export function printColorCss(light: ReadonlyMap<string, string> = new Map()): string {
  const colors = new Map([...toPrintValues(light, "color").values].filter(([, v]) => parseCssColor(v) !== null));
  const mapping = Object.fromEntries([...colors.keys()].map((n) => [n, n as `--${string}`]));
  const { entries } = mapThemeValues({ light: colors, dark: colors, findings: [] }, mapping, "light");
  const p = `.${PRINT_PAGE_CLASS}`;
  return [
    `body {\n${entries.map(([n, v]) => `${n}: ${v} !important;`).join("\n")}\n}`,
    "html, body { background: #ffffff !important; }",
    `${p}, ${p} .markdown-preview-view { background: transparent !important; color: var(--text-normal) !important; }`,
    `${p} a { text-decoration: underline; }`,
  ].join("\n");
}

/** Was ein gewähltes Theme zum Seiten-CSS beiträgt. */
export interface DesktopThemeLayer {
  /** Werte der hellen Seite; nur der Farbdruck liest sie. */
  light?: ReadonlyMap<string, string>;
  /** Eigenes CSS des Nutzers; gilt zuletzt. */
  custom?: string;
}

/** Das CSS nach dem gesammelten Theme-CSS: Rücksetzung, Profil, Pfeilsymbol, Paginierung, `@page`, eigenes CSS. */
export function desktopExtraCss(
  profile: DesktopProfile,
  s: DesktopPageSettings,
  colors: PageColors,
  marginBoxes: boolean,
  externalLinkIcon: string | null = null,
  theme: DesktopThemeLayer = {},
): string {
  const paper = profile !== "screen";
  const background = paper ? undefined : colors.background ?? undefined;
  const numberColor = paper ? "#555" : colors.muted ?? undefined;
  const page = pageCss({
    size: s.pageSize,
    marginMm: s.marginMm,
    marginBoxes,
    background,
    pageNumbers: s.pageNumbers,
    numberColor,
    footer: s.footer ?? undefined,
  });
  const parts = [obsidianPrintResetCss(), EDGE_GUARD_CSS, EMBED_HEIGHT_CSS, DIAGRAM_CONTROLS_CSS, PRINT_DIAGRAM_CSS];
  if (profile === "mono") parts.push(paperProfileCss());
  else if (profile === "color") parts.push(printColorCss(theme.light));
  else if (background !== undefined) parts.push(`html, body { background: ${background}; }`);
  if (externalLinkIcon) parts.push(externalLinkIconCss(externalLinkIcon));
  parts.push(paginationCss(s), page);
  if (theme.custom) parts.push(theme.custom);
  return parts.join("\n");
}

/* ── Titel und Metadaten ────────────────────────────────────────────────── */

/** Der Text ohne führenden Frontmatter-Block (Regel von `splitFrontmatter`, siehe Kopf, Unterschied 1). */
export function stripFrontmatter(md: string): string {
  return splitFrontmatter(md).body;
}

/** Die eigene H1 der Notiz, sonst `null`. Nur der Block vor der ersten nicht leeren Zeile, die keine Überschrift ist, zählt: eine `# …` weiter unten ist eine Abschnittsüberschrift, nicht der Titel. */
export function leadingH1(md: string): string | null {
  for (const ln of md.split(/\r?\n/)) {
    const heading = /^#\s+(.+?)\s*#*\s*$/.exec(ln)?.[1];
    if (heading !== undefined) return heading.trim();
    if (ln.trim() !== "") break;
  }
  return null;
}

/** Titel einer Notiz: die erste H1 (`# …`), sonst der Dateiname. */
export function deriveTitle(md: string, fallbackName: string): string {
  return leadingH1(md) ?? fallbackName;
}

const SYSTEM_FIELDS = new Set(["position", "aliases", "cssclasses", "cssclass", "linter-yaml-title-alias"]);

export interface MetadataEntry { key: string; value: string }

// Schmal getypter Stringifier für den Primitiv-Zweig: `String()` nimmt `any`, ein Cast dorthin ist trivial wahr, und `no-unnecessary-type-assertion` meldet ihn als sinnlos; ohne ihn misstraut `no-base-to-string`
// dem nicht einengbaren `unknown`-Rest. Über einen wirklich schmalen Parametertyp erfüllen sich beide Regeln.
function stringifyPrimitive(v: string | number | boolean | bigint | symbol): string {
  return String(v);
}

/** Saubere Metadaten-Einträge aus dem geparsten Frontmatter-Objekt (`metadataCache`): Obsidians Buchführungsfelder fallen weg, damit der Block Inhalt zeigt, keine Technik. */
export function buildMetadataEntries(fm: Record<string, unknown> | null | undefined): MetadataEntry[] {
  if (!fm || typeof fm !== "object") return [];
  const out: MetadataEntry[] = [];
  for (const [key, raw] of Object.entries(fm)) {
    if (SYSTEM_FIELDS.has(key)) continue;
    if (raw == null || raw === "") continue;
    let value: string;
    if (Array.isArray(raw)) {
      const parts = (raw as unknown[]).filter((v) => v != null && v !== "").map((v) => String(v));
      if (!parts.length) continue;
      value = parts.join(", ");
    } else if (typeof raw === "object") {
      value = JSON.stringify(raw);
    } else {
      // Primitiv (string/number/boolean/bigint/symbol): Array und Objekt sind oben erledigt; TS engt `unknown` hier nicht ein.
      value = stringifyPrimitive(raw as string | number | boolean | bigint | symbol);
    }
    out.push({ key, value });
  }
  return out;
}

/* ── Dateiname-Schema ───────────────────────────────────────────────────── */

export { sanitizeFilename } from "../filename-template";

export const DEFAULT_FILENAME_TEMPLATE = "{title}";

export interface FilenameValues {
  /** Basename der Notiz, z. B. „Mein Bericht“. */
  title: string;
  /** „2026-07-16“. */
  date: string;
  /** „1435“ (HHMM). */
  time: string;
  /** Ordnername der Notiz, `""` im Vault-Root. */
  folder: string;
  /** Export-Zähler, ab 1. */
  version: number;
}

/** Enthält das Schema `{version}`? Tragend: ohne diese Prüfung baute die Suchschleife des Aufrufers bei einem Schema ohne `{version}` denselben Namen endlos neu. */
export function hasVersionPlaceholder(template: string): boolean {
  return /\{version\}/.test(template);
}

/** Die Optionen, mit denen {@link buildFilename} rechnet; eine Vorschau mit denselben Optionen zeigt, was der Export schreibt (`lastResort` folgt beim Export der Oberflächensprache). */
export const NOTE_FILENAME_OPTIONS = { fallbacks: [DEFAULT_FILENAME_TEMPLATE], lastResort: "Document" };

/** Löst das Schema auf und bereinigt das Ergebnis. Unbekannte Platzhalter bleiben stehen, damit ein Tippfehler sichtbar wird. Ein leeres oder weg-bereinigtes Schema fällt auf den Titel zurück, danach auf
 *  `lastResort` (der Aufrufer reicht ihn in der Oberflächensprache durch) — nie ein leerer Dateiname. Ein ungültiges Zeichen wird zu `_` (Kit-Vorgabe `replace`). */
export function buildFilename(template: string, v: FilenameValues, lastResort = NOTE_FILENAME_OPTIONS.lastResort): string {
  return fillTemplate(
    template,
    { title: v.title, date: v.date, time: v.time, folder: v.folder, version: String(v.version) },
    { ...NOTE_FILENAME_OPTIONS, lastResort },
  );
}
