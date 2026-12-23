---
plugin: letterhead
bereich: internal
summary: "Modul-Layout und Export-Wege von Letterhead."
---

# Aufbau von Letterhead

Modul-Layout und Export-Wege. Das Warum steht in `docs/internal/decisions.md`, die Regeln im Kern (`AGENTS.md`), die Fallstricke unter `.claude/rules/`.

## Schichten

Das Plugin trägt keinen eigenen Code außer `src/obsidian/main.ts` (Klasse `extends Plugin`, ruft `mountLetterhead`). Alles andere ist die App `letterhead` im obsidian-kit (`src/apps/letterhead`, Tests dort unter `tests/apps/letterhead/`), hier vendort nach `src/vendor/kit-app/letterhead/`. **Geändert wird im Kit**, dann Pin heben und neu vendoren; die Pfade unten sind die vendorten.

- `src/vendor/kit-app/letterhead/core/` ist pure (kein Obsidian-Import): Modell und Einstellungen (`model.ts`: `DEFAULT_SETTINGS`, `LETTER_LABELS`, `dinGeometry`), Frontmatter, Kopf-Layout (`head-layout.ts`), Body-IR (`body-ir.ts`), Dateiname (`filename.ts`).
- `src/vendor/kit-app/letterhead/obsidian/` ist die Schicht mit Obsidian-API: `app.ts` (`LetterheadApp`, Export-Ablauf), `html-engine.ts` (Brief-HTML, CSS, Druck, Vorschau-Modal), `output.ts` (`writePdf`, Aufsatz auf Kit `export-output`), `pdf-route.ts`, `settings-tab.ts`. Daneben `index.ts` (`mountLetterhead`: Befehle, Ribbon, Settings-Tab, die Naht `plugin.settings`/`desktopPrint`/`saveSettings` für Treiber), `strings.ts` und `css.ts` (`LETTERHEAD_CSS`; `styles.css` ist eine Kopie davon).
- `src/vendor/kit/` ist die vendorte pure Schicht (PDF-Engine, `image-source`, `vault-path`, `link-target`, `output-target`, `frontmatter`, `frontmatter-field`, `html-escape`, `csp`, `filename-template`, `data-url`, `local-stamp`, `i18n`), `src/vendor/kit-obsidian/` die Obsidian-gekoppelte (`inline-images`, `resolve-link`, `export-output`, `render-note`, `print-to-pdf`, `confirm`, `help-setting`, `plugin-language`, `setting-body-host`, `share-export`). `npm run check:pure` erzwingt: kein `obsidian`-Import in `src/vendor`, außer in `kit-obsidian` und in `kit-app/letterhead/{obsidian,index.ts}` (`EXCLUDED` in `scripts/check-pure.mjs`).
- Styling läuft ausschließlich über CSS Custom Properties (Design-Tokens): Geometrie ist DIN-kritisch (Fensterkuvert), Typo/Farbe/Spacing frei. Token-Referenz: `docs/reference/theming.md`.

## Drei Befehle, zwei PDF-Wege

Der Export ist plattformabhängig. `exportLetter` (`obsidian/app.ts`) wählt über `renderPdfBytes` (`src/vendor/kit-app/letterhead/obsidian/pdf-route.ts`) den Weg: `Platform.isDesktopApp && isDesktopPrintAvailable()` führt zum Druckmodul, sonst zur Vektor-Engine; scheitert das Druckmodul, fällt `renderPdfBytes` mit einem Hinweis auf das Vektor-PDF zurück. `Platform.isMobile` steuert nur das Teilen nach dem Speichern in `writePdf`.

- **Desktop, Haupt-Befehl `export-letter`:** `buildChromiumPdfBytes` rendert den Body neu mit inlinierten Bildern (Kit-Baustein `inlineImages`, vendort in `src/vendor/kit-obsidian/inline-images.ts`; das `<webview>` hat kein `app://`, https-Bilder werden mit eingebettet), baut `buildChromiumDoc` (= `buildStandaloneDoc` plus CSP) und übergibt es dem vendorten Kit-Modul `printHtmlToPdf` (`src/vendor/kit-obsidian/print-to-pdf.ts`, unsichtbares `<webview>`, `printToPDF`); das PDF geht über `savePdf` in `writePdf`, also ins eingestellte Ausgabeziel. `PRINT_TO_PDF_CSS` steht wortgleich in `styles.css`.
- **Desktop, `print-letter`:** `doPrint()` baut ein eigenes iframe (`srcdoc` = `buildStandaloneDoc`) und ruft `window.print()`; der OS-Druckdialog übernimmt, es entsteht keine Datei. Der Befehl ist auf Mobile nicht registriert (`checkCallback`).
- **iOS/iPad:** `window.print()` ist dort wirkungslos, daher baut `exportNote()` das Vektor-PDF und `writePdf()` (`src/vendor/kit-app/letterhead/obsidian/output.ts`) reicht es weiter. Im Ausgabemodus `share` landet die Datei im versteckten Export-Ordner `.letterhead-export/`; in den Speichermodi (`nextToNote`, `attachmentFolder`, `customFolder`) wird gespeichert und auf Mobile anschließend geteilt. Geteilt wird über eine nach Fähigkeit gewählte Kaskade `navigator.canShare({files})` → `navigator.share()` (Ein-Tipp-Share-Sheet) → sonst `app.openWithDefaultApp()`.
- Keine Telemetrie, keine eigenen Server; Netz nur für ein `https`-Bild, das der Brieftext enthält (Desktop: `requestUrl` über das Kit-`inlineImages`, 15 s je Bild; Vektor-Weg: Bild-Decoder). Das Logo kommt nur als `data:`-URL aus dem Vault.
- Der Befehl `letterhead:export-letter-pdf` (`exportLetterPdf`) fährt auf beiden Plattformen dieselbe Vektor-Engine; der GUI-Smoke löst ihn und `letterhead:export-letter` (Gruppe J) aus, nie `print-letter`.

## Vektor-PDF-Engine

Die Engine ist das vendorte, geteilte Kit `src/vendor/kit/pdf/` und erzeugt ein echtes, textselektierbares Vektor-PDF (PDF 1.7, Adobe-Core-14-Standardschriften, WinAnsi mit Umlauten/€) ohne Fremdbibliothek. Reine, Obsidian-freie Schichten: `writer`/`encoding` (Byte-Writer), `layout`/`geometry` (DIN-Geometrie → Draw-Ops, AFM-Metriken via `metrics`), `ir` (Body-IR), gefüttert aus `dom-to-ir.ts` (`domToIrSync`). Tabellen, eingebettete Bilder, Code-Blöcke und mehrseitige Paginierung werden direkt im Vektor-PDF gerendert; nicht unterstützte Elemente degradieren, statt den Export zu brechen.

## Einstellungen

Das Setting `mobileExport` wird von keinem Codepfad gelesen. Der Schlüssel ist aus `DEFAULT_SETTINGS` entfernt, `loadSettings` löscht einen gespeicherten Wert beim Laden.

## Release-Weg

Releases erzeugt GitHub Actions (`.github/workflows/release.yml`): Der Workflow checkt den Tag aus, führt `npm ci` + `npm run gate` aus (baut `main.js` frisch aus `src/`) und erstellt das GitHub-Release **und** eine Sigstore-Artifact-Attestation (SLSA-Provenance) auf die dabei gebauten `main.js`/`manifest.json`/`styles.css`. Das attestierte Subjekt ist Build-Output aus dem getaggten Commit, nicht eine committete Kopie.
