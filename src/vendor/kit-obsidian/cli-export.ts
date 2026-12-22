// vendored from obsidian-kit@0.160.0, src/obsidian/cli-export.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { CliActionError, cliStateText } from "../kit/cli-contract";
import { normalizeOutputDestination, type OutputDestination } from "../kit/output-target";

/** Was die Exporter am Obsidian-CLI gemeinsam sagen: die Namen der Ausgabeziele und drei Ablehnungen.
 *
 *  Träger (gelesen am 2026-12-13, je `obsidian/cli.ts`): epub-exporter, letterhead, paperize, hypertext-exporter, three-d-codeblocks. Die Texte sind byte-gleich zu epub-exporter.
 *  Benannte Unterschiede:
 *  - **Verdecktes Fenster** (epub: „chapters“, hypertext: „notes“): das Substantiv ist Parameter.
 *  - **Anhangpfad**: paperize rät zu `overwrite` (sein Bestätigungs-Schalter): `run`. three-d-codeblocks hat keine Einstellung „Ausgabeziel“: `otherDestination: false`.
 *    letterhead sagte „output target“; ein Grund steht nirgends, es gilt „output destination“ (so heißt die Einstellungszeile des Kits).
 *  - Eigene Sätze bleiben beim Plugin: hypertext-exporters Prüf-Aktion („there is no page in the vault to compare with“) und sein „gives no usable path“. */
export const CLI_DESTINATION_NAMES: Readonly<Record<OutputDestination, string>> = {
  besideNote: "beside-note",
  attachmentFolder: "attachment-folder",
  customFolder: "custom-folder",
  share: "share",
};

/** Ein gespeichertes Ziel unter seinem CLI-Namen, alte Namen (`nextToNote` …) übernommen; ein unbekannter Wert steht einzeilig und gekürzt da. */
export function cliDestinationName(destination: string): string {
  const known = normalizeOutputDestination(destination);
  return known === null ? cliStateText(String(destination)) : CLI_DESTINATION_NAMES[known];
}

/** Das Ziel ist „Teilen“: kein Ort im Vault, und das Teilen-Blatt wäre ein Dialog. */
export function cliShareRefusal(): CliActionError {
  return new CliActionError(
    "refused",
    'the output destination is "Share / open in another app", which opens a dialog of the system',
    'Change "Output destination" in the settings of the plugin to a place in the vault.',
  );
}

/** Ein verdecktes Fenster zeichnet nicht; `content` ist, was fehlen würde („chapters“, „notes“). */
export function cliHiddenWindowRefusal(content: string): CliActionError {
  return new CliActionError("refused", `the Obsidian window is hidden, so the ${content} would not be drawn`, "Bring the window to the front and run it again.");
}

export interface CliAttachmentPathOptions {
  /** Anfang des Hinweises. Vorgabe „Run without dry-run“. */
  run?: string;
  /** `false`: das Plugin hat kein wählbares Ausgabeziel. Vorgabe `true`. */
  otherDestination?: boolean;
}

/** Ein Probelauf kann den Pfad im Anhang-Ordner nicht nennen, ohne dass Obsidian dabei etwas anlegt. */
export function cliAttachmentPathRefusal(options: CliAttachmentPathOptions = {}): CliActionError {
  const run = options.run ?? "Run without dry-run";
  return new CliActionError(
    "refused",
    "the path in the attachment folder cannot be told without Obsidian creating it: the attachment setting cannot be read, or the folder is missing and Obsidian would rewrite the file name",
    options.otherDestination === false ? `${run}, or create the attachment folder first.` : `${run}, create the attachment folder first, or choose another output destination.`,
  );
}
