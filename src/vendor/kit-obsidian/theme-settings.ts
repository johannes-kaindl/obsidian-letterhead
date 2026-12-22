// vendored from obsidian-kit@0.160.0, src/obsidian/theme-settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Setting } from "obsidian";
import type { App, DropdownComponent, SettingDefinitionRender, SliderComponent } from "obsidian";
import { debounced } from "../kit/debounce";
import { checkThemeCss, type ThemeCssFinding } from "../kit/theme-css-check";
import { printTheme, type PrintMode } from "../kit/print-profile";
import type { ThemeValues } from "../kit/theme-roles";
import { FolderSuggest } from "./folder-suggest";
import { fillText, kitTexts } from "./setting-status";
import { buildStatus, paintStatus } from "./status-indicator";
import type { ThemeChoice, ThemeSourceStore, ThemeStoreWarning } from "./theme-source-store";
import { capText } from "../kit/text-clip";

/** Die Einstellungszeilen „Theme“ eines Export-Plugins (Baustein 7, Runde C, Welle 42): Auswahl, Themen-Ordner, Druckprofil, Eigenes CSS, über den {@link ThemeSourceStore}.
 *  Welche Zeilen erscheinen, bestimmt das Plugin: die Auswahl immer, die anderen nur, wenn es ihre Option mitgibt.
 *
 *  Vertrag:
 *  - **Die Auswahl zeigt den gespeicherten Wert so, wie er wirkt.** Leer zeigt den Plugin-Standard, ohne ihn zu speichern. Ein Wert ohne Theme (Datei gelöscht, Theme
 *    deinstalliert) bleibt gewählt und gespeichert, trägt den Zusatz „nicht verfügbar“, und eine Warnzeile nennt, was statt seiner gilt.
 *  - Was der Halter beim Lesen ausgelassen hat (unlesbare Datei, reservierter Name, kaputtes Manifest), steht als Warnzeile darunter.
 *  - **Themen-Ordner:** kommt er vom Settings Assistant, ist das Feld gesperrt, zeigt den gemeinsamen Wert und sagt, wo er verwaltet wird; die eigene Einstellung bleibt
 *    unberührt. Sonst wird bei jeder Änderung gespeichert und nach kurzer Ruhe neu gelesen.
 *  - **Eigenes CSS** wird bei jeder Änderung gespeichert, wie getippt (Eingaben nie verlieren). Was `checkThemeCss` findet (nachgeladene Dateien, Escapes), steht als
 *    Warnzeile beim Aufbau und bei `blur`; es sperrt nichts.
 *  - Warnzeilen sind der §8-Status-Indikator (Symbol, Farbe, Klasse, `aria-label`).
 *
 *  Styles: `THEME_SETTINGS_CSS` und `STATUS_INDICATOR_CSS`, wortgleich in die `styles.css` des Plugins. Texte vom Plugin (Kit bleibt i18n-frei), EN/DE unten als Vorgaben. */

export type ThemePrintProfile = "screen" | PrintMode;

/** Ein gespeicherter Wert als Profil; alles Unbekannte ist `screen`. */
export function normalizePrintProfile(v: unknown): ThemePrintProfile {
  return v === "color" || v === "mono" ? v : "screen";
}

/** Die Werte nach dem Profil: `screen` unverändert, sonst für Papier aufbereitet (`print-profile`, aus der hellen Variante). */
export function withPrintProfile(theme: ThemeValues, profile: ThemePrintProfile): ThemeValues {
  return profile === "screen" ? theme : printTheme(theme, profile);
}

export interface ThemeSettingStrings {
  themeName: string;
  /** `{keys}`: die Frontmatter-Schlüssel, mit denen eine Notiz ein Theme wählt ({@link ThemeSettingsOptions.ownKey} und `theme`). */
  themeDesc: string;
  /** Eintrag für das aktive Obsidian-Theme. */
  activeLabel: string;
  /** `{name}`: installiertes Obsidian-Theme. */
  installedLabel: string;
  /** `{name}`: Datei aus dem Themen-Ordner. */
  folderEntryLabel: string;
  /** `{value}`: gespeicherter Wert ohne Theme. */
  missingLabel: string;
  /** `{value}`, `{fallback}`. */
  missingHint: string;
  /** `{path}`, `{reason}`. */
  unreadable: string;
  /** `{key}`. */
  reserved: string;
  /** `{message}`. */
  duplicate: string;
  /** `{reason}`. */
  scanFailed: string;
  folderName: string;
  folderDesc: string;
  folderShared: string;
  printName: string;
  printDesc: string;
  printScreen: string;
  printColor: string;
  printMono: string;
  cssName: string;
  cssDesc: string;
  /** `{line}`, `{target}`. */
  cssImport: string;
  /** `{line}`, `{target}`. */
  cssLoads: string;
  /** `{line}`. */
  cssObscured: string;
  /** `{line}`. */
  cssTooDeep: string;
}

