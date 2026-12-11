// vendored from obsidian-kit@0.149.0, src/obsidian/export-output.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Ziel der Ausgabe, Schreiber (Welle 36, h2b, Bestellung 13 der Design-Linie hypertext; gehoben aus epub-exporter@e6f3a42 `src/obsidian/output.ts` `writeEpub`).
//
// Nimmt Bytes, einen Basisnamen und eines der vier Ziele (`OutputDestination`, reiner Teil in `src/pure/output-target.ts`) und schreibt:
//   - `besideNote`, `attachmentFolder`, `customFolder`: über die Vault-API in den aufgelösten Pfad, der Ordner wird angelegt, eine vorhandene Datei wird ABBRUCHSICHER ersetzt (`replaceFileSafely`: `.tmp`, Zurücklesen,
//     `.prev`, `rename`; der Träger schrieb mit `writeBinary` in die Zieldatei, das kürzt sie zuerst auf 0 Bytes) oder, mit `ifExists: "number"`, unter dem ersten freien Namen daneben (`Buch 2.epub`);
//   - `share`: `shareExport` (versteckter Ordner, Teilen-Blatt, sonst Standard-App). Die Texte dazu gehören dem Aufrufer.
// Gleichzeitige Exporte (Welle 40, kw40e Teil C, Task „export-output ifExists number …“): `number` und `version` wählen den Namen mit `firstFreeNameAsync` bzw. der Zählung und reservieren ihn danach synchron über
// `reservePath` (`path-reservation`); wer den Pfad nicht bekommt, nimmt den nächsten. Obsidians Adapter meldet zwei gleichzeitige Schreiber nicht (gemessen 1.15, wie bei `createNote`): ohne Reservierung nahmen beide
// „Buch.epub“, und der zweite ersetzte den ersten. `replace` auf denselben Pfad läuft nacheinander (ein Wartender holt die Reservierung nach der Freigabe), weil `replaceFileSafely` einen Zwischennamen je Ziel nutzt.
// Die Reservierung wird im `finally` freigegeben. Benannte Grenze: ein Schreiber, der den Adapter selbst ruft, sieht sie nicht.
// `ifExists: "version"` (Vorlage obsidian-paperize `src/obsidian/output.ts:resolveVersionedOutputPath`): zählt `nameFor(1)`, `nameFor(2)` … bis der Pfad frei ist (nur `besideNote`, `customFolder`; bei `attachmentFolder` hat Obsidian die
// Kollision schon aufgelöst, ein zweiter Zähler ergäbe „Bericht v1 1.pdf“ — Obsidian gewinnt, `baseName` ist dort `nameFor(1)`). Unterschiede zu paperize, mit Grund: der Aufrufer wählt `version` selbst (paperize prüfte, ob das Schema
// `{version}` enthält: das ist Sache des Aufrufers, der den Namen baut); geschrieben wird abbruchsicher (paperize schrieb mit `writeBinary` in die Zieldatei, das kürzt sie zuerst); ein geschützter Pfad gilt als belegt.
// `confirmReplace` (Vorlage `confirmReplace` ebenda): bei `ifExists: "replace"` und vorhandener Datei, vor jedem Schreiben und ohne Reservierung (ein hängender Dialog hält keinen anderen Export auf); `false` ergibt
// `{ ok: false, cancelled: true }`. `resolveExportPath` löst denselben Pfad ohne Schreiben auf (paperize fragt vor dem Rendern).
// Der Baustein zeigt selbst nichts an: der Träger rief hier `new Notice(…)` mit seinem Text; das Ergebnis trägt `path` und `replaced`, der Aufrufer zeigt, was er will. Schreibt `share` etwas, zeigt `shareExport`
// seine Meldungen (Fertig, Fehler) selbst, wie bisher.
// Wirft nie: ein Fehler des Adapters kommt als `{ ok: false, message }`; die Zieldatei ist dann unberührt oder die alte Fassung liegt vollständig vor (Weg und Abbruchpunkte: `replace-file-safely.ts`).
import type { App } from "obsidian";
import { firstFreeNameAsync } from "../kit/filename-policy";
import { errorMessage } from "../kit/error-message";
import { outputFileName, resolveOutputPath, type OutputDestination } from "../kit/output-target";
import { pathReserved, reservePath } from "./path-reservation";
import { replaceFileSafely } from "./replace-file-safely";
import { shareExport, type ShareExportResult, type ShareExportStrings } from "./share-export";

