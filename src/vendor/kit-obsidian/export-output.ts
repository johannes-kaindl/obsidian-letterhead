// vendored from obsidian-kit@0.174.0, src/obsidian/export-output.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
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
// Offene Blätter (gemessen 1.15.1, Pilot `export-ersetzen-offen`): der Weg tauscht per `rename`, das Blatt folgt der Datei nach `.prev` und wird beim Entfernen zu einem leeren Tab. `writeExportOutput` merkt sich deshalb
// vor dem Ersetzen die Blätter auf dem Zielpfad und öffnet darin danach wieder dieselbe Ansicht. Nicht über `vault.modifyBinary`: das schriebe in die Zieldatei und gäbe die Abbruchsicherheit auf.
// Vorher speichert er offene `TextFileView`s auf dem Zielpfad (json, shapes, …), damit ein verzögertes Speichern den Export nicht trifft und der ersetzte Stand vollständig war; scheitert das, wird nicht geschrieben.
// `.md` und `.canvas` lehnt der Schreiber in den Vault-Zielen mit `{ ok: false }` ab (Grund am Prüfpunkt); `share` geht in einen versteckten Ordner ohne Blatt und bleibt frei.
// Wirft nie: ein Fehler des Adapters kommt als `{ ok: false, message }`; die Zieldatei ist dann unberührt oder die alte Fassung liegt vollständig vor (Weg und Abbruchpunkte: `replace-file-safely.ts`).
import type { App, ViewState, Workspace, WorkspaceLeaf } from "obsidian";
import { firstFreeNameAsync } from "../kit/filename-policy";
import { errorMessage } from "../kit/error-message";
import { withTimeout, type TimeoutTimers } from "../kit/timeout";
import { outputFileName, resolveOutputPath, type OutputDestination } from "../kit/output-target";
import { pathReserved, reservePath } from "./path-reservation";
import { replaceFileSafely } from "./replace-file-safely";
import { shareExport, type ShareExportOptions, type ShareExportResult } from "./share-export";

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
  /** Nur für `share` nötig: der versteckte Ordner (`.epub-export`), die Texte und weitere eigene Endungen (`ShareExportOptions.ownExtensions`). */
  share?: Pick<ShareExportOptions, "dir" | "strings" | "ownExtensions">;
}

export type ExportOutputResult =
  /** `baseName`: der Name ohne Endung, unter dem geschrieben wurde — bei `version` die gezählte Fassung (`nameFor(n)`), bei `number` der Stamm des Pfads (`Buch 2`), sonst der Name der Optionen. */
  | { ok: true; destination: Exclude<OutputDestination, "share">; path: string; replaced: boolean; baseName: string }
  | { ok: true; destination: "share"; share: ShareExportResult }
  | { ok: false; message: string; cancelled?: true };

/** Die Tab-Gruppe eines Blatts, soweit der Weg sie braucht. */
type LeafGroup = { children?: unknown[]; containerEl?: HTMLElement };

/** Merkt die Blätter, die `path` zeigen (auch Hintergrund-Tabs und Popouts); die Rückgabe öffnet darin wieder dieselbe Ansicht. Ein leer gewordenes Blatt neben weiteren Tabs entfernt Obsidian aus der Gruppe
 *  (gemessen 1.15.1): es entsteht dann an seiner Stelle neu. Was vorn lag, liegt danach wieder vorn. Ohne `workspace` (Tests, kein Fenster) ohne Wirkung. */
function keepLeavesOn(app: App, path: string): (() => Promise<void>) | null {
  const workspace = (app as Partial<App>).workspace;
  const held: { leaf: WorkspaceLeaf; state: ViewState; eState: unknown; shown: boolean; group: LeafGroup | undefined; index: number }[] = [];
  const key = path.toLowerCase();
  // Das Merken ist Komfort: wirft ein fremder View-Typ, wird ohne Wiederöffnen geschrieben statt gar nicht.
  try {
    workspace?.iterateAllLeaves((leaf) => {
      const state = leaf.getViewState();
      const file = state.state?.file;
      if (typeof file !== "string" || file.toLowerCase() !== key) return;
      const group = leaf.parent as unknown as LeafGroup | undefined;
      // Geöffnet wird unter dem geschriebenen Pfad, auch wenn das Blatt ihn anders schrieb.
      held.push({ leaf, state: { ...state, state: { ...state.state, file: path } }, eState: leaf.getEphemeralState() as unknown, shown: leaf.view.containerEl.isShown(), group, index: Math.max(0, group?.children?.indexOf(leaf) ?? 0) });
    });
  } catch {
    held.length = 0;
  }
  // Nichts zu öffnen: auch nichts, worauf mit Zeitgrenze gewartet wird.
  if (held.length === 0) return null;
  return async () => {
    if (workspace === undefined) return;
    const front: WorkspaceLeaf[] = [];
    for (const { leaf: before, state, eState, shown, group, index } of [...held].sort((a, b) => a.index - b.index)) {
      // Ein Blatt, das sich nicht wieder öffnen lässt, darf den geschriebenen Export nicht als gescheitert melden.
      try {
        let leaf = before;
        if (!leaf.view.containerEl.isConnected) {
          leaf = group?.containerEl?.isConnected === true
            ? workspace.createLeafInParent(group as unknown as Parameters<Workspace["createLeafInParent"]>[0], Math.min(index, group.children?.length ?? 0))
            : workspace.getLeaf("tab");
        }
        const now = leaf.getViewState().state?.file;
        if (typeof now !== "string" || now.toLowerCase() !== key) await leaf.setViewState({ ...state, active: false }, eState);
        if (shown) front.push(leaf);
      } catch { /* bleibt zu */ }
    }
    // Erst am Ende: jedes Wiederöffnen kann den vorderen Tab seiner Gruppe wechseln.
    for (const leaf of front) {
      try { await workspace.revealLeaf(leaf); } catch { /* bleibt hinten */ }
    }
  };
}