export interface ThemeSettingStringsOverride extends Partial<ThemeSettingStrings> {
  lang?: "en" | "de";
}

export const THEME_SETTING_STRINGS_EN: ThemeSettingStrings = {
  themeName: "Theme",
  themeDesc: "The look of exports. A note can override it with the property {keys}. Only the active Obsidian theme is read completely, in its current light or dark mode; other themes and theme files give only the values written literally in them, the rest keeps the built-in look.",
  activeLabel: "Active Obsidian theme",
  installedLabel: "Obsidian theme: {name}",
  folderEntryLabel: "{name} (themes folder)",
  missingLabel: "{value} (not available)",
  missingHint: "“{value}” is not available, so “{fallback}” is used.",
  unreadable: "Skipped {path}: {reason}",
  reserved: "Skipped {key}.css: this name is reserved for Obsidian themes. Rename the file.",
  duplicate: "{message}",
  scanFailed: "Themes could not be read: {reason}",
  folderName: "Themes folder",
  folderDesc: "Vault folder with your own theme files (.css).",
  folderShared: "Managed in the Settings Assistant plugin (shared values).",
  printName: "Print profile",
  printDesc: "How colors are prepared for paper.",
  printScreen: "Like on screen",
  printColor: "Print in color, saving ink",
  printMono: "Print in black and white",
  cssName: "Custom CSS",
  cssDesc: "Added after the theme.",
  cssImport: "Line {line}: @import loads another file ({target})",
  cssLoads: "Line {line}: this loads a file from outside ({target})",
  cssObscured: "Line {line}: a backslash escape hides a name, so this rule cannot be checked",
  cssTooDeep: "Line {line}: nested too deeply, the rest was not checked",
};

export const THEME_SETTING_STRINGS_DE: ThemeSettingStrings = {
  themeName: "Theme",
  themeDesc: "Das Aussehen der Exporte. Eine Notiz kann es mit der Eigenschaft {keys} überschreiben. Vollständig gelesen wird nur das aktive Obsidian-Theme, in seinem laufenden hellen oder dunklen Modus; andere Themes und Theme-Dateien liefern nur die Werte, die wörtlich darin stehen, der Rest behält das eingebaute Aussehen.",
  activeLabel: "Aktives Obsidian-Theme",
  installedLabel: "Obsidian-Theme: {name}",
  folderEntryLabel: "{name} (Themen-Ordner)",
  missingLabel: "{value} (nicht verfügbar)",
  missingHint: "„{value}“ ist nicht verfügbar, deshalb gilt „{fallback}“.",
  unreadable: "Ausgelassen {path}: {reason}",
  reserved: "Ausgelassen {key}.css: Dieser Name ist für Obsidian-Themes reserviert. Benenne die Datei um.",
  duplicate: "{message}",
  scanFailed: "Themes ließen sich nicht lesen: {reason}",
  folderName: "Themen-Ordner",
  folderDesc: "Vault-Ordner mit eigenen Theme-Dateien (.css).",
  folderShared: "Wird im Plugin Settings Assistant verwaltet (gemeinsame Werte).",
  printName: "Druckprofil",
  printDesc: "Wie die Farben für Papier aufbereitet werden.",
  printScreen: "Wie am Bildschirm",
  printColor: "Farbdruck, tintensparend",
  printMono: "Schwarz-Weiß-Druck",
  cssName: "Eigenes CSS",
  cssDesc: "Wird hinter das Theme gehängt.",
  cssImport: "Zeile {line}: @import lädt eine weitere Datei ({target})",
  cssLoads: "Zeile {line}: Hier wird eine Datei von außen geladen ({target})",
  cssObscured: "Zeile {line}: Ein Backslash-Escape verdeckt einen Namen, die Regel lässt sich nicht prüfen",
  cssTooDeep: "Zeile {line}: Zu tief verschachtelt, der Rest wurde nicht geprüft",
};