export interface ExportOutputOptions {
  destination: OutputDestination;
  /** Name ohne Endung, roh; wird bereinigt (`sanitizeBase`). */
  baseName: string;
  /** Endung mit Punkt (`.epub`, `.pdf`, `.html`). */
  extension: string;
  mime: string;
  /** Ordner der Notiz, `""` für die Wurzel. */
  noteDir: string;
  customFolder: string;
  /** Aufgelöster Anhangspfad, nur für `attachmentFolder` gelesen. */
  attachmentPath: string;
  fallbackName?: string;
  /** Die Datei am Zielpfad gibt es schon: `replace` (Vorgabe) ersetzt sie abbruchsicher; `number` schreibt unter dem ersten freien Namen daneben (`Buch 2.epub`); `version` zählt `nameFor(1)`, `nameFor(2)` …
   *  bis der Pfad frei ist (nur `besideNote` und `customFolder`; bei `attachmentFolder` gilt der aufgelöste Pfad). Für `share` ohne Wirkung (der Ordner wird dort geleert). */
  ifExists?: "replace" | "number" | "version";
  /** Der Name der n-ten Fassung (ab 1), roh, ohne Endung; Pflicht bei `ifExists: "version"`. */
  nameFor?: (version: number) => string;
  /** Wird bei `ifExists: "replace"` mit dem Pfad gerufen, wenn dort schon eine Datei liegt; `false` bricht ab (`{ ok: false, cancelled: true }`). */
  confirmReplace?: (path: string) => Promise<boolean>;
  /** Nur für `share` nötig: der versteckte Ordner (`.epub-export`) und die Texte. */
  share?: { dir: string; strings?: ShareExportStrings };
}

export type ExportOutputResult =
  /** `baseName`: der Name ohne Endung, unter dem geschrieben wurde — bei `version` die gezählte Fassung (`nameFor(n)`), bei `number` der Stamm des Pfads (`Buch 2`), sonst der Name der Optionen. */
  | { ok: true; destination: Exclude<OutputDestination, "share">; path: string; replaced: boolean; baseName: string }
  | { ok: true; destination: "share"; share: ShareExportResult }
  | { ok: false; message: string; cancelled?: true };

/** Versuche, einen freien, reservierbaren Pfad zu bekommen, bevor aufgegeben wird (jeder Fehlversuch heißt: ein anderer Export war schneller). */
const RESERVE_TRIES = 50;
const VERSION_LIMIT = 10_000;

export interface ResolvedExportPath { path: string | null; baseName: string; exists: boolean }

/** Der Stamm eines Dateinamens ohne Endung, aus einem Pfad. */
function stemOf(path: string, extension: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.toLowerCase().endsWith(extension.toLowerCase()) ? file.slice(0, file.length - extension.length) : file;
}

/** Wählt Pfad und Namen nach `ifExists`; `taken` sagt, was als belegt gilt. Wirft bei `version` ohne `nameFor`. */
async function choose(o: ExportOutputOptions, taken: (p: string) => Promise<boolean>): Promise<{ path: string; baseName: string }> {
  const wanted = resolveOutputPath(o.destination, o);
  // Nur `share` liefert null; die Aufrufer fangen es vorher ab, die Prüfung hält den Typ ehrlich.
  if (wanted === null) throw new Error("Kein Ausgabepfad.");
  if (o.ifExists === "version") {
    if (o.nameFor === undefined) throw new Error("ifExists \"version\" braucht nameFor.");
    if (o.destination === "attachmentFolder") return { path: wanted, baseName: o.nameFor(1) };
    for (let v = 1; v <= VERSION_LIMIT; v++) {
      const baseName = o.nameFor(v);
      const path = resolveOutputPath(o.destination, { ...o, baseName });
      if (path === null) throw new Error("Kein Ausgabepfad.");
      if (!(await taken(path))) return { path, baseName };
    }
    throw new Error(`Kein freier Name nach ${String(VERSION_LIMIT)} Fassungen.`);
  }
  if (o.ifExists === "number") {
    const path = await firstFreeNameAsync(wanted, "file", taken);
    return { path, baseName: stemOf(path, o.extension) };
  }
  return { path: wanted, baseName: o.baseName };
}

