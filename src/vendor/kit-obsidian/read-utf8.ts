// vendored from obsidian-kit@0.174.0, src/obsidian/read-utf8.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Text einer Datei, der wieder geschrieben wird oder an deren Stelle tritt (three-d-codeblocks: `.gltf`, `.edit.gltf`, `.shapes`).
// Obsidian liest eine Datei in einer anderen Kodierung (Latin-1, UTF-16) mit Ersatzzeichen, ohne etwas zu sagen; wer den Text zurückschreibt oder die Datei danach löscht, verliert ihre Umlaute.
// Die Bytes werden nur gelesen, wenn der Text ein Ersatzzeichen trägt. Beim Schreiben in eine Notiz prüft das `editAtomic` selbst.
import type { App, TFile } from "obsidian";
import { strictText } from "../kit/strict-text";

/** Der Text von `file`, oder `null`, wenn die Datei nicht in UTF-8 gespeichert ist. `open`: der Text aus dem offenen Editor, dann wird nur geprüft. Die Meldung baut `noteNotUtf8Text` aus `./write-ports`. */
export async function readUtf8(app: App, file: TFile, open?: string): Promise<string | null> {
  const text = open ?? (await app.vault.read(file));
  if (!text.includes("\uFFFD")) return text;
  return strictText(await app.vault.readBinary(file)) === null ? null : text;
}