/** Was eine `TextFileView` vom Speichern zeigt (Form, nicht Klasse: auch fremde Kit-Stände und Test-Attrappen). */
type SavingView = { file?: { path?: string } | null; save?: () => Promise<void>; getViewData?: () => string };

/** Höchste Wartezeit auf das Speichern einer offenen Ansicht und auf einen anderen Export desselben Pfads; danach wird nicht geschrieben. */
const SAVE_TIMEOUT_MS = 10_000;
const RESERVE_TIMEOUT_MS = 30_000;
const timers: TimeoutTimers = { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (id) => { window.clearTimeout(id); } };

/** Speichert vor dem Ersetzen jede offene `TextFileView` auf `path` (ohne Groß-/Kleinschreibung): ihre letzten Eingaben liegen sonst nur im Speicher, und das verzögerte Speichern träfe nach dem Tausch die falsche
 *  Datei oder nichts mehr. `save` wartet ein laufendes Schreiben ab und schreibt nur bei Änderung (gelesen an Obsidian 1.16.2). Wirft, wenn das Speichern wirft oder nicht endet: dann wird nicht ersetzt. */
async function saveOpenViews(app: App, path: string): Promise<void> {
  const workspace = (app as Partial<App>).workspace;
  const key = path.toLowerCase();
  const views: SavingView[] = [];
  try {
    workspace?.iterateAllLeaves((leaf) => {
      // Je Blatt: ein fremder View-Typ darf die übrigen nicht um das Speichern bringen.
      try {
        const view = leaf.view as unknown as SavingView | undefined;
        if (typeof view?.save === "function" && typeof view.getViewData === "function" && view.file?.path?.toLowerCase() === key) views.push(view);
      } catch { /* dieses Blatt nicht */ }
    });
  } catch { /* die bis dahin gefundenen werden gespeichert */ }
  for (const view of views) {
    const saved = await withTimeout(Promise.resolve(view.save?.()), SAVE_TIMEOUT_MS, timers);
    if (saved.timedOut) throw new Error("Die offene Ansicht hat nicht gespeichert; nicht ersetzt.");
  }
}

/** Versuche, einen freien, reservierbaren Pfad zu bekommen, bevor aufgegeben wird (jeder Fehlversuch heißt: ein anderer Export war schneller). */
const RESERVE_TRIES = 50;
const VERSION_LIMIT = 10_000;

export interface ResolvedExportPath { path: string | null; baseName: string; exists: boolean }

const isDocumentPath = (path: string): boolean => /\.(md|canvas)$/i.test(path);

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
  if (isDocumentPath(o.extension) || (o.destination === "attachmentFolder" && isDocumentPath(o.attachmentPath))) throw new Error("Eine Notiz oder ein Canvas ist kein Exportziel (`.md`, `.canvas`).");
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
      const result = await shareExport(app, bytes, { ...o.share, fileName, mime: o.mime });
      // `shareExport` hat seine eigene Fehlermeldung schon gezeigt; hier nur der Befund für den Aufrufer.
      if (result.outcome === "failed") return { ok: false, message: errorMessage(result.error) };
      return { ok: true, destination: "share", share: result };
    }
    // Notizen und Canvas werden nie ersetzt (Opus-Review W48): ein offenes Blatt hält die letzten Eingaben noch ungespeichert, der Tausch legte sie in `.prev` ab und verwarf sie. Wer eine Notiz schreibt, nimmt `vault.modify`.
    const wanted = resolveOutputPath(o.destination, o);
    if (isDocumentPath(o.extension) || (wanted !== null && isDocumentPath(wanted))) return { ok: false, message: "Eine Notiz oder ein Canvas ist kein Exportziel (`.md`, `.canvas`)." };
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
        const busy = release === null ? pathReserved(app, c.path) : null;
        if (busy !== null && (await withTimeout(busy, RESERVE_TIMEOUT_MS, timers)).timedOut) break;
      }
      if (release === null) return { ok: false, message: "Der Ausgabepfad bleibt von einem anderen Export belegt." };
      chosen = c;
    }
    const replaced = await adapter.exists(chosen.path);
    if (replaced) await saveOpenViews(app, chosen.path);
    const reopen = replaced ? keepLeavesOn(app, chosen.path) : null;
    const written = await replaceFileSafely(adapter, chosen.path, bytes);
    // Nur nach Erfolg: sonst lenkte das Wiederöffnen ein Blatt, das der `.prev` gefolgt ist, auf einen Pfad ohne Datei.
    // Die Reservierung hält bis hierher (ein zweiter Export tauschte sonst unter dem Wiederöffnen); hängt ein Blatt, gilt der geschriebene Export trotzdem.
    if (written.ok && reopen !== null) await withTimeout(reopen(), SAVE_TIMEOUT_MS, timers);
    if (!written.ok) return { ok: false, message: written.message };
    return { ok: true, destination: o.destination, path: chosen.path, replaced, baseName: chosen.baseName };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  } finally {
    release?.();
  }
}
