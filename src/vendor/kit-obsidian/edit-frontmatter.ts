// vendored from obsidian-kit@0.171.0, src/obsidian/edit-frontmatter.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Eigenschaften einer Notiz ändern wie `fileManager.processFrontMatter`, aber über `editNote`: im offenen Editor, sonst an der Datei. Obsidians Fassung schreibt nur die Datei; steht in der offenen Notiz
// Ungesichertes, sichert Obsidian danach den alten Kopf darüber, und die Änderung ist ohne Meldung weg (gemessen im echten Obsidian 1.16.2, Welle 50). Lesen und Schreiben des Kopfs folgen Obsidians
// Funktion (gelesen in 1.16.2): `parseYaml`, `fn` ändert die Felder an Ort und Stelle, `stringifyYaml` schreibt den ganzen Kopf neu, ohne Felder entfällt er. Anders als dort verdeckt ein BOM am
// Anfang einer geschlossenen Notiz den Kopf nicht (`editNote` reicht ihn nicht weiter), sonst stünde danach ein zweiter davor. Steht zwischen den Strichen etwas anderes als Eigenschaften, wirft der Aufruf:
// Obsidian überschreibt dort einen Absatz ohne Meldung, und bei einer Liste verliert es die Änderung (gemessen in 1.16.2). Für fremde Notizen, deren Kopf Zeile für Zeile stehen bleiben soll, ist `patchFrontmatter` da.
// Herkunft: koda-agent (Welle 50, Schreibweg).
import { getFrontMatterInfo, parseYaml, stringifyYaml, type App, type TFile } from "obsidian";
import { errorMessage } from "../kit/error-message";
import { getLang } from "../kit/i18n";
import { isRecord } from "../kit/is-record";
import { noteName } from "../kit/rel-path";
import { editNote, type NoteEdit } from "./edit-note";

/** Der Kopf der Notiz lässt sich nicht als Eigenschaften lesen (kaputtes YAML, eine Liste, ein Absatz zwischen zwei Trennlinien); nichts geschrieben. */
export class PropertiesUnreadableError extends Error {
  constructor(readonly path: string, cause: unknown) {
    super(getLang() === "de"
      ? `Die Eigenschaften von „${noteName(path)}“ lassen sich nicht lesen: ${errorMessage(cause)}`
      : `The properties of “${noteName(path)}” cannot be read: ${errorMessage(cause)}`, { cause });
    this.name = "PropertiesUnreadableError";
  }
}

const NO_PROPERTIES = { de: "Zwischen den ersten beiden Zeilen „---“ steht etwas anderes", en: "there is something else between the first two “---” lines" };

/** Der Text mit den Eigenschaften, die `fn` hinterlässt. Wirft bei einem Kopf, der keine Eigenschaften trägt: Ihn als leer zu nehmen, löschte, was dort steht. */
function withProperties(path: string, text: string, fn: (fields: Record<string, unknown>) => void): string {
  const info = getFrontMatterInfo(text);
  let parsed: unknown = null;
  try { if (info.exists) parsed = parseYaml(info.frontmatter); } catch (error) { throw new PropertiesUnreadableError(path, error); }
  if (parsed !== null && parsed !== undefined && !isRecord(parsed)) throw new PropertiesUnreadableError(path, new Error(NO_PROPERTIES[getLang() === "de" ? "de" : "en"]));
  const fields = parsed ?? {};
  fn(fields);
  if (Object.keys(fields).length === 0) return info.exists ? text.slice(info.contentStart) : text;
  const yaml = stringifyYaml(fields);
  // Obsidians `to` zählt den Umbruch vor der schließenden Zeile mit, das der Testfassung nicht.
  return info.exists ? `${text.slice(0, info.from)}${yaml}${text.slice(info.to).replace(/^\r?\n/, "")}` : `---\n${yaml}---\n${text}`;
}

/** Ändert die Eigenschaften der Notiz; der Vertrag ist der von `editNote`: Kehrt es zurück, steht die Änderung auf der Platte, sonst wirft es mit einem Satz, der die Notiz nennt. `fn` darf mehrmals laufen
 *  und bekommt jedes Mal frisch gelesene Felder. Ein Wurf in `fn` schreibt nichts und kommt unverändert an. */
export function editFrontmatter(app: App, note: TFile | string, fn: (fields: Record<string, unknown>) => void): Promise<NoteEdit> {
  return editNote(app, note, (text) => withProperties(typeof note === "string" ? note : note.path, text, fn));
}