/** Default der Sprache (EN ohne Angabe), Feld für Feld von `override` überlagert; ein ausdrückliches `undefined` überschreibt nichts. */
export function resolveThemeSettingStrings(override?: ThemeSettingStringsOverride): ThemeSettingStrings {
  const base = override?.lang === "de" ? THEME_SETTING_STRINGS_DE : THEME_SETTING_STRINGS_EN;
  if (!override) return base;
  const { lang: _lang, ...fields } = override;
  return { ...base, ...(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<ThemeSettingStrings>) };
}

export interface ThemeSettingField<T> {
  /** Der gespeicherte Wert, bei jedem Zeichnen frisch gelesen. */
  value: () => T;
  /** Der neue Wert. Der Aufrufer speichert. */
  onChange: (value: T) => void | Promise<void>;
}

export interface ThemeSettingsOptions {
  app: App;
  store: ThemeSourceStore;
  /** Der eigene Frontmatter-Schlüssel des Plugins (`book-theme` …); er steht in der Beschreibung der Auswahl neben `theme`. */
  ownKey?: string;
  /** Schlüssel des gewählten Themes; `""` heißt Plugin-Standard. Ohne sie fehlt die Auswahlzeile (etwa ein Plugin, das die Themes selbst anbietet). */
  theme?: ThemeSettingField<string>;
  /** Eigene Ordner-Einstellung (dieselbe, die der Halter als `folder` liest). */
  folder?: ThemeSettingField<string>;
  print?: ThemeSettingField<ThemePrintProfile>;
  customCss?: ThemeSettingField<string>;
  /** Nachdem die Zeilen den Halter neu gelesen haben (etwa um eine Vorschau zu zeichnen). */
  onThemesChanged?: () => void;
  strings?: ThemeSettingStringsOverride;
}

/** Wartezeit nach dem letzten Tastendruck im Ordner-Feld, bis neu gelesen wird. */
export const THEME_FOLDER_REFRESH_MS = 400;

const MAX_TARGET = 80;

const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (all, name: string) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name] ?? "" : all));

function choiceLabel(s: ThemeSettingStrings, c: ThemeChoice): string {
  if (c.kind === "active") return s.activeLabel;
  if (c.kind === "installed") return fill(s.installedLabel, { name: c.name });
  if (c.kind === "folder") return fill(s.folderEntryLabel, { name: c.label });
  return c.label;
}

function storeWarningText(s: ThemeSettingStrings, w: ThemeStoreWarning): string {
  if (w.kind === "unreadable") return fill(s.unreadable, { path: w.path, reason: w.reason });
  if (w.kind === "reserved") return fill(s.reserved, { key: w.key });
  if (w.kind === "duplicate") return fill(s.duplicate, { message: w.message });
  return fill(s.scanFailed, { reason: w.reason });
}

export function themeCssFindingText(s: ThemeSettingStrings, f: ThemeCssFinding): string {
  const line = String(f.line);
  const target = capText(f.target, MAX_TARGET);
  if (f.kind === "import") return fill(s.cssImport, { line, target });
  if (f.kind === "obscured") return fill(s.cssObscured, { line });
  if (f.kind === "too-deep") return fill(s.cssTooDeep, { line });
  return fill(s.cssLoads, { line, target });
}

/** Der Warnblock einer Zeile; ein früherer wird ersetzt (der native Pfad ruft `render` erneut auf dieselbe Zeile). */
function warningBlock(setting: Setting): (lines: readonly string[]) => void {
  setting.settingEl.querySelectorAll<HTMLElement>(".okit-theme-warnings").forEach((old) => { old.remove(); });
  const el = setting.settingEl.createDiv({ cls: "okit-theme-warnings" });
  return (lines) => {
    el.empty();
    for (const text of lines) paintStatus(buildStatus(el, "okit-theme-warning"), "warning", text);
  };
}

