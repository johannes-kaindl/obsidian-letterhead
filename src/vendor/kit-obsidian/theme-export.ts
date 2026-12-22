// vendored from obsidian-kit@0.161.1, src/obsidian/theme-export.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { errorMessage } from "../kit/error-message";
import type { ThemeCssFinding } from "../kit/theme-css-check";
import { mapThemeValues, THEME_ROLE_VARIABLES, type ThemeVariant } from "../kit/theme-roles";
import type { ProbedTheme } from "./theme-probe";
import { resolveThemeSettingStrings, themeCssFindingText, THEME_SETTING_STRINGS_DE, THEME_SETTING_STRINGS_EN, type ThemeSettingStrings, type ThemeSettingStringsOverride } from "./theme-settings";
import type { ThemePickInput, ThemeSourceStore } from "./theme-source-store";

/** Der Weg eines Export-Plugins vom {@link ThemeSourceStore} zu den Werten **eines** Exports (Verbraucher der Theme-Quelle, Runde C, Welle 42): frisch lesen, Theme der Notiz
 *  wählen, Werte holen, Unbrauchbares benennen. Wirft nie: ein Theme darf keinen Export verhindern.
 *
 *  **`var()` wird vor dem Paaren aufgelöst** ({@link resolveThemeVar}, nur die Farb-Variablen der Rollen, nur innerhalb der Werte derselben Variante). Die Deklarationen eines nicht
 *  aktiven Themes stehen unaufgelöst da; ohne diesen Schritt zählte `--background-primary: var(--eigen)` nicht als Farbe und alle Farben fielen weg (Ränder im PDF blieben weiß).
 *  Was sich nicht auflösen lässt (Ziel nur in Obsidians Grundblock, Zyklus, Grenze), bleibt, wie es steht.
 *
 *  **Farben nur paarweise.** Die Farben einer Variante bleiben nur, wenn sie Grund (`--background-primary`) **und** Text (`--text-normal`) als schreibbaren Wert liefert
 *  (`isSafeThemeValue`); sonst fallen alle Farb-Variablen der Rollen dieser Variante weg. Ein nicht aktives Theme liefert nur wörtliche Deklarationen, oft nur eine der beiden:
 *  allein angewandt ergäbe sie dunklen Text auf dunklem Grund. Schriften bleiben in jedem Fall. Eigene Variablen eines Plugins außerhalb der Rollen werden nicht angefasst.
 *
 *  Obsidians Platzhalter-Schrift `??` fällt aus jeder `--font-*`-Liste.
 *
 *  **Eigenes CSS, das etwas laden würde, bleibt als Ganzes weg.** Findet `checkThemeCss` darin irgendetwas (`@import`, ein fremdes `url(`, eine Zeichenketten-URL, einen
 *  verdeckenden Escape, zu tiefe Schachtelung), ist `custom` leer und `custom-css` nennt die Zeilen: eine Exportdatei soll beim Öffnen nichts nachladen, und ein EPUB darf es
 *  nicht. Das Blatt wird nicht umgeschrieben (wie `<style>` in code-kit `export-guard`): ein Umschreiber über fremdes CSS ist nicht dicht. Die Einstellung bleibt, wie getippt.
 *
 *  **Rohes Theme-CSS** (`values.raw`) gehört nur in ein PDF (Entscheidung E7), nie in HTML oder EPUB.
 *
 *  Nur beim Export rufen, nie beim Start (`values()` des Halters). */

export type ExportThemeProblem =
  /** Ein gesetzter Wert ohne Theme: es gilt `fallback`. */
  | { kind: "unknown"; value: string; fallback: string }
  /** Diese Varianten lieferten kein Paar aus Grund und Text: dort gilt das Aussehen des Plugins. */
  | { kind: "no-colors"; label: string; variants: ThemeVariant[] }
  /** Das Theme ließ sich nicht lesen; es gilt das Aussehen des Plugins. */
  | { kind: "failed"; label: string; reason: string }
  /** Das eigene CSS der Einstellung würde etwas laden oder ließ sich nicht prüfen; es fehlt im Export. */
  | { kind: "custom-css"; findings: ThemeCssFinding[] };

