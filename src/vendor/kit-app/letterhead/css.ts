// vendored from obsidian-kit@0.131.0, src/apps/letterhead/css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Letterhead — das CSS des Plugins (Welle 41): die eigenen Regeln, danach die Kit-Konstanten der Bausteine, die der Export zeichnet. Das Kit injiziert kein CSS: das Plugin kopiert `LETTERHEAD_CSS` mit Kopf in seine `styles.css`;
// der Verdrahtungstest des Plugins vergleicht beide. Die eigentliche Brief-Gestaltung entsteht zur Laufzeit in `obsidian/html-engine.ts` und bleibt aus Obsidians CSS heraus.
import { PRINT_TO_PDF_CSS } from "../../kit-obsidian/print-to-pdf";
import { RENDER_NOTE_CSS } from "../../kit-obsidian/render-note";
import { SETTING_BODY_HOST_CSS } from "../../kit-obsidian/setting-body-host";

/** Die eigenen Regeln (Vorschau-Modal, Einstellungszeilen, Druckrahmen). */
export const LETTERHEAD_OWN_CSS = `/* Briefkopf – in-app styles only.
   The actual letter styling is generated at runtime in main.js
   (themes "DIN 5008" + "Modern") and injected into the print/preview
   document, so it stays isolated from Obsidian's own CSS. */

.modal.briefkopf-preview-modal {
  width: min(900px, 96vw);
  max-width: 96vw;
}
.briefkopf-preview-frame {
  width: 100%;
  height: 70vh;
  border: 1px solid var(--background-modifier-border);
  border-radius: 6px;
  background: #ddd;
}
.briefkopf-preview-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 10px;
}
.briefkopf-css-input {
  width: 100%;
  font-family: var(--font-monospace);
}

/* compact frontmatter field reference in the settings tab */
.briefkopf-fm-table {
  margin: 0.4em 0 0.8em;
  border: 1px solid var(--background-modifier-border);
  border-radius: 6px;
  font-size: var(--font-ui-small);
}
.briefkopf-fm-row {
  display: grid;
  grid-template-columns: minmax(110px, 32%) 1fr;
  gap: 10px;
  padding: 5px 10px;
}
.briefkopf-fm-row + .briefkopf-fm-row {
  border-top: 1px solid var(--background-modifier-border);
}
.briefkopf-fm-row code {
  word-break: break-word;
}
.briefkopf-fm-row span {
  color: var(--text-muted);
}

/* The print frame holds the letter while the OS print dialog is open. It is
   parked off-screen rather than hidden with display:none — a display:none frame
   is not laid out, and some engines then print a blank page. */
.letterhead-print-frame {
  position: fixed;
  left: -9999px;
  top: 0;
  width: 1px;
  height: 1px;
  border: 0;
}
`;

export const LETTERHEAD_CSS: string = [
  LETTERHEAD_OWN_CSS,
  "/* Blockzeile in den Einstellungen: Innenabstand und Trennlinie in der Kartengruppe (Kit: SETTING_BODY_HOST_CSS); die eigene Regel .bk-settings-host entfiel. */",
  SETTING_BODY_HOST_CSS.trim(),
  "/* Unsichtbarer Render-Host im Sichtbereich (Kit: RENDER_NOTE_CSS). */",
  RENDER_NOTE_CSS.trim(),
  "/* Unsichtbarer Host für den Desktop-Druckweg (Kit: PRINT_TO_PDF_CSS). Kein Selektor „webview“ (Store-Lint). */",
  PRINT_TO_PDF_CSS.trim(),
].join("\n") + "\n";