/** Der Pfad, den `writeExportOutput` mit denselben Optionen wählen würde, ohne etwas zu schreiben oder zu reservieren: für eine Rückfrage vor dem Rendern. `exists` sagt, ob am Pfad schon eine Datei liegt
 *  (bei `number` und `version` ist er frei, `exists` also `false`); ein Pfad, den ein anderer Export gerade reserviert hat, gilt als belegt. Für `share` `path: null`. Anders als `writeExportOutput` wirft sie bei einem
 *  Aufruffehler (`version` ohne `nameFor`, eine Endung, die keine ist): der Aufrufer fragt vor dem Rendern und fängt das dort. */
export async function resolveExportPath(app: App, o: ExportOutputOptions): Promise<ResolvedExportPath> {
  if (o.destination === "share") return { path: null, baseName: o.baseName, exists: false };
  const adapter = app.vault.adapter;
  const taken = async (p: string): Promise<boolean> => pathReserved(app, p) !== null || (await adapter.exists(p));
  const { path, baseName } = await choose(o, taken);
  return { path, baseName, exists: await adapter.exists(path) };
}

export async function writeExportOutput(app: App, bytes: Uint8Array, o: ExportOutputOptions): Promise<ExportOutputResult> {
  let release: (() => void) | null = null;
  try {
    if (o.destination === "share") {
      if (o.share === undefined) return { ok: false, message: "Für das Ziel „share“ fehlt der Ordner (`share.dir`)." };
      const fileName = outputFileName(o.baseName, o.extension, o.fallbackName);
      const result = await shareExport(app, bytes, { dir: o.share.dir, fileName, mime: o.mime, strings: o.share.strings });
      // `shareExport` hat seine eigene Fehlermeldung schon gezeigt; hier nur der Befund für den Aufrufer.
      if (result.outcome === "failed") return { ok: false, message: errorMessage(result.error) };
      return { ok: true, destination: "share", share: result };
    }
    const adapter = app.vault.adapter;
    const taken = async (p: string): Promise<boolean> => pathReserved(app, p) !== null || (await adapter.exists(p));
    let chosen: { path: string; baseName: string } | null = null;
    if (o.ifExists === "number" || o.ifExists === "version") {
      // Reservieren ohne `await` zwischen Prüfung und Reservierung; danach noch einmal auf der Platte nachsehen: ein anderer Export kann den Namen fertig geschrieben und freigegeben haben.
      for (let i = 0; i < RESERVE_TRIES && chosen === null; i++) {
        const c = await choose(o, taken);
        // `attachmentFolder` mit `version` liefert den aufgelösten Pfad, der schon existieren kann (Obsidian gewinnt): dort wird ersetzt wie bei `replace`.
        release = reservePath(app, c.path);
        if (release === null) continue;
        if (o.ifExists === "number" || o.destination !== "attachmentFolder") {
          if (await adapter.exists(c.path)) { release(); release = null; continue; }
        }
        chosen = c;
      }
      if (chosen === null) return { ok: false, message: "Kein freier Ausgabepfad: andere Exporte belegen die Namen." };
    } else {
      const c = await choose(o, taken);
      if (o.confirmReplace !== undefined && (await adapter.exists(c.path)) && !(await o.confirmReplace(c.path))) return { ok: false, message: "Abgebrochen.", cancelled: true };
      // Gleichzeitiges Ersetzen derselben Datei läuft nacheinander: wer den Pfad nicht bekommt, wartet auf die Freigabe.
      for (let i = 0; i < RESERVE_TRIES && release === null; i++) {
        release = reservePath(app, c.path);
        if (release === null) await pathReserved(app, c.path);
      }
      if (release === null) return { ok: false, message: "Der Ausgabepfad bleibt von einem anderen Export belegt." };
      chosen = c;
    }
    const replaced = await adapter.exists(chosen.path);
    const written = await replaceFileSafely(adapter, chosen.path, bytes);
    if (!written.ok) return { ok: false, message: written.message };
    return { ok: true, destination: o.destination, path: chosen.path, replaced, baseName: chosen.baseName };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  } finally {
    release?.();
  }
}
