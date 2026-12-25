// vendored from obsidian-kit@0.171.0, src/obsidian/theme-source-store.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App, Component } from "obsidian";
import { debounced } from "../kit/debounce";
import { errorMessage } from "../kit/error-message";
import { listThemes, mergeThemes, readThemeDirectives } from "../kit/theme-registry";
import { checkThemeCss, type ThemeCssFinding } from "../kit/theme-css-check";
import { APPEARANCE_SETTLE_MS, findInstalledTheme, listInstalledThemes, readActiveTheme, type InstalledTheme } from "./obsidian-themes";
import { probeActiveTheme, probeThemeCss, type ProbedTheme } from "./theme-probe";
import { readSharedSetting, watchSharedSetting, type SharedValue } from "./shared-settings";
import { scanThemeFiles } from "./theme-scan";
import { watchFolder } from "./watch-folder";

/** Der Halter der Theme-Quelle eines Export-Plugins (Baustein 6, Runde C, Welle 42), gehoben aus slide-deck `src/theme-registry.ts` (`ThemeStore`) und um die Obsidian-Themes,
 *  den gemeinsamen Ordner und die Frontmatter-Kette erweitert.
 *
 *  **Was zur Wahl steht** (Reihenfolge von {@link ThemeSourceStore.list}): die eingebauten Themes des Plugins (in seiner Reihenfolge), die `.css`-Dateien des Themen-Ordners
 *  (Schlüssel = Dateiname ohne `.css`; eine Datei mit dem Schlüssel eines eingebauten ersetzt es), `obsidian` (das aktive Obsidian-Theme) und je installiertem Theme
 *  `obsidian:<Name>`. Die Schlüssel `obsidian` und `obsidian:…` sind reserviert, eine Ordner-Datei so zu nennen wird gemeldet und ausgelassen
 *  (Ausnahme {@link ThemeSourceStoreOptions.folderMayShadowActive}).
 *
 *  **Ordner:** der gemeinsame Wert `themesFolder` des Settings Assistant geht vor, sonst die eigene Einstellung (`shared-settings`).
 *
 *  **Welches Theme für eine Notiz** (Entscheidung E6): der eigene Frontmatter-Schlüssel des Plugins (`deck-theme`, `letter-theme`, `webpage-theme`, `pdf-theme`, `book-theme`),
 *  sonst `theme:`, sonst die Einstellung, sonst der Plugin-Standard. Der erste gesetzte Wert entscheidet; ist er unbekannt, gilt **der Standard** und {@link ThemePick.unknown}
 *  nennt den Wert (nie still die nächste Stufe).
 *
 *  **Werte** ({@link ThemeSourceStore.values}): für ein eingebautes Theme `null` (das Plugin malt es selbst); ein Obsidian-Theme, das gerade aktiv ist (`obsidian` oder sein
 *  `obsidian:<Name>`), wird im Fenster gelesen, mit Snippets und Paletten; jedes andere und eine Ordner-Datei nur aus ihren Deklarationen (`theme-probe`). Eine Ordner-Datei spricht
 *  Obsidians Variablen unter `.theme-light`/`.theme-dark` (E5), eigene Zusätze eines Plugins (`--sd-…`) stehen im Ergebnis mit.
 *
 *  **Eigenes CSS:** {@link ThemeSourceStore.customCss} gibt den Text der Einstellung samt Befunden von `checkThemeCss` zurück; das Plugin hängt ihn hinter seine Token. Er wird
 *  nicht verändert: es ist die eigene Eingabe des Nutzers, die Befunde sagen, was er nachlädt.
 *
 *  **Nachlauf:** {@link ThemeSourceStore.watch} liest neu bei Änderungen im Themen-Ordner, am gemeinsamen Wert und nach `css-change`, dort erst nach
 *  {@link APPEARANCE_SETTLE_MS} (`appearance.json` hinkt gemessen bis rund 1,1 s nach). Eine eigene Ordner-Einstellung meldet das Plugin selbst mit `refresh()`.
 *  Zwei überlappende Läufe: es gilt der zuletzt begonnene; ein überholter ist erst fertig, wenn dieser veröffentlicht hat. */

