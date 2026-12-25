// vendored from obsidian-kit@0.171.0, src/obsidian/theme-probe.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App } from "obsidian";
import { errorMessage } from "../kit/error-message";
import { parseCssRules, type CssRule } from "../kit/css-rules";
import { checkThemeCss } from "../kit/theme-css-check";
import { readThemeVars } from "../kit/theme-vars";
import { fnv1a32Hex } from "../kit/fnv1a";
import type { ThemeValues, ThemeVariant } from "../kit/theme-roles";
import { withoutOverlaySheets } from "./document-sheets";

/** Theme-Werte als `ThemeValues` (code-kit `theme-roles`, `print-profile` lesen sie weiter). Baustein 3 der Theme-Quelle (Runde C, Welle 42). Welches Theme, entscheidet der
 *  Aufrufer (`theme-source-store`).
 *
 *  **Ausgewertet wird nur, was Obsidian selbst schon anwendet:** das aktive Theme in der laufenden Variante, im Hauptfenster gelesen ({@link probeActiveTheme}; trifft Snippets,
 *  Style Settings, Paletten-Klassen und den Akzent). Die andere Variante, jedes nicht aktive Theme und jede Datei aus dem Themen-Ordner ({@link probeThemeCss}) liefern nur,
 *  was der Theme-Text selbst deklariert ({@link readThemeVars}), `var()` unaufgelöst. {@link ProbedTheme.evaluation} sagt je Variante, welcher Weg galt,
 *  {@link ProbedTheme.problems} warum.
 *
 *  **Warum fremdes CSS nicht ausgewertet wird:** ein Probe-Dokument (iframe mit CSP) war gebaut und wurde in Welle 42 zurückgenommen, weil ein kleines Theme den Renderer über
 *  `var()` zum Absturz oder Hänger bringt und die Vorprüfung dreimal umgangen wurde (zuletzt `var()` in einer `@container style()`-Bedingung). Stand davor: `236755a1`; Task
 *  „Probe-Dokument für nicht aktive Themes wieder aufnehmen“ im Cockpit obsidian-kit.
 *
 *  **Grenzen beim Lesen im Fenster.** Jeder Wert über {@link THEME_PROBE_MAX_VALUE} Zeichen fällt weg (gezählt in `problems`); liegen die gelesenen Werte zusammen über
 *  {@link THEME_PROBE_MAX_TOTAL} Zeichen, bricht das Lesen ab und es gilt der Rückfall. Gelesen werden alle Namen des Grundblocks (`app.css`) und höchstens
 *  {@link THEME_PROBE_MAX_OWN_NAMES} weitere (die am `body` deklarierten des Themes zuerst). Die Farben werden in Portionen ausgewertet, die Prüf-Spans in einem Schattenbaum:
 *  unter Obsidians Body-Klassen wächst ein einzelner großer Behälter quadratisch (20 000 Farben: 1250 ms statt 173 ms). Echte Themes (Standard, Minimal, Things): längster Wert
 *  290 Zeichen, zusammen rund 17 000, höchstens 173 eigene Namen.
 *
 *  **Absturzsperre** (nur mit {@link ActiveThemeProbeOptions.app}). Ein Selektor, der die angehängten Behälter trifft (etwa `body > div:not([class]):empty` mit langer `var()`-Kette), kann den
 *  Renderer beim Lesen abstürzen oder hängen lassen; ein Verbraucher, der beim Start liest, liefe dann in eine Schleife. Vor dem Lesen steht deshalb eine Marke im lokalen Speicher des Vaults
 *  (Länge und Prüfsumme des Theme-Textes), danach wird sie entfernt. Steht sie beim nächsten Aufruf für denselben Text noch da, wird das Fenster nicht gelesen: es gilt der Rückfall mit Hinweis,
 *  bis sich der Theme-Text ändert. Grenzen: ein Absturz, den nur ein Snippet auslöst, sperrt ebenfalls bis zum nächsten Theme-Wechsel; wer dazwischen ein anderes Theme liest, verliert die
 *  Marke und stürzt beim Zurückwechseln noch einmal ab. Ohne `app` (oder mit werfendem Speicher) wird ungesichert gelesen.
 *  Gemessen (1.15.1): mit einem Theme, das beim Lesen hängt, und SIGKILL der ganzen App nach 3, 8 und 30 s steht die Marke beim Neustart, der Rückfall kommt in 31–42 ms (Welle 47); ein abgestürzter Renderer
 *  verliert sie nicht, auch direkt nach dem Setzen (Welle 48). **Verloren geht sie, wenn die ganze App binnen etwa einer Sekunde nach dem Setzen endet** (SIGKILL nach 100, 300 und 1000 ms: fort): `localStorage` schreibt
 *  verzögert auf die Platte. Hingenommen, weil Theme-CSS nur den Renderer trifft, nicht den Prozess, der den Speicher hält. Eine Datei im Vault hielte auch dann, bei jedem Lesen um den Preis eines Schreibens in den
 *  Konfigurationsordner.
 *
 *  **Rückfall im Fenster:** kein Wert, keine einzige der Variablen, die das Theme selbst mit festem Wert am `body` deklariert, oder das Summenbudget ist überschritten.
 *
 *  **Selektor- und Layout-Kosten** (gemessen 1.16.2, Welle 50, Last um 30 auf 18 Kernen; CSS ohne `var()`): das Lesen kostet mit 20 000 `:has()`-Regeln 235 ms, mit 2 000 Regeln zu je 50 `:is()`-Gliedern 518 ms,
 *  mit 200 000 Regeln (10 MB) 1,7 s, mit 800 `:has()`-Ketten 1,0 s. Die 10,6 s Stil-Neuberechnung der letzten Form trägt Obsidian selbst, sobald das Theme aktiv ist. Unter 3 s: keine eigene Grenze.
 *
 *  **Ergebnis:** Wert einer gelesenen Variable ist ihr ersetzter Text; ist er eine Farbe, die berechnete Farbe. Schriften bleiben die Liste aus der Variable. Variablen ohne
 *  Wert fehlen. Gemessen nur auf macOS in Obsidian 1.15.1; iPhone/iPad, Windows und Linux ungemessen. */

