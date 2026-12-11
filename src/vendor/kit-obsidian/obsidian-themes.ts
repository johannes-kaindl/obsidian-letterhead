// vendored from obsidian-kit@0.149.0, src/obsidian/obsidian-themes.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { DataAdapter } from "obsidian";
import { normalizeVaultDir } from "../kit/vault-path";
import { errorMessage } from "../kit/error-message";
import { isPlainObject } from "../kit/settings_schema";

/** Die in Obsidian installierten Themes und das aktive, gelesen **nur über den Adapter** (`exists`, `list`, `read`): `<configDir>/themes/<Ordner>/manifest.json` und `theme.css`,
 *  das aktive aus `<configDir>/appearance.json` (`cssTheme`, `""` ist der Standard; `accentColor`, `""` ist Obsidians Akzent). Keine private API (`app.customCss`, `vault.config`).
 *  Baustein 2 der Theme-Quelle (Runde C, Welle 42); die Werte dazu liest `theme-probe`, die Auswahl führt `theme-source-store`.
 *
 *  **Namen und Dateien sind fremd** (Themes aus dem Netz, `appearance.json` aus einem synchronisierten Vault, `theme: obsidian:<Name>` aus einer Notiz). Ein Name wird deshalb
 *  **nie zu einem Pfad zusammengesetzt**: {@link readInstalledTheme} sucht ihn in der Liste, die aus den Ordnern unter `themes/` entsteht. Was der Adapter listet, wird auf den
 *  letzten Abschnitt gekürzt und muss {@link isThemeName} bestehen.
 *
 *  Gemessen an Obsidian 1.15.1 (Pilot `theme-probe`, Welle 42): `appearance.json` nennt ein neu gewähltes Theme erst rund 1,1 s nach dem Wechsel, `css-change` feuert schon nach
 *  rund 0,1 s. Wer auf `css-change` hin liest, wartet mindestens {@link APPEARANCE_SETTLE_MS}. Ein genanntes, aber nicht (mehr) installiertes Theme kommt vor
 *  ({@link ActiveTheme.missing}).
 *
 *  Name eines Themes ist der Manifest-Name; steht dort nichts Brauchbares, der Ordnername. Ein Theme ohne lesbares Manifest oder ohne `theme.css` und ein zweiter Ordner
 *  mit demselben Namen werden nicht gelistet, aber mit Pfad und Grund gemeldet (CORE-DATA-01). */

/** Wartezeit nach `css-change`, bis `appearance.json` den neuen Stand trägt (gemessen bis rund 1,07 s). */
export const APPEARANCE_SETTLE_MS = 1500;

export interface InstalledTheme {
  /** Manifest-Name, sonst Ordnername. */
  name: string;
  /** Ordnername unter `themes/`. */
  folder: string;
  cssPath: string;
  version?: string;
  author?: string;
}

export interface ThemeListing {
  themes: InstalledTheme[];
  unreadable: { path: string; reason: string }[];
}

export type ThemeScheme = "light" | "dark" | "system" | "";

export interface ThemeAppearance {
  /** `""`: Obsidians Standard-Theme. */
  theme: string;
  /** `#rrggbb` (auch `#rgb`/`#rrggbbaa`) oder `""`: Obsidians Akzent. */
  accentColor: string;
  /** `""`: nicht gesetzt (Obsidian folgt dann dem System). */
  scheme: ThemeScheme;
  /** Die Datei war da, ließ sich aber nicht lesen oder ist kein JSON-Objekt; die übrigen Felder sind dann leer. */
  error?: string;
}

export interface ActiveTheme {
  appearance: ThemeAppearance;
  /** Das gewählte Theme in der Liste; `null` beim Standard und bei einem fehlenden. */
  installed: InstalledTheme | null;
  /** `appearance.json` nennt ein Theme, das nicht installiert ist. */
  missing: boolean;
}

type ReadAdapter = Pick<DataAdapter, "exists" | "list" | "read">;

const MAX_NAME = 255;

/** Ein Verbinder (U+200D) zwischen zwei Bildzeichen, wie ihn zusammengesetzte Emoji tragen (👨‍💻, 🏳️‍🌈). */
const EMOJI_JOINER = /(\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)\u200D(?=\p{Extended_Pictographic})/gu;

/** Schriften, in denen ein Verbinder zur Rechtschreibung gehört (persisch, urdu, indische Schriften). */
const JOINING = "\\p{scx=Arabic}\\p{scx=Syriac}\\p{scx=Devanagari}\\p{scx=Bengali}\\p{scx=Gurmukhi}\\p{scx=Gujarati}\\p{scx=Oriya}\\p{scx=Tamil}\\p{scx=Telugu}\\p{scx=Kannada}\\p{scx=Malayalam}\\p{scx=Sinhala}";

/** Ein Verbinder (U+200C, U+200D) hinter einem Buchstaben oder Zeichen und vor einem Buchstaben einer solchen Schrift. */
const SCRIPT_JOINER = new RegExp(`(?<=(?=[\\p{L}\\p{M}])[${JOINING}])[\\u200C\\u200D](?=(?=\\p{L})[${JOINING}])`, "gu");

/** Variantenwähler (Emoji und Text, Ideogramm-Folgen, mongolisch): erlaubt nur unmittelbar hinter einem sichtbaren Zeichen (nicht am Anfang, nicht nach Leerraum oder einem Füllzeichen, nie doppelt). */
const VARIATION = "\\uFE00-\\uFE0F\\u180B-\\u180D\\u{E0100}-\\u{E01EF}";
const VARIATION_AFTER_VISIBLE = new RegExp(`(?<=[^\\p{Default_Ignorable_Code_Point}\\s])[${VARIATION}]`, "gu");