export const ACTIVE_THEME_KEY = "obsidian";
export const INSTALLED_THEME_PREFIX = "obsidian:";
export const THEME_FRONTMATTER_KEY = "theme";

export interface BuiltinTheme { key: string; label: string }

export type ThemeChoice =
  | { key: string; label: string; source: "builtin"; kind: "builtin" }
  | { key: string; label: string; source: "user"; kind: "folder"; css: string; overridesBuiltin?: boolean }
  | { key: typeof ACTIVE_THEME_KEY; label: string; source: "builtin"; kind: "active" }
  | { key: string; label: string; source: "builtin"; kind: "installed"; name: string };

export type ThemeStoreWarning =
  | { kind: "unreadable"; path: string; reason: string }
  | { kind: "reserved"; key: string }
  | { kind: "duplicate"; message: string }
  | { kind: "scan-failed"; reason: string };

export type ThemePickOrigin = "own" | "theme" | "setting" | "default";

export interface ThemePick {
  choice: ThemeChoice;
  /** Woher die Wahl stammt; bei unbekanntem Wert `default`. */
  from: ThemePickOrigin;
  /** Ein gesetzter, aber unbekannter Wert: der Standard gilt, die Oberfläche sagt es. */
  unknown?: { value: string; from: Exclude<ThemePickOrigin, "default"> };
}

export interface ThemePickInput {
  /** Frontmatter der Notiz (`metadataCache.getFileCache(file)?.frontmatter`). */
  frontmatter?: Record<string, unknown> | null;
  /** Der eigene Schlüssel des Plugins (`deck-theme` …). */
  ownKey: string;
  /** Die Einstellung des Plugins. */
  setting?: string;
}

export interface ThemeProber {
  active: typeof probeActiveTheme;
  css: typeof probeThemeCss;
}

export interface ThemeSourceStoreOptions {
  app: App;
  /** Eingebaute Themes in Anzeige-Reihenfolge; `defaultKey` ist eines davon. */
  builtins: readonly BuiltinTheme[];
  /** Plugin-Standard. */
  defaultKey: string;
  /** Alte oder kurze Namen → Schlüssel (deck-core: `default` → `kami`). */
  aliases?: Readonly<Record<string, string>>;
  /** Eigene Ordner-Einstellung; der gemeinsame Wert geht vor. */
  folder: () => string;
  /** Eigenes CSS der Einstellung. */
  customCss?: () => string;
  /** Präfix der Kopf-Direktive, die einer Ordner-Datei einen Anzeigenamen gibt (`sd` liest `/* sd-label: … *\/`). */
  labelPrefix?: string;
  /** Eine Ordner-Datei `obsidian.css` ersetzt das aktive Obsidian-Theme, statt ausgelassen zu werden (für Plugins, bei denen der Schlüssel schon vor der Reservierung ein eigenes Theme sein konnte). */
  folderMayShadowActive?: boolean;
  /** Nur für Tests: die Probe. */
  probe?: ThemeProber;
}

const isReserved = (key: string): boolean => key === ACTIVE_THEME_KEY || key.startsWith(INSTALLED_THEME_PREFIX);

/** Ein Wert aus Frontmatter oder Einstellung, wenn er gesetzt ist; was kein Text ist, bleibt als Text sichtbar (und ist damit unbekannt). */
function stated(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = typeof v === "string" ? v.trim() : JSON.stringify(v) ?? "";
  return s === "" ? null : s;
}

export class ThemeSourceStore {
  private registry = new Map<string, ThemeChoice>();
  private ordered: ThemeChoice[] = [];
  private installed: InstalledTheme[] = [];
  private notes: ThemeStoreWarning[] = [];
  private generation = 0;
  private latest: Promise<void> = Promise.resolve();
  private readonly probe: ThemeProber;