/** Die Zeilen als Zeichner; Auswahl und Ordner teilen sich das Neuzeichnen. */
function themeRows(opts: ThemeSettingsOptions): { name: string; desc: string; draw: (setting: Setting) => void }[] {
  const s = resolveThemeSettingStrings(opts.strings);
  const { store } = opts;
  const themeDesc = fill(s.themeDesc, { keys: opts.ownKey === undefined ? "theme" : `${opts.ownKey} / theme` });
  let repaintChoices: () => void = () => {};
  const reread = (): void => {
    void store.refresh().then(() => { repaintChoices(); opts.onThemesChanged?.(); }, () => {});
  };

  const theme = opts.theme;
  const drawTheme = (setting: Setting): void => {
    if (theme === undefined) return;
    setting.setName(s.themeName).setDesc(themeDesc);
    setting.settingEl.addClass("okit-theme-setting");
    let dropdown: DropdownComponent | null = null;
    let warn: (lines: readonly string[]) => void = () => {};
    const paint = (): void => {
      if (dropdown === null) return;
      const stored = theme.value();
      const pick = store.pick({ ownKey: "", setting: stored });
      dropdown.selectEl.empty();
      for (const c of store.list()) dropdown.addOption(c.key, choiceLabel(s, c));
      if (pick.unknown !== undefined) dropdown.addOption(stored, fill(s.missingLabel, { value: pick.unknown.value }));
      dropdown.setValue(pick.unknown !== undefined ? stored : pick.choice.key);
      warn([
        ...(pick.unknown !== undefined ? [fill(s.missingHint, { value: pick.unknown.value, fallback: choiceLabel(s, pick.choice) })] : []),
        ...store.warnings().map((w) => storeWarningText(s, w)),
      ]);
    };
    setting.addDropdown((d) => {
      dropdown = d;
      d.selectEl.setAttribute("aria-label", s.themeName);
      d.onChange((v) => { void Promise.resolve(theme.onChange(v)).then(paint, () => {}); });
    });
    warn = warningBlock(setting);
    paint();
    repaintChoices = paint;
    reread(); // ein eben installiertes Theme meldet kein Ereignis
  };

  const folder = opts.folder;
  const drawFolder = (setting: Setting): void => {
    if (folder === undefined) return;
    const info = store.folderInfo();
    setting.setName(s.folderName).setDesc(info.shared ? s.folderShared : s.folderDesc);
    const later = debounced(reread, THEME_FOLDER_REFRESH_MS, {
      setTimeout: (cb: () => void, ms: number): number => window.setTimeout(cb, ms),
      clearTimeout: (id: number): void => { window.clearTimeout(id); },
    });
    setting.addText((t) => {
      t.setValue(info.shared ? info.value : folder.value());
      t.inputEl.setAttribute("aria-label", s.folderName);
      if (info.shared) { t.setDisabled(true); return; }
      t.onChange((v) => { void Promise.resolve(folder.onChange(v)).then(() => { later.schedule(); }, () => {}); });
      new FolderSuggest(opts.app, t.inputEl);
    });
  };

  const print = opts.print;
  const drawPrint = (setting: Setting): void => {
    if (print === undefined) return;
    setting.setName(s.printName).setDesc(s.printDesc);
    setting.addDropdown((d) => {
      d.addOption("screen", s.printScreen).addOption("color", s.printColor).addOption("mono", s.printMono);
      d.setValue(normalizePrintProfile(print.value()));
      d.selectEl.setAttribute("aria-label", s.printName);
      d.onChange((v) => { void print.onChange(normalizePrintProfile(v)); });
    });
  };

  const css = opts.customCss;
  const drawCss = (setting: Setting): void => {
    if (css === undefined) return;
    setting.setName(s.cssName).setDesc(s.cssDesc);
    setting.settingEl.addClass("okit-theme-css-setting");
    let warn: (lines: readonly string[]) => void = () => {};
    const check = (text: string): void => { warn(checkThemeCss(text).map((f) => themeCssFindingText(s, f))); };
    setting.addTextArea((ta) => {
      ta.setValue(css.value());
      ta.inputEl.rows = 8;
      ta.inputEl.addClass("okit-theme-css-textarea");
      ta.inputEl.setAttribute("aria-label", s.cssName);
      ta.onChange((v) => { void css.onChange(v); });
      ta.inputEl.addEventListener("blur", () => { check(ta.getValue()); });
    });
    warn = warningBlock(setting);
    check(css.value());
  };

  return [
    ...(theme !== undefined ? [{ name: s.themeName, desc: themeDesc, draw: drawTheme }] : []),
    ...(folder !== undefined ? [{ name: s.folderName, desc: s.folderDesc, draw: drawFolder }] : []),
    ...(print !== undefined ? [{ name: s.printName, desc: s.printDesc, draw: drawPrint }] : []),
    ...(css !== undefined ? [{ name: s.cssName, desc: s.cssDesc, draw: drawCss }] : []),
  ];
}