export interface ExportTheme {
  /** Anzeigename des geltenden Themes. */
  label: string;
  key: string;
  /** `null`: eingebautes Theme (das Plugin malt selbst) oder nicht lesbar. Sonst die Werte, Farben nur paarweise (siehe Modulkopf). */
  values: ProbedTheme | null;
  /** Das eigene CSS der Einstellung, `""` ohne oder wenn es weggelassen wurde (siehe Modulkopf); hinter die Token zu hängen. */
  custom: string;
  problems: ExportThemeProblem[];
}

const VARIANTS: readonly ThemeVariant[] = ["light", "dark"];
const COLOR_VARIABLES: ReadonlySet<string> = new Set(
  Object.entries(THEME_ROLE_VARIABLES).filter(([role]) => !role.startsWith("font")).flatMap(([, names]) => names as readonly string[]),
);

/** Verschachtelungstiefe, Zahl der Verweise je Wert und Länge jedes Zwischenergebnisses: zusammen beenden sie Zyklen und das Aufblähen durch doppelte Verweise. */
const VAR_MAX_DEPTH = 10;
const VAR_MAX_REFS = 64;
const VAR_MAX_LENGTH = 1000;

/** Ersetzt jedes `var(--name, rückfall)` in `value` durch den Wert aus `side`, auch innerhalb von Funktionen (`rgb(var(--x))`). Fehlt der Name oder lässt sich sein Wert nicht
 *  auflösen, gilt der Rückfallwert. `null`, wenn ein Verweis ohne beides bleibt, die Klammern nicht aufgehen oder eine Grenze reißt. Ein Wert ohne `var()` kommt getrimmt zurück.
 *  Prüft nicht, ob eine Farbe herauskommt. */
