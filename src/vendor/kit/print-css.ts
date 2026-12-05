// vendored from obsidian-kit@0.131.0, src/pure/print-css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * Druck-CSS für den Desktop-PDF-Export einer gerenderten Obsidian-Notiz.
 *
 * Domänen-Annahme (deshalb `src/pure/` und nicht code-kit): die Selektoren setzen Obsidians
 * Vorschau-DOM voraus (`.markdown-preview-view`, `.callout`) und dessen Layout-Eigenheiten
 * (`contain` und feste Höhe auf `html, body`, die den Fluss auf Seiten verhindern).
 *
 * Reinheits-Garantie: keine Imports, nur Zeichenketten. Der Wert steht unverändert in einem
 * `<style>` des Druckdokuments; er braucht keinen Theme-Wert (kein `var(`).
 *
 * Werte gemessen in der Paperize-Machbarkeitsmessung (Runde 2, 2026-11-08).
 */

/** Klasse des Wrappers, der die Notiz im Druckdokument umschließt (`div.okit-print-page`). */
export const PRINT_PAGE_CLASS = "okit-print-page";

/**
 * Hebt die Bildschirm-Layoutregeln von Obsidian auf, damit der Inhalt in Seiten fließt.
 * Gilt für jedes Profil.
 *
 * @example
 * obsidianPrintResetCss().includes("contain: initial !important"); // true
 */
export function obsidianPrintResetCss(): string {
  return [
    "html, body { height: auto !important; overflow: visible !important; position: static !important; width: auto !important; contain: initial !important; padding-top: 0 !important; }",
    ".markdown-preview-view { height: auto !important; overflow: visible !important; padding: 0 !important; width: auto !important; }",
  ].join("\n");
}

/**
 * Profil „Papier“: dunkler Text auf weißem Grund, keine Flächen, dünne Linien; erledigte Aufgaben behalten ihr Kästchen mit Haken (dunkel auf weiß).
 * Wirkt nur unter `.okit-print-page`; Bilder und SVG behalten ihre Farben.
 *
 * @example
 * paperProfileCss().includes(".okit-print-page a"); // true
 */
export function paperProfileCss(): string {
  const p = `.${PRINT_PAGE_CLASS}`;
  return [
    `${p}, ${p} *:not(svg):not(svg *):not(img) { color: #1a1a1a !important; background: none !important; box-shadow: none !important; text-shadow: none !important; mix-blend-mode: normal !important; }`,
    `${p} .callout { border: 0.75pt solid #777 !important; }`,
    `${p} pre { border: 0.5pt solid #999 !important; }`,
    `${p} th, ${p} td { border: 0.5pt solid #999 !important; }`,
    `${p} a { text-decoration: underline; }`,
    // Ein erledigtes Kästchen ist Füllung plus Haken-Maske in ::after. Das Profil druckt ohne Hintergründe (printBackground aus): Füllung, Maske und Hintergrundbild fallen weg, also nichts Sichtbares.
    // Darum: dunkler Rahmen, der Haken als gedrehte Ecke aus zwei Rändern (Ränder drucken immer), Maske und Hintergrund aus.
    `${p} input[type=checkbox]:checked { border-color: #1a1a1a !important; }`,
    `${p} input[type=checkbox]:checked::after { content: "" !important; display: block !important; position: absolute !important; left: 4px !important; top: 0 !important; width: 4px !important; height: 8px !important; border: solid #1a1a1a !important; border-width: 0 2px 2px 0 !important; transform: rotate(45deg) !important; background: none !important; -webkit-mask: none !important; mask: none !important; }`,
  ].join("\n");
}

/** Ist `dataUrl` sicher als Wert in `url("…")`: ein `data:image/svg+xml` oder `data:image/png`, ohne `"`, Rückstrich, `)` und Steuerzeichen (alles andere könnte die Anführungszeichen verlassen und eigene CSS-Regeln werden)? */
function isSafeIconDataUrl(dataUrl: string): boolean {
  if (!/^data:image\/(?:svg\+xml|png)[;,]/i.test(dataUrl)) return false;
  for (let i = 0; i < dataUrl.length; i++) {
    const c = dataUrl.charCodeAt(i);
    if (c < 0x20 || c === 0x7f || c === 0x22 || c === 0x5c || c === 0x29) return false; // Steuerzeichen, ", Rückstrich, )
  }
  return true;
}

/**
 * Das Pfeilsymbol hinter einem externen Link im Druckdokument.
 *
 * Obsidian zeichnet es als `background-image: url("./public/external-link.svg")` an `a.external-link`. Im Druckdokument zeigt diese relative URL ins Leere,
 * und das Papier-Profil nimmt jeden Hintergrund weg (`background: none !important`, gedruckt wird ohne Hintergründe): übrig bleibt die Lücke des
 * `padding-inline-end`. Als `::after` mit `content: url(data:…)` ist das Symbol Inhalt, nicht Hintergrund, und druckt in beiden Profilen.
 * `dataUrl` kommt vom Aufrufer (`loadExternalLinkIcon` in `obsidian/external-link-icon`, oder die gesammelte `data:`-URL aus `collectCss`).
 * Eine URL, die nicht `data:image/svg+xml` oder `data:image/png` ist oder ein `"`, einen Rückstrich, eine `)` oder ein Steuerzeichen trägt, ergibt
 * den leeren String: nichts wird gesetzt, der Aufrufer behält die Lücke wie ohne Symbol.
 *
 * Herkunft: obsidian-paperize `src/core/desktop-print.ts` `externalLinkIconCss` (Commit 93a834b), hier mit der Prüfung von `dataUrl`.
 *
 * @example
 * externalLinkIconCss("data:image/svg+xml;base64,PHN2Zy8+").includes("::after"); // true
 * externalLinkIconCss('data:image/svg+xml,");}body{display:none}'); // ""
 */
export function externalLinkIconCss(dataUrl: string): string {
  if (!isSafeIconDataUrl(dataUrl)) return "";
  const p = `.${PRINT_PAGE_CLASS}`;
  return [
    `${p} a.external-link { background-image: none !important; padding-inline-end: 0 !important; }`,
    `${p} a.external-link::after { content: url("${dataUrl}"); display: inline-block; width: 0.825em; margin-inline-start: 0.1em; }`,
  ].join("\n");
}