/** Die Zeilen als deklarative Definitionen (Render-Hatch) für Tabs mit `getSettingDefinitions()`; Name und Beschreibung stehen auch an der Definition (Suche). */
export function themeSettingDefinitions(opts: ThemeSettingsOptions): SettingDefinitionRender[] {
  return themeRows(opts).map((r) => ({ name: r.name, desc: r.desc, render: (setting: Setting) => { r.draw(setting); } }));
}

/** Nur die Zeile „Themen-Ordner“ (mit dem gemeinsamen Wert und dem Neulesen), für ein Plugin, das Auswahl und Vorschau selbst baut. */
export function themesFolderSettingDefinition(opts: Pick<ThemeSettingsOptions, "app" | "store" | "onThemesChanged" | "strings"> & { folder: ThemeSettingField<string> }): SettingDefinitionRender {
  return themeSettingDefinitions({ app: opts.app, store: opts.store, folder: opts.folder, onThemesChanged: opts.onThemesChanged, strings: opts.strings }).at(0)!;
}

/** Dieselben Zeilen unter `containerEl`, für Orte ohne deklarative Definitionen (Modal, Panel). */
export function buildThemeSettings(containerEl: HTMLElement, opts: ThemeSettingsOptions): Setting[] {
  return themeRows(opts).map((r) => {
    const setting = new Setting(containerEl);
    r.draw(setting);
    return setting;
  });
}

// ── Druckgröße (Welle 42, Einstellungs-Angleichung D10) ─────────────────────

export interface PrintSizeTexts {
  name: string;
  desc: string;
  /** `{size}`: ein eigener Wert. */
  value: string;
  /** `{size}`: ohne eigenen Wert, die Größe des Themes. */
  themeValue: string;
  /** Tooltip des Zurücksetzen-Knopfs. */
  reset: string;
}

// `\u00a0`: Zahl und Einheit bleiben zusammen; neben dem Regler stand am Handy sonst „pt“ allein in der zweiten Zeile.
export const PRINT_SIZE_TEXTS_EN: PrintSizeTexts = {
  name: "Print size",
  desc: "Base font size of the PDF. Without a value of your own the theme's size applies.",
  value: "{size}\u00a0pt",
  themeValue: "{size}\u00a0pt (theme)",
  reset: "Use the theme's size",
};

export const PRINT_SIZE_TEXTS_DE: PrintSizeTexts = {
  name: "Druckgröße",
  desc: "Grundschriftgröße im PDF. Ohne eigenen Wert gilt die Größe des Themes.",
  value: "{size}\u00a0pt",
  themeValue: "{size}\u00a0pt (Theme)",
  reset: "Größe des Themes verwenden",
};

/** Die Texte von `lang` (Vorgabe Englisch), die angegebenen Felder ersetzt. */
export function resolvePrintSizeTexts(override?: Partial<PrintSizeTexts> & { lang?: "en" | "de" }): PrintSizeTexts {
  return kitTexts({ en: PRINT_SIZE_TEXTS_EN, de: PRINT_SIZE_TEXTS_DE }, override);
}