export function resolveThemeVar(side: ReadonlyMap<string, string>, value: string): string | null {
  let refs = 0;
  const resolve = (text: string, depth: number): string | null => {
    if (text.length > VAR_MAX_LENGTH) return null;
    const open = /var\(/gi;
    let out = "";
    let done = 0;
    for (let m = open.exec(text); m !== null; m = open.exec(text)) {
      // Kein Lookbehind (iOS vor 16.4): `myvar(` ist kein Verweis.
      if (m.index > 0 && /[\w-]/.test(text[m.index - 1] ?? "")) continue;
      let level = 1;
      let end = open.lastIndex;
      for (; end < text.length && level > 0; end++) {
        if (text[end] === "(") level++;
        else if (text[end] === ")") level--;
      }
      const ref = level === 0 ? /^\s*(--[^\s,()]+)\s*(?:,([\s\S]*))?$/.exec(text.slice(open.lastIndex, end - 1)) : null;
      if (ref === null || depth >= VAR_MAX_DEPTH || ++refs > VAR_MAX_REFS) return null;
      const [, name = "", fallback] = ref;
      const target = side.get(name);
      const found = (target === undefined ? null : resolve(target, depth + 1)) ?? (fallback === undefined ? null : resolve(fallback, depth + 1));
      if (found === null) return null;
      out += text.slice(done, m.index) + found;
      if (out.length > VAR_MAX_LENGTH) return null;
      done = open.lastIndex = end;
    }
    out = (out + text.slice(done)).trim();
    return out.length > VAR_MAX_LENGTH ? null : out;
  };
  return resolve(value, 0);
}

function withResolvedColors(values: ProbedTheme): ProbedTheme {
  const out: ProbedTheme = { ...values };
  for (const variant of VARIANTS) {
    const side = new Map(values[variant]);
    for (const name of COLOR_VARIABLES) {
      const value = values[variant].get(name);
      const resolved = value === undefined ? null : resolveThemeVar(values[variant], value);
      if (resolved !== null) side.set(name, resolved);
    }
    out[variant] = side;
  }
  return out;
}

const hasPair = (values: ProbedTheme, variant: ThemeVariant): boolean =>
  mapThemeValues(values, { "--pair-background": "background", "--pair-text": "text" }, variant).entries.length === 2;

function paired(values: ProbedTheme): { values: ProbedTheme; colorless: ThemeVariant[] } {
  const out: ProbedTheme = { ...values };
  const colorless: ThemeVariant[] = [];
  for (const variant of VARIANTS) {
    if (hasPair(values, variant)) continue;
    colorless.push(variant);
    out[variant] = new Map([...values[variant]].filter(([name]) => !COLOR_VARIABLES.has(name)));
  }
  return { values: out, colorless };
}

/** Obsidians Platzhalter in `--font-*-theme`: „das Theme setzt keine Schrift“. Als Schriftname hat er in keiner Ausgabe etwas verloren. */
const PLACEHOLDER_FONT = /^\s*(["']?)\?\?\1\s*$/;

function withoutPlaceholderFonts(values: ProbedTheme): ProbedTheme {
  const out: ProbedTheme = { ...values };
  for (const variant of VARIANTS) {
    const kept = new Map<string, string>();
    for (const [name, value] of values[variant]) {
      const list = name.startsWith("--font-") ? value.split(",").filter((entry) => !PLACEHOLDER_FONT.test(entry)).join(",").trim() : value;
      if (list !== "") kept.set(name, list);
    }
    out[variant] = kept;
  }
  return out;
}

export interface ReadExportThemeOptions {
  /** Malt das Plugin diese Variante doch mit eigenen Farben aus den Werten (ein Theme, das die Tokens der Seite selbst setzt), meldet es `true`: die Variante fällt aus dem Befund `no-colors`,
   *  ohne verbleibende Variante fällt der Befund weg. Träger: hypertext-exporter (je Variante), letterhead (nur „light“ zählt: `v !== "light" || …`), paperize am Desktop (`() => true`). */
  hasColors?: (values: ProbedTheme, variant: ThemeVariant) => boolean;
}

export async function readExportTheme(store: ThemeSourceStore, input: ThemePickInput, options: ReadExportThemeOptions = {}): Promise<ExportTheme> {
  // Ein eben installiertes Theme oder eine neue Datei meldet kein Ereignis; scheitert das Lesen, gilt der letzte Stand.
  try { await store.refresh(); } catch { /* der letzte Stand gilt */ }
  const pick = store.pick(input);
  const { choice } = pick;
  const problems: ExportThemeProblem[] = [];
  if (pick.unknown !== undefined) problems.push({ kind: "unknown", value: pick.unknown.value, fallback: choice.label });
  const own = store.customCss();
  if (own.findings.length > 0) problems.push({ kind: "custom-css", findings: own.findings });
  const out: ExportTheme = { label: choice.label, key: choice.key, values: null, custom: own.findings.length > 0 ? "" : own.css, problems };
  if (choice.kind === "builtin") return out;
  let read: ProbedTheme | null = null;
  let reason = "";
  try {
    read = await store.values(choice.key);
  } catch (e) {
    reason = errorMessage(e);
  }
  if (read === null) {
    problems.push({ kind: "failed", label: choice.label, reason });
    return out;
  }
  const { values, colorless } = paired(withResolvedColors(withoutPlaceholderFonts(read)));
  const { hasColors } = options;
  const missing = hasColors === undefined ? colorless : colorless.filter((variant) => !hasColors(values, variant));
  if (missing.length > 0) problems.push({ kind: "no-colors", label: choice.label, variants: missing });
  out.values = values;
  return out;
}

export interface ExportThemeStrings {
  /** `{value}`, `{fallback}`. */
  unknown: string;
  /** `{label}`, `{variants}`. */
  noColors: string;
  /** `{label}`. */
  failed: string;
  /** `{label}`, `{reason}`. */
  failedReason: string;
  /** `{details}`: bis zu drei Befunde in den Worten der Einstellungszeile. */
  customCss: string;
  /** `{n}`: weitere Befunde. */
  customCssMore: string;
  /** Die Texte der Befunde. */
  finding: ThemeSettingStrings;
  /** Hinter die Beschreibung der Einstellung „Eigenes CSS“ ({@link exportThemeSettingStrings}). */
  customCssNote: string;
  light: string;
  dark: string;
  and: string;
}

export const EXPORT_THEME_STRINGS_EN: ExportThemeStrings = {
  unknown: "Theme “{value}” is not available, so “{fallback}” was used.",
  noColors: "Theme “{label}” gave no usable background and text colors for its {variants} side, so the built-in colors apply there.",
  failed: "Theme “{label}” could not be read, so the built-in look was used.",
  failedReason: "Theme “{label}” could not be read ({reason}), so the built-in look was used.",
  customCss: "Your custom CSS was left out of this export. {details}",
  customCssMore: "and {n} more",
  finding: THEME_SETTING_STRINGS_EN,
  customCssNote: "If it would load anything from outside, exports leave it out.",
  light: "light",
  dark: "dark",
  and: "and",
};

export const EXPORT_THEME_STRINGS_DE: ExportThemeStrings = {
  unknown: "Theme „{value}“ ist nicht verfügbar, deshalb galt „{fallback}“.",
  noColors: "Theme „{label}“ lieferte für die {variants} Seite keine brauchbaren Farben für Grund und Text, dort gelten die eingebauten Farben.",
  failed: "Theme „{label}“ ließ sich nicht lesen, es galt das eingebaute Aussehen.",
  failedReason: "Theme „{label}“ ließ sich nicht lesen ({reason}), es galt das eingebaute Aussehen.",
  customCss: "Das eigene CSS fehlt in diesem Export. {details}",
  customCssMore: "und {n} weitere",
  finding: THEME_SETTING_STRINGS_DE,
  customCssNote: "Würde es etwas von außen laden, lassen Exporte es weg.",
  light: "helle",
  dark: "dunkle",
  and: "und",
};

const fill = (text: string, values: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (all, name: string) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name] ?? "" : all));

/** So viele Befunde zum eigenen CSS stehen in einer Meldung. */
const MAX_FINDINGS = 3;

export function exportThemeProblemText(s: ExportThemeStrings, p: ExportThemeProblem): string {
  if (p.kind === "unknown") return fill(s.unknown, { value: p.value, fallback: p.fallback });
  if (p.kind === "custom-css") {
    const shown = p.findings.slice(0, MAX_FINDINGS).map((f) => themeCssFindingText(s.finding, f));
    if (p.findings.length > MAX_FINDINGS) shown.push(fill(s.customCssMore, { n: String(p.findings.length - MAX_FINDINGS) }));
    return fill(s.customCss, { details: shown.join("; ") });
  }
  if (p.kind === "no-colors") return fill(s.noColors, { label: p.label, variants: p.variants.map((v) => s[v]).join(` ${s.and} `) });
  return p.reason === "" ? fill(s.failed, { label: p.label }) : fill(s.failedReason, { label: p.label, reason: p.reason });
}

/** Die Texte der Einstellungszeilen eines Export-Plugins: die der Theme-Zeilen, die Beschreibung des eigenen CSS um den Satz ergänzt, was Exporte weglassen. */
export function exportThemeSettingStrings(lang: "en" | "de"): ThemeSettingStringsOverride {
  const note = (lang === "de" ? EXPORT_THEME_STRINGS_DE : EXPORT_THEME_STRINGS_EN).customCssNote;
  return { lang, cssDesc: `${resolveThemeSettingStrings({ lang }).cssDesc} ${note}` };
}