export type ThemeEvaluation = "window" | "declarations";

/** Längster Wert, den die Probe behält; länger schreibt `valuesToCss` ohnehin nicht. */
export const THEME_PROBE_MAX_VALUE = 4000;
/** Summe aller gelesenen Zeichen einer Variante, ab der die Probe abbricht und der Rückfall gilt. */
export const THEME_PROBE_MAX_TOTAL = 8_000_000;
/** Höchstzahl der Namen außerhalb des Grundblocks, die gelesen werden. */
export const THEME_PROBE_MAX_OWN_NAMES = 10_000;
/** Prüf-Spans je Behälter. */
const COLOR_BATCH = 500;

export interface ProbedTheme extends ThemeValues {
  /** Welcher Weg je Variante die Werte geliefert hat. `declarations` ist der Rückfall (unaufgelöste `var()`). */
  evaluation: Record<ThemeVariant, ThemeEvaluation>;
  /** Warum ein Rückfall galt, leer sonst. */
  problems: string[];
}

export interface ThemeProbeOptions {
  /** Das Dokument des Hauptfensters (`app.workspace.containerEl.ownerDocument`). */
  doc: Document;
}

const SAFE_NAME = /^--[^\s"'(){};:\\,/!<>]+$/;
/** Die Namen aller Custom Properties, die in den Texten deklariert werden (in Regeln jeder Tiefe). Über den CSS-Leser des Kits, linear auch bei fremdem Text. */
export function customPropertyNames(cssTexts: readonly string[]): Set<string> {
  const names = new Set<string>();
  const walk = (rules: readonly CssRule[]): void => {
    for (const r of rules) {
      for (const d of r.declarations) if (d.rawName.startsWith("--") && SAFE_NAME.test(d.rawName)) names.add(d.rawName);
      walk(r.rules);
    }
  };
  for (const css of cssTexts) walk(parseCssRules(css).rules);
  return names;
}

function sheetText(sheet: CSSStyleSheet): string | null {
  if (sheet.disabled) return null;
  try {
    const text = Array.from(sheet.cssRules).map((r) => r.cssText).join("\n");
    const media = sheet.media?.mediaText ?? "";
    return media === "" || media === "all" ? text : `@media ${media} {\n${text}\n}`;
  } catch {
    return null; // fremde Herkunft: das CSSOM gibt die Regeln nicht heraus
  }
}

/** Obsidians Grundblock: das Stilblatt `app.css` des Dokuments, über das CSSOM gelesen. `null`, wenn es nicht zu finden oder nicht lesbar ist. */
export function readBaseStylesheet(doc: Document): string | null {
  const sheet = Array.from(doc.styleSheets).find((s) => (s.href ?? "").split("?")[0]?.endsWith("/app.css") === true);
  return sheet === undefined ? null : sheetText(sheet);
}

function allSheetTexts(doc: Document): string[] {
  const adopted = (doc as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? [];
  return [...Array.from(doc.styleSheets), ...adopted].map(sheetText).filter((t): t is string => t !== null);
}

/** Werte, die `color` annimmt, die aber keine eigene Farbe sind (sie lieferten die des Elternelements). */
const NO_OWN_COLOR = /^(?:inherit|initial|unset|revert|revert-layer|currentcolor)$/i;
// Schriftlisten nie als Farbe lesen: ein Schriftname wie `Gold` wäre sonst eine.
const mayBeColor = (name: string): boolean => !/font/i.test(name) || /color/i.test(name);

/** Alle Werte der genannten Variablen am `body` des Dokuments: ersetzter Text; ist er eine Farbe, die berechnete Farbe. Hängt für die Farben kurz Behälter an, je Farbe ein
 *  Prüfelement in deren Schattenbaum (die Regeln des Dokuments treffen darin nichts, die Variablen erbt es), und entfernt sie. Je Farbe ein frisches Element mit der Farbe von Anfang an: eine `transition` des Themes kann so keinen Zwischenwert liefern. Die Elemente
 *  entstehen im Dokument von Obsidian (`createSpan`) und werden beim Anhängen übernommen: ein Probe-Dokument hat Obsidians Helfer nicht.
 *
 *  Werte über {@link THEME_PROBE_MAX_VALUE} Zeichen fehlen im Ergebnis und werden in `stats.oversized` gezählt. **Wirft**, sobald die gelesenen Werte zusammen über
 *  {@link THEME_PROBE_MAX_TOTAL} Zeichen liegen: der Rest wird dann nie gelesen. */
export function readBodyValues(doc: Document, names: Iterable<string>, stats?: { oversized: number }): Map<string, string> {
  const win = doc.defaultView;
  const out = new Map<string, string>();
  if (win === null) return out;
  const style = win.getComputedStyle(doc.body);
  const css = (win as unknown as { CSS: { supports(property: string, value: string): boolean } }).CSS;
  const colors: [string, string][] = [];
  let total = 0;
  for (const name of names) {
    const read = style.getPropertyValue(name);
    total += read.length;
    if (total > THEME_PROBE_MAX_TOTAL) throw new Error(`the values hold more than ${THEME_PROBE_MAX_TOTAL} characters in total`);
    if (read.length > THEME_PROBE_MAX_VALUE) {
      if (stats !== undefined) stats.oversized++;
      continue;
    }
    const raw = read.trim().replace(/\s+/g, " ");
    if (raw === "") continue;
    out.set(name, raw);
    if (mayBeColor(name) && !NO_OWN_COLOR.test(raw) && css.supports("color", raw)) colors.push([name, raw]);
  }
  for (let from = 0; from < colors.length; from += COLOR_BATCH) {
    const holder = createDiv();
    const root = holder.attachShadow({ mode: "open" });
    const probes = colors.slice(from, from + COLOR_BATCH).map(([name, raw]): [string, HTMLElement] => {
      const probe = createSpan();
      probe.style.setProperty("color", raw, "important");
      root.appendChild(probe);
      return [name, probe];
    });
    doc.body.appendChild(holder);
    try {
      for (const [name, probe] of probes) {
        const computed = win.getComputedStyle(probe).color;
        if (computed !== "") out.set(name, computed);
      }
    } finally {
      holder.remove();
    }
  }
  return out;
}

function inlineEntries(body: HTMLElement, keep: (name: string) => boolean): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < body.style.length; i++) {
    const name = body.style.item(i);
    if (keep(name)) out.push([name, body.style.getPropertyValue(name)]);
  }
  return out;
}