/** Ein einzelnes sichtbares Pfad-Segment: nicht leer, nicht nur Leerraum, kein `/` oder `\`, nicht `.`/`..`, höchstens 255 Zeichen, keine Steuerzeichen und keine
 *  unsichtbaren Format- oder Richtungszeichen (`\p{Cf}`: Nullbreite, weiches Trennzeichen, Bidi) und Füllzeichen (`\p{Default_Ignorable_Code_Point}`: Hangul-Füller U+3164 und U+FFA0, U+034F; dazu das leere Braille-Zeichen U+2800), mit denen zwei gleich aussehende Namen entstünden. Variantenwähler (U+FE0F und Verwandte) bleiben erlaubt, aber nur hinter einem sichtbaren Zeichen. Erlaubt bleibt
 *  U+200D innerhalb eines zusammengesetzten Emoji und U+200C/U+200D zwischen Buchstaben von Schriften, die sie brauchen (persisch, indisch), nie zwischen lateinischen; Flaggen aus Tag-Zeichen (englische oder schottische Flagge) fallen mit weg. */
export function isThemeName(name: unknown): name is string {
  if (typeof name !== "string" || name.length > MAX_NAME || name.trim() === "") return false;
  return name !== "." && name !== ".." && !/[/\\\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(name.replace(EMOJI_JOINER, "$1").replace(SCRIPT_JOINER, "").replace(VARIATION_AFTER_VISIBLE, ""));
}

/** Der Themes-Ordner unter `app.vault.configDir`. */
export function themesDir(configDir: string): string {
  return `${normalizeVaultDir(configDir)}/themes`;
}

const text = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

export async function listInstalledThemes(adapter: ReadAdapter, configDir: string): Promise<ThemeListing> {
  const dir = themesDir(configDir);
  const out: ThemeListing = { themes: [], unreadable: [] };
  if (!(await adapter.exists(dir))) return out;
  const folders = (await adapter.list(dir)).folders.map((p) => p.split("/").pop() ?? "").sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const seen = new Set<string>();
  for (const folder of folders) {
    const path = `${dir}/${folder}`;
    if (!isThemeName(folder)) {
      out.unreadable.push({ path, reason: "the folder name is not usable as a theme name" });
      continue;
    }
    const cssPath = `${path}/theme.css`;
    try {
      const manifest: unknown = JSON.parse(await adapter.read(`${path}/manifest.json`));
      if (!isPlainObject(manifest)) throw new Error("manifest.json is not an object");
      if (!(await adapter.exists(cssPath))) throw new Error("theme.css is missing");
      const named = manifest.name;
      const name = isThemeName(named) ? named : folder;
      if (seen.has(name)) throw new Error(`a theme named "${name}" is already listed`);
      seen.add(name);
      const version = text(manifest.version);
      const author = text(manifest.author);
      out.themes.push({ name, folder, cssPath, ...(version !== undefined ? { version } : {}), ...(author !== undefined ? { author } : {}) });
    } catch (e) {
      out.unreadable.push({ path, reason: errorMessage(e) });
    }
  }
  out.themes.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

const ACCENT = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SCHEMES: ReadonlyMap<unknown, ThemeScheme> = new Map([["moonstone", "light"], ["obsidian", "dark"], ["system", "system"]]);

/** `appearance.json` in der erwarteten Form. Ohne Datei: Standard-Theme, ohne Fehler. */
export async function readThemeAppearance(adapter: ReadAdapter, configDir: string): Promise<ThemeAppearance> {
  const path = `${normalizeVaultDir(configDir)}/appearance.json`;
  const empty: ThemeAppearance = { theme: "", accentColor: "", scheme: "" };
  try {
    if (!(await adapter.exists(path))) return empty;
    const raw: unknown = JSON.parse(await adapter.read(path));
    if (!isPlainObject(raw)) return { ...empty, error: "appearance.json is not an object" };
    return {
      theme: isThemeName(raw.cssTheme) ? raw.cssTheme : "",
      accentColor: typeof raw.accentColor === "string" && ACCENT.test(raw.accentColor) ? raw.accentColor : "",
      scheme: SCHEMES.get(raw.theme) ?? "",
    };
  } catch (e) {
    return { ...empty, error: errorMessage(e) };
  }
}

/** Der Eintrag zum Namen: erst der Manifest-Name, dann der Ordnername. */
export function findInstalledTheme(themes: readonly InstalledTheme[], name: string): InstalledTheme | null {
  return themes.find((t) => t.name === name) ?? themes.find((t) => t.folder === name) ?? null;
}

/** Ein installiertes Theme samt CSS; `null`, wenn es keins mit diesem Namen gibt. Ein Lesefehler an `theme.css` wirft. */
export async function readInstalledTheme(adapter: ReadAdapter, configDir: string, name: string): Promise<{ theme: InstalledTheme; css: string } | null> {
  const theme = findInstalledTheme((await listInstalledThemes(adapter, configDir)).themes, name);
  return theme === null ? null : { theme, css: await adapter.read(theme.cssPath) };
}

export async function readActiveTheme(adapter: ReadAdapter, configDir: string): Promise<ActiveTheme> {
  const appearance = await readThemeAppearance(adapter, configDir);
  if (appearance.theme === "") return { appearance, installed: null, missing: false };
  const installed = findInstalledTheme((await listInstalledThemes(adapter, configDir)).themes, appearance.theme);
  return { appearance, installed, missing: installed === null };
}