  constructor(private readonly options: ThemeSourceStoreOptions) {
    this.probe = options.probe ?? { active: probeActiveTheme, css: probeThemeCss };
    this.publish([], []);
  }

  /** Der geltende Themen-Ordner und ob er vom Settings Assistant kommt. */
  folderInfo(): SharedValue {
    return readSharedSetting(this.options.app, "themesFolder", this.options.folder());
  }

  list(): ThemeChoice[] { return [...this.ordered]; }

  warnings(): ThemeStoreWarning[] { return [...this.notes]; }

  /** Der Eintrag zum Schlüssel: genau, dann über den Alias, dann (für `obsidian:…`) über den Ordnernamen eines installierten Themes. */
  get(key: string): ThemeChoice | undefined {
    const alias = this.options.aliases !== undefined && Object.prototype.hasOwnProperty.call(this.options.aliases, key) ? this.options.aliases[key] : undefined;
    const hit = this.registry.get(key) ?? (alias !== undefined ? this.registry.get(alias) : undefined);
    if (hit !== undefined || !key.startsWith(INSTALLED_THEME_PREFIX)) return hit;
    const theme = findInstalledTheme(this.installed, key.slice(INSTALLED_THEME_PREFIX.length));
    return theme === null ? undefined : this.registry.get(`${INSTALLED_THEME_PREFIX}${theme.name}`);
  }

  refresh(): Promise<void> {
    return (this.latest = this.scan(++this.generation));
  }

  private async scan(generation: number): Promise<void> {
    const { app } = this.options;
    const warnings: ThemeStoreWarning[] = [];
    let files: { key: string; css: string }[] = [];
    let installed: InstalledTheme[] = [];
    try {
      const scan = await scanThemeFiles(app.vault.adapter, this.folderInfo().value);
      files = scan.themes;
      warnings.push(...scan.unreadable.map((u) => ({ kind: "unreadable" as const, ...u })));
    } catch (e) {
      warnings.push({ kind: "scan-failed", reason: errorMessage(e) });
    }
    try {
      const listing = await listInstalledThemes(app.vault.adapter, app.vault.configDir);
      installed = listing.themes;
      warnings.push(...listing.unreadable.map((u) => ({ kind: "unreadable" as const, ...u })));
    } catch (e) {
      warnings.push({ kind: "scan-failed", reason: errorMessage(e) });
    }
    if (generation !== this.generation) return this.latest; // ein späterer Lauf gilt
    this.installed = installed;
    this.publish(files, warnings);
  }

  private publish(files: readonly { key: string; css: string }[], warnings: ThemeStoreWarning[]): void {
    const builtins = this.options.builtins.map((b): ThemeChoice => ({ key: b.key, label: b.label, source: "builtin", kind: "builtin" }));
    const users: ThemeChoice[] = [];
    for (const f of files) {
      if (isReserved(f.key) && !(f.key === ACTIVE_THEME_KEY && this.options.folderMayShadowActive === true)) { warnings.push({ kind: "reserved", key: f.key }); continue; }
      const labeled = this.options.labelPrefix === undefined ? undefined : readThemeDirectives(f.css, this.options.labelPrefix).find((d) => d.name === "label")?.value;
      users.push({ key: f.key, label: labeled ?? f.key, source: "user", kind: "folder", css: f.css });
    }
    const merged = mergeThemes<ThemeChoice>(builtins, users);
    warnings.push(...merged.warnings.map((message) => ({ kind: "duplicate" as const, message })));
    const reservedChoices: ThemeChoice[] = [
      { key: ACTIVE_THEME_KEY, label: "Obsidian", source: "builtin", kind: "active" },
      ...this.installed.map((t): ThemeChoice => ({ key: `${INSTALLED_THEME_PREFIX}${t.name}`, label: t.name, source: "builtin", kind: "installed", name: t.name })),
    ];
    const obsidian = reservedChoices.filter((c) => !merged.map.has(c.key));
    const listed = [...listThemes(merged.map, this.options.builtins.map((b) => b.key)), ...obsidian];
    this.registry = new Map([...merged.map, ...obsidian.map((c) => [c.key, c] as const)]);
    this.ordered = listed;
    this.notes = warnings;
  }

