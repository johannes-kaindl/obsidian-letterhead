// vendored from obsidian-kit@0.149.0, src/obsidian/output-destination-setting.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// obsidian-kit/src/obsidian/output-destination-setting.ts
//
// „Ausgabeziel“ der Export-Plugins (Welle 42, Task „Ausgabeziel der Exporte als gemeinsamer Wert“): die Auswahlzeile samt Ordnerzeile und die Lesefunktion. Wortlaut wie epub-exporter,
// aus dieser einen Quelle. Werte sind `OutputDestination` (`pure/output-target`), der Schreibweg bleibt `resolveOutputPath` / `export-output`.
//
// Vertrag:
// - **Gemeinsamer Wert vor eigenem**, je Schlüssel (`outputDestination`, `outputFolder`, Anbieter Settings Assistant). Gemeinsam gesetzt ist die Zeile gesperrt, zeigt den gemeinsamen Wert und sagt,
//   wo er verwaltet wird; die eigene Einstellung bleibt unberührt.
// - **Alte Namen** (`nextToNote`, `beside-entry`, `folder`) werden beim Lesen übernommen (`normalizeOutputDestination`); umgeschrieben wird erst, wenn der Nutzer wählt. Der eigene Ordner geht
//   unverändert durch.
// - Ein Träger bietet alle vier Ziele an: der gemeinsame Wert kann jedes sein.
// Gelesen wird beim Export mit `readOutputTarget`, nie direkt aus den Einstellungen.
import { Notice, type App, type Component, type Setting, type SettingDefinitionRender } from "obsidian";
import { errorMessage } from "../kit/error-message";
import { normalizeOutputDestination, OUTPUT_DESTINATIONS, type OutputDestination } from "../kit/output-target";
import { FolderSuggest } from "./folder-suggest";
import { fillText, kitTexts } from "./setting-status";
import { readSharedSetting, watchSharedSetting } from "./shared-settings";

/** Die vier Ziele heißen wie ihre Werte: `texts[destination]` ist der Kurzwert für eine Übersicht. */
export type OutputDestinationTexts = Record<OutputDestination, string> & {
  name: string;
  desc: string;
  folderName: string;
  folderDesc: string;
  /** Beschreibung beider Zeilen, wenn der Wert gemeinsam gesetzt ist. */
  shared: string;
  /** Meldung nach gescheitertem Speichern; `{message}`. */
  saveFailed: string;
};

export const OUTPUT_DESTINATION_TEXTS_EN: OutputDestinationTexts = {
  name: "Output destination",
  desc: "Where exported files go.",
  besideNote: "Beside the note",
  attachmentFolder: "Attachment folder",
  customFolder: "Custom folder",
  share: "Share / open in another app",
  folderName: "Custom folder",
  folderDesc: "Vault folder exported files are saved to.",
  shared: "Managed in the Settings Assistant plugin (shared values).",
  saveFailed: "Could not save: {message}",
};

export const OUTPUT_DESTINATION_TEXTS_DE: OutputDestinationTexts = {
  name: "Ausgabeziel",
  desc: "Wohin exportierte Dateien gehen.",
  besideNote: "Neben der Notiz",
  attachmentFolder: "Anhang-Ordner",
  customFolder: "Eigener Ordner",
  share: "Teilen / in anderer App öffnen",
  folderName: "Eigener Ordner",
  folderDesc: "Vault-Ordner, in dem exportierte Dateien gespeichert werden.",
  shared: "Wird im Plugin Settings Assistant verwaltet (gemeinsame Werte).",
  saveFailed: "Speichern fehlgeschlagen: {message}",
};

/** Die Texte von `lang` (Vorgabe Englisch), die angegebenen Felder ersetzt. */
export function resolveOutputDestinationTexts(override?: Partial<OutputDestinationTexts> & { lang?: "en" | "de" }): OutputDestinationTexts {
  return kitTexts({ en: OUTPUT_DESTINATION_TEXTS_EN, de: OUTPUT_DESTINATION_TEXTS_DE }, override);
}

export interface OutputTarget {
  destination: OutputDestination;
  /** Der Ordner für `customFolder`; ein gemeinsamer ist geprüft, ein eigener unverändert. */
  folder: string;
  /** `true`: der Wert kommt vom Settings Assistant, die eigene Einstellung wirkt nicht. */
  destinationShared: boolean;
  folderShared: boolean;
}