/** Ein gespeicherter Wert als eigene Druckgröße in Punkt; `null` heißt „Größe des Themes“ (`null`, `undefined`, `""`, nicht lesbar, 0 oder weniger). Zahlen als Text gelten (letterhead speicherte so). Es wird nicht geklemmt. */
export function normalizePrintSize(stored: unknown): number | null {
  const n = typeof stored === "number" ? stored : typeof stored === "string" && stored.trim() !== "" ? Number(stored) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function sizeText(texts: PrintSizeTexts, template: string, size: number, lang: "en" | "de" | undefined): string {
  const number = String(size);
  return fillText(template, { size: lang === "de" ? number.replace(".", ",") : number });
}

/** Der Kurzwert für eine Übersicht: „11 pt“ oder „10 pt (Theme)“. */
export function printSizeLabel(stored: unknown, themeSize: number, lang?: "en" | "de"): string {
  const texts = resolvePrintSizeTexts({ lang });
  const own = normalizePrintSize(stored);
  return own === null ? sizeText(texts, texts.themeValue, themeSize, lang) : sizeText(texts, texts.value, own, lang);
}

export interface PrintSizeOptions {
  /** Der gespeicherte Wert, bei jedem Zeichnen frisch gelesen (siehe {@link normalizePrintSize}). */
  value: () => unknown;
  /** Der neue Wert; `null` heißt „Größe des Themes“. Der Aufrufer speichert und ruft hier kein `update()`: es baute die Zeile mitten im Ziehen neu. */
  onChange: (value: number | null) => void | Promise<void>;
  /** Die Größe des gewählten Themes in Punkt, bei jedem Zeichnen frisch gelesen. Nach einem Theme-Wechsel ruft der Aufrufer `update()`. */
  themeSize: () => number;
  /** Grenzen des Reglers; Vorgabe 6 bis 24 in Schritten von 0,5. Ein Wert außerhalb (eigener oder Theme) weitet sie, statt verschoben zu erscheinen. */
  min?: number;
  max?: number;
  step?: number;
  name?: string;
  desc?: string;
  aliases?: string[];
  lang?: "en" | "de";
  texts?: Partial<PrintSizeTexts>;
}

/** Die Zeile „Druckgröße“: Schieberegler mit dem Wert daneben, ohne eigenen Wert die Größe des Themes, Zurücksetzen führt dorthin. */
export function printSizeSettingDefinition(o: PrintSizeOptions): SettingDefinitionRender {
  const texts = resolvePrintSizeTexts({ ...o.texts, lang: o.lang });
  const name = o.name ?? texts.name;
  const desc = o.desc ?? texts.desc;
  const draw = (setting: Setting): void => {
    setting.setName(name).setDesc(desc);
    const theme = o.themeSize();
    let own = normalizePrintSize(o.value());
    let silent = false;
    let slider: SliderComponent | null = null;
    setting.addSlider((s) => {
      slider = s;
      const shown = own ?? theme;
      const step = o.step ?? 0.5;
      // Die Grenzen liegen auf dem Raster, sonst verschiebt ein krummer Theme-Wert alle wählbaren Größen.
      s.setLimits(Math.floor(Math.min(o.min ?? 6, theme, shown) / step) * step, Math.ceil(Math.max(o.max ?? 24, theme, shown) / step) * step, step);
      s.setDisplayFormat((v) => (own === null && Math.abs(v - theme) <= step / 2 ? sizeText(texts, texts.themeValue, theme, o.lang) : sizeText(texts, texts.value, v, o.lang)));
      s.setValue(shown);
      s.sliderEl.setAttribute("aria-label", name);
      s.onChange((v) => {
        if (silent) return;
        own = v;
        void o.onChange(v);
      });
    });
    setting.addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip(texts.reset).onClick(() => {
      own = null;
      silent = true; // das Zurückstellen des Reglers ist keine Eingabe
      slider?.setValue(theme);
      silent = false;
      void o.onChange(null);
    }));
  };
  return { name, desc, ...(o.aliases !== undefined ? { aliases: o.aliases } : {}), render: draw };
}

/** Styles der Zeilen; Konsumenten kopieren die Konstante wortgleich in ihre `styles.css` (Kit-Vertrag), dazu STATUS_INDICATOR_CSS. Nur Theme-Variablen. */
export const THEME_SETTINGS_CSS = `
.okit-theme-setting, .okit-theme-css-setting { flex-wrap: wrap; }
.okit-theme-setting > .setting-item-info { flex: 1 1 0; }
.okit-theme-setting > .setting-item-control { flex: 0 1 auto; }
.okit-theme-css-setting > .setting-item-control { flex: 1 1 100%; justify-content: flex-start; }
.okit-theme-css-textarea { width: 100%; min-height: 8em; font-family: var(--font-monospace); }
.okit-theme-warnings { flex: 1 1 100%; display: flex; flex-direction: column; gap: var(--size-4-1); margin-top: var(--size-4-1); }
.okit-theme-warnings:empty { display: none; }
.okit-theme-warning .okit-status-label { overflow-wrap: anywhere; }
`;