const VARIANTS: readonly ThemeVariant[] = ["light", "dark"];
const NOT_EVALUATED = "not evaluated: only the active theme in its current variant is read, from the window";
const currentVariant = (doc: Document): ThemeVariant => (doc.body.classList.contains("theme-dark") ? "dark" : "light");

/** Ein Wert, den jedes Obsidian-Dokument hat; fehlt er, hat die Probe nichts gelesen. */
const CANARY = "--background-primary";

/** Feste Werte, die eine angewandte Deklaration am `body` liefern muss: kein Verweis, der leer ausgehen kann, kein Schlüsselwort, nicht über der Längengrenze. */
const mustResolve = (value: string): boolean =>
  value.trim() !== "" && value.length <= THEME_PROBE_MAX_VALUE && !/(?:var|env|attr)\(/i.test(value) && !/^(?:inherit|initial|unset|revert|revert-layer)$/i.test(value.trim());

interface ReadPlan {
  /** Die Namen in Lesereihenfolge: Grundblock, dann die am `body` deklarierten des Themes, dann der Rest, die eigenen gedeckelt. */
  names: string[];
  /** Je Variante: eigene Namen des Themes (nicht im Grundblock), von denen mindestens einer einen Wert haben muss. Leer: nichts zu prüfen. */
  own: Record<ThemeVariant, string[]>;
  problems: string[];
}

function planRead(all: ReadonlySet<string>, base: ReadonlySet<string>, declared: Record<ThemeVariant, ReadonlyMap<string, string>>): ReadPlan {
  const names: string[] = [];
  const ownNames = new Set<string>();
  for (const name of all) if (base.has(name)) names.push(name);
  for (const source of [declared.light.keys(), declared.dark.keys(), all]) for (const name of source) if (!base.has(name) && all.has(name)) ownNames.add(name);
  const omitted = Math.max(0, ownNames.size - THEME_PROBE_MAX_OWN_NAMES);
  const kept = new Set(Array.from(ownNames).slice(0, THEME_PROBE_MAX_OWN_NAMES));
  for (const name of kept) names.push(name);
  const own = (variant: ThemeVariant): string[] => [...declared[variant]].filter(([name, value]) => kept.has(name) && mustResolve(value)).map(([name]) => name);
  const problems = omitted === 0 ? [] : [`${omitted} custom ${omitted === 1 ? "property" : "properties"} of the theme beyond the first ${THEME_PROBE_MAX_OWN_NAMES} ${omitted === 1 ? "was" : "were"} not read`];
  return { names, own: { light: own("light"), dark: own("dark") }, problems };
}

/** Liest eine Variante und prüft, dass überhaupt und dass das Theme selbst angekommen ist; sonst wirft sie und der Rückfall gilt. */
function readVariant(doc: Document, plan: ReadPlan, variant: ThemeVariant, where: string, problems: string[]): Map<string, string> {
  const stats = { oversized: 0 };
  const values = readBodyValues(doc, plan.names, stats);
  if (!values.has(CANARY)) throw new Error(`the ${where} gave no values`);
  const own = plan.own[variant];
  if (own.length > 0 && !own.some((name) => values.has(name))) throw new Error(`the ${where} gave none of the theme's own variables`);
  const n = stats.oversized;
  if (n > 0) problems.push(`${variant}: ${n} ${n === 1 ? "value" : "values"} longer than ${THEME_PROBE_MAX_VALUE} characters ${n === 1 ? "was" : "were"} left out`);
  return values;
}

/** Ein nicht aktives Theme oder eine Theme-Datei, hell und dunkel: **nur die Deklarationen des Textes** (siehe Modulkopf). Wirft nie. */
export function probeThemeCss(css: string, _options: ThemeProbeOptions): Promise<ProbedTheme> {
  const declared = readThemeVars(css);
  return Promise.resolve({
    light: declared.light, dark: declared.dark, raw: css, findings: checkThemeCss(css),
    evaluation: { light: "declarations", dark: "declarations" }, problems: VARIANTS.map((v) => `${v}: ${NOT_EVALUATED}`),
  });
}

export interface ActiveThemeProbeOptions extends ThemeProbeOptions {
  /** Der Text des aktiven Themes (`""` oder weggelassen beim Standard): `raw`, Befunde und Rückfall. */
  css?: string;
  /** Für die Absturzsperre (siehe Modulkopf); ohne `app` wird ungesichert gelesen. */
  app?: Pick<App, "loadLocalStorage" | "saveLocalStorage">;
}

const CRASH_MARK_KEY = "obsidian-kit:theme-probe-mark";
const STUCK = "the last reading from the window did not finish (crash or freeze); not evaluated until the theme changes";

function loadMark(app: ActiveThemeProbeOptions["app"]): unknown {
  try { return app?.loadLocalStorage(CRASH_MARK_KEY) as unknown; } catch { return null; }
}
function saveMark(app: ActiveThemeProbeOptions["app"], value: string | null): void {
  try { app?.saveLocalStorage(CRASH_MARK_KEY, value); } catch { /* ohne Speicher keine Sperre */ }
}

/** Das aktive Theme: die laufende Variante aus dem Fenster, die andere aus den Deklarationen; siehe Modulkopf. Farben, die ein Plugin nur am Bildschirm darüberlegt (`document-sheets`), zählen nicht dazu. Wirft nie. */
export function probeActiveTheme(options: ActiveThemeProbeOptions): Promise<ProbedTheme> {
  return Promise.resolve(withoutOverlaySheets(options.doc, () => readActiveTheme(options)));
}

function readActiveTheme(options: ActiveThemeProbeOptions): ProbedTheme {
  const { doc } = options;
  const css = options.css ?? "";
  const declared = readThemeVars(css);
  const now = currentVariant(doc);
  const other: ThemeVariant = now === "light" ? "dark" : "light";
  const out: ProbedTheme = {
    light: new Map(), dark: new Map(), ...(css !== "" ? { raw: css } : {}), findings: checkThemeCss(css),
    evaluation: { light: "window", dark: "window" }, problems: [],
  };
  const mark = `${css.length}:${fnv1a32Hex(css)}`;
  try {
    if (loadMark(options.app) === mark) throw new Error(STUCK);
    saveMark(options.app, mark);
    const names = customPropertyNames([...allSheetTexts(doc), css]);
    for (const [name] of inlineEntries(doc.body, (n) => n.startsWith("--") && SAFE_NAME.test(n))) names.add(name);
    const base = readBaseStylesheet(doc);
    const plan = planRead(names, base === null ? new Set<string>() : customPropertyNames([base]), declared);
    out.problems.push(...plan.problems);
    out[now] = readVariant(doc, plan, now, "window", out.problems);
    saveMark(options.app, null);
  } catch (e) {
    // Ein gefangener Fehler ist kein Absturz: die eigene Marke weg, die eines früheren Absturzes bleibt.
    if (errorMessage(e) !== STUCK) saveMark(options.app, null);
    out[now] = declared[now];
    out.evaluation[now] = "declarations";
    out.problems.push(`${now}: ${errorMessage(e)}`);
  }
  out[other] = declared[other];
  out.evaluation[other] = "declarations";
  out.problems.push(`${other}: ${NOT_EVALUATED}`);
  return out;
}