/** Das geltende Ziel: gemeinsam vor eigenem. `own.destination` ist der gespeicherte Wert, auch ein alter Name; ohne brauchbaren gilt `fallback`. */
export function readOutputTarget(app: App, own: { destination: unknown; folder: string }, fallback: OutputDestination = "besideNote"): OutputTarget {
  const destination = readSharedSetting(app, "outputDestination", "");
  const folder = readSharedSetting(app, "outputFolder", "");
  return {
    destination: destination.shared ? (destination.value as OutputDestination) : normalizeOutputDestination(own.destination) ?? fallback,
    folder: folder.shared ? folder.value : own.folder,
    destinationShared: destination.shared,
    folderShared: folder.shared,
  };
}

/** Ruft `onChange`, wenn sich Ziel oder Ordner beim Settings Assistant ändern; abgemeldet mit `owner`. */
export function watchOutputTarget(app: App, owner: Component, onChange: () => void): void {
  watchSharedSetting(app, owner, "outputDestination", onChange);
  watchSharedSetting(app, owner, "outputFolder", onChange);
}

export interface OutputDestinationSettingsOptions {
  app: App;
  /** Das eigene gespeicherte Ziel (auch ein alter Name). */
  destination: { value: () => unknown; onChange: (value: OutputDestination) => void | Promise<void> };
  /** Der eigene Ordner. `onChange` kommt je Tastendruck: speichern, kein `update()` (es baute das Feld neu). */
  folder: { value: () => string; onChange: (value: string) => void | Promise<void> };
  /** Vorgabe ohne gespeichertes Ziel; `besideNote`. */
  fallback?: OutputDestination;
  /** Nach einer Wahl, damit die Ordnerzeile erscheint oder verschwindet: `() => this.refreshDomState()`. */
  refresh: () => void;
  /** Ersetzt die Beschreibung der Auswahl (etwa was „Teilen“ im Plugin tut). */
  desc?: string;
  folderDesc?: string;
  lang?: "en" | "de";
  texts?: Partial<OutputDestinationTexts>;
}

/** Die zwei Zeilen „Ausgabeziel“ und „Eigener Ordner“ (Render-Hatches); die zweite ist nur beim Ziel `customFolder` sichtbar. */
export function outputDestinationSettingDefinitions(o: OutputDestinationSettingsOptions): SettingDefinitionRender[] {
  const texts = resolveOutputDestinationTexts({ ...o.texts, lang: o.lang });
  const desc = o.desc ?? texts.desc;
  const folderDesc = o.folderDesc ?? texts.folderDesc;
  const save = (write: () => void | Promise<void>, then: () => void): void => {
    const failed = (e: unknown): void => { new Notice(fillText(texts.saveFailed, { message: errorMessage(e) })); then(); };
    try { void Promise.resolve(write()).then(then, failed); } catch (e) { failed(e); }
  };
  const target = (): OutputTarget => readOutputTarget(o.app, { destination: o.destination.value(), folder: o.folder.value() }, o.fallback);

  const drawDestination = (setting: Setting): void => {
    const now = target();
    setting.setName(texts.name).setDesc(now.destinationShared ? texts.shared : desc);
    setting.addDropdown((d) => {
      for (const value of OUTPUT_DESTINATIONS) d.addOption(value, texts[value]);
      d.setValue(now.destination);
      d.selectEl.setAttribute("aria-label", texts.name);
      if (now.destinationShared) { d.setDisabled(true); return; }
      d.onChange((v) => {
        const value = normalizeOutputDestination(v);
        if (value !== null) save(() => o.destination.onChange(value), o.refresh);
      });
    });
  };

  const drawFolder = (setting: Setting): void => {
    const now = target();
    setting.setName(texts.folderName).setDesc(now.folderShared ? texts.shared : folderDesc);
    setting.addText((t) => {
      t.setValue(now.folder);
      t.inputEl.setAttribute("aria-label", texts.folderName);
      if (now.folderShared) { t.setDisabled(true); return; }
      t.onChange((v) => { save(() => o.folder.onChange(v), () => {}); });
      new FolderSuggest(o.app, t.inputEl);
    });
  };

  return [
    { name: texts.name, desc, render: drawDestination },
    { name: texts.folderName, desc: folderDesc, visible: () => target().destination === "customFolder", render: drawFolder },
  ];
}
