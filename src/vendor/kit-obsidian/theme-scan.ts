// vendored from obsidian-kit@0.170.0, src/obsidian/theme-scan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App, DataAdapter } from "obsidian";
import { normalizeFolder } from "../kit/folder-hide";
import { ensureDir } from "../kit/ensure-dir";
import { errorMessage } from "../kit/error-message";
import { themeSourcesFromFiles, type ThemeFile } from "../kit/theme-registry";
import { reservePath } from "./path-reservation";

/** Der Ordner-Scan der Themen-Mischregel (`theme-registry` in code-kit): die `.css`-Dateien eines Vault-Ordners als `{ key, css }`, sortiert nach Dateiname.
 *  Die reine Hälfte (Schlüssel aus dem Dateinamen, Sortierung, Mischregel, Direktiven) liegt in code-kit `pure/theme-registry`; hier steht, was eine Annahme über den Vault trägt:
 *  der Ordnername wird normalisiert (`normalizeFolder`: schließende Schrägstriche weg, führende bleiben), der Adapter listet und liest.
 *
 *  Grenzen, jede mit Grund:
 *  - **Eine unlesbare Datei wird übersprungen, aber gezählt zurückgegeben** (`unreadable` mit Pfad und Grund), nie still verworfen: der Aufrufer meldet „2 Themen nicht gelesen“,
 *    statt dass ein Thema ohne Spur fehlt (CORE-DATA-01).
 *  - Gelesen werden nur Dateien mit der Endung `.css` (ohne Rücksicht auf Groß- und Kleinschreibung): ein Bild oder eine Notiz im Ordner wird nicht geöffnet.
 *  - Ein leerer Ordnername oder ein Ordner, den es nicht gibt, ist kein Fehler, sondern keine Themen (`themes: []`, `unreadable: []`); ein Fehler beim Auflisten
 *    (Recht fehlt, Adapter kaputt) wird nicht verschluckt, er wirft.
 *  - Es wird **nicht** rekursiv gelesen: Unterordner gehören nicht zum Themen-Ordner (so lesen es slide-deck und hypertext-exporter).
 *  - Der Adapter kommt vom Aufrufer (`app.vault.adapter`); die Funktion sieht nur `exists`, `list` und `read`, ein Fake-Adapter genügt im Test.
 *
 *  Herkunft: slide-deck `src/theme-source.ts:7-24` (`scanThemeFiles`, bestes Exemplar; dort ohne die Rückgabe der unlesbaren Dateien), hypertext-exporter `src/obsidian/settings.ts:13` (`themesFolder`,
 *  noch ohne Leser). Fünfzeiler im Kopf von `themeSourcesFromFiles` (code-kit `ck40b`, Welle 40).
 *  @example
 *  const { themes, unreadable } = await scanThemeFiles(app.vault.adapter, settings.themesFolder);
 *  const users = themes.map((t) => userEntry(t.key, t.css));
 */
export interface ThemeScan {
  /** Die gelesenen Themen, sortiert nach Dateiname (Reihenfolge der Mischregel in code-kit). */
  themes: { key: string; css: string }[];
  /** Dateien mit Endung `.css`, die der Adapter nicht lesen konnte: Pfad und Grund. */
  unreadable: { path: string; reason: string }[];
}

export async function scanThemeFiles(adapter: Pick<DataAdapter, "exists" | "list" | "read">, folder: string): Promise<ThemeScan> {
  const dir = normalizeFolder(folder);
  if (!dir || !(await adapter.exists(dir))) return { themes: [], unreadable: [] };
  const files: ThemeFile[] = [];
  const unreadable: ThemeScan["unreadable"] = [];
  for (const path of (await adapter.list(dir)).files) {
    if (!/\.css$/i.test(path)) continue;
    try {
      files.push({ name: path.split("/").pop() ?? path, content: await adapter.read(path) });
    } catch (e) {
      unreadable.push({ path, reason: errorMessage(e) });
    }
  }
  return { themes: themeSourcesFromFiles(files), unreadable };
}

/** Der Schreibteil zum Scan: legt `header + css` als `<key>.css` in den Themen-Ordner und überschreibt nichts (bei belegtem Namen `<key>-copy.css`, `<key>-copy2.css`, …).
 *  Ein `key` mit `/`, `\` oder `..` wird abgelehnt (er führte aus dem Ordner). Jeder Kandidat wird vor der Prüfung reserviert (`path-reservation`), weil zwei gleichzeitige Aufrufe (Doppelklick) sonst denselben Namen schreiben: der Adapter
 *  überschreibt still. Der Ordner entsteht bei Bedarf; `header` ist der Kopfkommentar des Aufrufers. Liefert den geschriebenen Pfad. */
export async function writeThemeFile(app: App, folder: string, key: string, css: string, header = ""): Promise<string> {
  if (/[\\/]|\.\./.test(key)) throw new Error(`theme key is not a file name: ${key}`);
  const adapter = app.vault.adapter;
  const dir = normalizeFolder(folder);
  if (dir) await ensureDir(adapter, dir);
  const pathFor = (name: string) => (dir ? `${dir}/${name}` : name);
  for (let n = 0; ; n++) {
    const path = pathFor(n === 0 ? `${key}.css` : `${key}-copy${n > 1 ? n : ""}.css`);
    const release = reservePath(app, path);
    if (release === null) continue; // ein anderer Aufruf schreibt gerade diesen Namen
    try {
      if (await adapter.exists(path)) continue;
      await adapter.write(path, header + css);
      return path;
    } finally {
      release();
    }
  }
}
