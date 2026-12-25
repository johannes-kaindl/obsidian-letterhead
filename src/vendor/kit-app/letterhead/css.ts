// vendored from obsidian-kit@0.170.0, src/apps/letterhead/css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Letterhead — das CSS des Plugins (Welle 41): die eigenen Regeln, danach die Kit-Konstanten der Bausteine, die der Export zeichnet. Das Kit injiziert kein CSS: das Plugin kopiert `LETTERHEAD_CSS` mit Kopf in seine `styles.css`;
// der Verdrahtungstest des Plugins vergleicht beide. Die eigentliche Brief-Gestaltung entsteht zur Laufzeit in `obsidian/html-engine.ts` und bleibt aus Obsidians CSS heraus.
import { MODAL_TITLE_CSS } from "../../kit-obsidian/confirm";
import { NOTE_PDF_CSS } from "../../kit-obsidian/note-pdf-export";
import { PRINT_FRAME_CSS } from "../../kit-obsidian/print-frame";
import { MEASURE_FRAME_CSS } from "../../kit-obsidian/wide-tables";
import { PRINT_TO_PDF_CSS } from "../../kit-obsidian/print-to-pdf";
import { RENDER_NOTE_CSS } from "../../kit-obsidian/render-note";
import { SETTING_BODY_HOST_CSS } from "../../kit-obsidian/setting-body-host";
import { SETTING_STATUS_CSS } from "../../kit-obsidian/setting-status";
import { SETTINGS_OVERVIEW_CSS } from "../../kit-obsidian/settings-overview";
import { STATUS_INDICATOR_CSS } from "../../kit-obsidian/status-indicator";
import { THEME_SETTINGS_CSS } from "../../kit-obsidian/theme-settings";

/** Die eigenen Regeln (Vorschau-Modal, Einstellungszeilen, Druckrahmen). */
export const LETTERHEAD_OWN_CSS = `/* Briefkopf – in-app styles only.
   The actual letter styling is generated at runtime in main.js
   (themes "DIN 5008" + "Modern") and injected into the print/preview
   document, so it stays isolated from Obsidian's own CSS. */

.modal.briefkopf-preview-modal {
  width: min(900px, 96vw);
  max-width: 96vw;
  height: 85vh;
}
/* The frame takes what title and buttons leave over: a fixed frame height
   pushed the buttons out of a low window. */
.briefkopf-preview-modal .modal-content {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}
.briefkopf-preview-frame {
  width: 100%;
  flex: 1 1 0;
  min-height: 0;
  border: 1px solid var(--background-modifier-border);
  border-radius: 6px;
  background: #ddd;
}
.briefkopf-preview-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 10px;
  flex: 0 0 auto;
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
`;

export const LETTERHEAD_CSS: string = [
  MODAL_TITLE_CSS.trim(),
  LETTERHEAD_OWN_CSS,
  "/* Blockzeile in den Einstellungen: Innenabstand und Trennlinie in der Kartengruppe (Kit: SETTING_BODY_HOST_CSS); die eigene Regel .bk-settings-host entfiel. */",
  SETTING_BODY_HOST_CSS.trim(),
  "/* Unsichtbarer Render-Host im Sichtbereich (Kit: RENDER_NOTE_CSS). */",
  RENDER_NOTE_CSS.trim(),
  "/* Unsichtbarer Host für den Desktop-Druckweg (Kit: PRINT_TO_PDF_CSS). Kein Selektor „webview“ (Store-Lint). */",
  PRINT_TO_PDF_CSS.trim(),
  "/* Versteckter Rahmen des Druckdialogs (Kit: PRINT_FRAME_CSS): neben dem Bild, nicht verborgen. */",
  PRINT_FRAME_CSS.trim(),
  "/* Versteckter Rahmen, in dem der Brief vor dem Druck gemessen wird (Kit: MEASURE_FRAME_CSS): so breit wie das Papier. */",
  MEASURE_FRAME_CSS.trim(),
  "/* Zeilen „Theme“ der Einstellungen (Kit: THEME_SETTINGS_CSS) mit dem Status-Indikator ihrer Warnzeilen (STATUS_INDICATOR_CSS). */",
  THEME_SETTINGS_CSS.trim(),
  STATUS_INDICATOR_CSS.trim(),
  "/* Einstellungsseite aus Bereichen: Warnzeile unter der Schwelle (Kit: SETTINGS_OVERVIEW_CSS) und Vorschau des Dateinamen-Schemas (Kit: SETTING_STATUS_CSS). */",
  SETTINGS_OVERVIEW_CSS.trim(),
  SETTING_STATUS_CSS.trim(),
  "/* Probe-Element für die Seitenfarben (Kit: NOTE_PDF_CSS), mitgezogen mit dem Mermaid-Zeichnen. */",
  NOTE_PDF_CSS.trim(),
].join("\n") + "\n";