  /** Welches Theme für eine Notiz gilt, siehe Modulkopf. */
  pick(input: ThemePickInput): ThemePick {
    const fm = input.frontmatter ?? {};
    const own = Object.prototype.hasOwnProperty.call(fm, input.ownKey) ? fm[input.ownKey] : undefined;
    const common = Object.prototype.hasOwnProperty.call(fm, THEME_FRONTMATTER_KEY) ? fm[THEME_FRONTMATTER_KEY] : undefined;
    const chain: [Exclude<ThemePickOrigin, "default">, unknown][] = [["own", own], ["theme", common], ["setting", input.setting]];
    const fallback = (): ThemeChoice => this.registry.get(this.options.defaultKey) ?? this.ordered[0] ?? { key: this.options.defaultKey, label: this.options.defaultKey, source: "builtin", kind: "builtin" };
    for (const [from, raw] of chain) {
      const value = stated(raw);
      if (value === null) continue;
      const choice = this.get(value);
      return choice !== undefined ? { choice, from } : { choice: fallback(), from: "default", unknown: { value, from } };
    }
    return { choice: fallback(), from: "default" };
  }

  /** Die Werte zum Schlüssel; `null` für ein eingebautes oder unbekanntes Theme. */
  async values(key: string): Promise<ProbedTheme | null> {
    const choice = this.get(key);
    if (choice === undefined || choice.kind === "builtin") return null;
    const { app } = this.options;
    const doc = app.workspace.containerEl.ownerDocument;
    if (choice.kind === "folder") return this.probe.css(choice.css, { doc });
    const active = await readActiveTheme(app.vault.adapter, app.vault.configDir);
    const activeCss = active.installed === null ? "" : await app.vault.adapter.read(active.installed.cssPath);
    if (choice.kind === "active") return this.probe.active({ doc, css: activeCss, app });
    if (active.installed?.name === choice.name) return this.probe.active({ doc, css: activeCss, app });
    const theme = findInstalledTheme(this.installed, choice.name);
    if (theme === null) return null;
    return this.probe.css(await app.vault.adapter.read(theme.cssPath), { doc });
  }

  customCss(): { css: string; findings: ThemeCssFinding[] } {
    const css = this.options.customCss?.() ?? "";
    return { css, findings: css === "" ? [] : checkThemeCss(css) };
  }

  /** Liest neu und ruft dann `onChange`: bei Änderungen im Themen-Ordner, am gemeinsamen Wert und nach `css-change`; einmal beim Start (`onLayoutReady`). Alles hängt an `owner`. */
  watch(owner: Component, onChange: () => void): void {
    const { app } = this.options;
    let gone = false;
    const run = (): void => {
      if (gone) return;
      void this.refresh().then(() => { if (!gone) onChange(); }, () => {});
    };
    const settled = debounced(run, APPEARANCE_SETTLE_MS, {
      setTimeout: (cb: () => void, ms: number): number => window.setTimeout(cb, ms),
      clearTimeout: (id: number): void => { window.clearTimeout(id); },
    });
    owner.register(() => { gone = true; settled.dispose(); });
    watchFolder(app, owner, { folder: () => this.folderInfo().value, extensions: ["css"] }, run);
    watchSharedSetting(app, owner, "themesFolder", run);
    owner.registerEvent(app.workspace.on("css-change", () => { settled.schedule(); }));
    app.workspace.onLayoutReady(run);
  }
}
