---
plugin: letterhead
bereich: internal
summary: "Verdichtete Design-Essenz zu den Regeln im Kern (AGENTS.md)."
---

# Entscheidungen — das Warum

Verdichtete Design-Essenz zu den Regeln im Kern (`AGENTS.md`). Vor dem Übernehmen einer Altentscheidung gilt: Grund aufsuchen, messen, ob er heute trägt.

## TypeScript + esbuild statt Zero-Build

Der PDF-Engine-Kern wird als geteiltes Kit (`src/vendor/kit/`) vendored statt pro Plugin neu geschrieben; das ist mit reinem Zero-Build nicht mehr praktikabel (siehe `CHANGELOG.md`, 1.4.0). Das Plugin entspricht damit dem Standardprofil `ts-node · obsidian-plugin`. `main.js` ist Build-Output (gitignored) und läuft auf Mobile ohne Node/Electron-APIs.

## Kein HTML/Quick-Look-Fallback auf Mobile

Bis 1.3.0 schrieb `exportViaShare()` ein eigenständiges HTML für den Quick-Look-Umweg; seit 1.4.0 ist Mobile immer Vektor-PDF (Degradation statt Fallback), und das Setting `mobileExport` fällt weg.

## Desktop-Druck über ein eigenes iframe

Der Store-Review von 1.4.0 verbot `<style>` in `document.head` und `innerHTML` auf der App-DOM; deshalb druckt der Desktop seit 1.4.1 aus einem eigenen iframe. Die Bedingung (`doPrint` nur hinter `Platform.isDesktopApp`) steht in `.claude/rules/export-und-druck.md`.

## Ein Haupt-Befehl wählt den Weg, der Vektor-Befehl bleibt, der Druckdialog wird eigener Befehl

Zwei PDF-Befehle, die verschiedene Dateien lieferten (`output.pdf` gegen `output-vektor.pdf`), verwirrten Nutzer. Johannes entschied am 2026-11-08, dass ein Befehl «Als PDF exportieren» den Weg selbst wählt (Telefon Vektor, Desktop Druckweg) und der Rahmen aus dem Custom-CSS im Vektor-Weg nicht nachgebaut wird. Am 2026-11-11 kam mit dem Kit-Druckmodul (obsidian-kit 0.81.0, Konsument zuerst Paperize 0.6.0) die Wahl der Namen: der Desktop-Haupt-Befehl schreibt jetzt eine Datei ohne Dialog, damit stimmte der geplante Name «PDF ohne Druckdialog» für den Vektor-Befehl nicht mehr; der Unterschied ist die Gestaltung (Browser-Rendering mit Custom-CSS gegen feste DIN-Gestaltung). Beschlossen: `export-letter` «Als PDF exportieren», `export-letter-pdf` «Als PDF exportieren (Vektor, feste DIN-Gestaltung)» und neu `print-letter` «Brief drucken (Druckdialog)» (nur Desktop), damit der Papierdruck aus dem Plugin nicht verschwindet. Der Vektor-Befehl entfällt nicht: er ist der Telefon-Weg und der Rückfall des Haupt-Befehls.

## Platzhalter folgen der Briefsprache

Der Degradations-Platzhalter wird gedruckt und gehört deshalb zur Briefsprache, nicht zur Oberflächensprache (Begründung und Prüfpunkt D4: `.claude/rules/degradations-platzhalter.md`).

## Kit-Pin und Floor folgen dem gemeinsamen Endstand

Die Pins stehen in `tools/kit-sync.json`. Seit 2026-12-02 stehen alle Module auf einem Stand je Quelle (obsidian-kit 0.116.0, code-kit 0.97.0), ohne Einzelpins: Die frühere Mischung aus fünf Ständen entstand aus der Regel „lazy heben“ und kostete bei jeder Hebung eine Einzelprüfung. `minAppVersion` ist 1.15.1, die aktuelle öffentliche Obsidian-Version (Entscheidung Johannes 2026-12-02 für alle Plugins); damit entfällt der imperative `display()`-Zweig des Einstellungs-Tabs. Die Hilfe-Zeile kommt aus dem Kit (`helpSettingDefinitionFor`), die Übersetzungs-Engine aus code-kit `pure/i18n`, die Spracherkennung aus dem Kit-Modul `plugin-language`.

## Bilder fürs Browser-PDF kommen aus dem Kit-Baustein `inlineImages`, https wird mit eingebettet

Bis 2026-11-14 hatte Letterhead einen eigenen `inlineImages` in `main.ts`, der https-Bilder stehen ließ (Annahme: das unsichtbare `<webview>` lädt sie selbst); Paperize bettete sie über `requestUrl` ein. Der Unterschied hatte keinen belegten Grund (Drift), und obsidian-kit 0.86.0 hat den Baustein (`obsidian/inline-images`, `pure/image-source`) mit der Paperize-Fassung als Entscheidung geliefert. Gemessen am Eigenbau (Zweitinstanz, Obsidian 1.15.1, ein `https`-Bild von w3.org ohne künstliche Verzögerung): das `<webview>` lädt das Bild selbst rechtzeitig, es stand im Chromium-PDF. Die Annahme stimmte also für den schnellen Fall; sie ist nicht gemessen für ein langsames oder hängendes Bild, und genau dafür trägt das Einbetten (Frist 15 s je Bild, bei Fehlschlag bleibt das Bild stehen wie zuvor). Deshalb wurde auf den Baustein umgestellt und nicht der Unterschied beibehalten: ein Export soll nicht davon abhängen, ob das Netz beim Drucken antwortet. Nebenfolge: ein Bild unbekannten Typs ohne Endung bekommt `application/octet-stream` statt `image/jpeg`. **Wann das nicht mehr trägt:** wenn ein Nutzer https-Bilder hinter einer Anmeldung im Brief hat: ob das `<webview>` dafür Cookies hätte und `requestUrl` sie nicht mitschickt, ist ungemessen.

## Mermaid zeichnet Letterhead im Browser-PDF, im Vektor-PDF bleibt der Quelltext

Entscheidung 2026-11-18 nach dem Grundsatz „Angleichen ist der Default“ (Paperize zeichnet am Desktop, K2): Der Brieftext wird über den Kit-Baustein `withRenderedNote` gezeichnet (seit 2026-12-02, obsidian-kit 0.116.0, `obsidian/render-note`): Host unsichtbar am Dokument (Obsidian zeichnet Mermaid nur in ein angehängtes Element), Warten auf das svg (`countFences` zählt auch Fences in Callout und Zitat), Ruhe-Regel für Plugin-Blöcke. Das gilt für Browser-PDF, Druckdialog und Vorschau. Läuft die Frist (10 s) ab, bleibt das Diagramm aus und die Konsole nennt die Zahl; der Export bricht nicht ab. Ein verstecktes oder minimiertes Fenster zeichnet das Browser-PDF nicht (Kit-Befund `window-hidden`): der Haupt-Befehl fällt dann mit Hinweis auf das Vektor-PDF zurück. Der Vektor-Weg zeichnet keine Diagramme: er rendert in ein loses Element (wie `renderVectorNotePdf` im Kit; gemessen 2026-12-02: am Dokument zeichnet Obsidian Mermaid in Callout und Zitat, und im PDF steht dann `[Grafik]` statt des Quelltexts, Smoke L1 rot) und zieht Codeblöcke vor dem Rendern heraus, dort bleibt der Fence ein Codeblock mit dem Quelltext, auf oberster Ebene wie in Callout und Zitat (gemessen 2026-11-14, Prüfpunkt L1). Der Grund für den Unterschied ist die Engine, nicht die Absicht: die Vektor-Engine hat keinen Weg, ein svg von Obsidian zu lesen, und eine Markierung `[Grafik]` ersetzte lesbaren Quelltext durch weniger. Beleg: Smoke L1 (Vektor, Quelltext) und L2 (Browser, gezeichnet, kein «graph LR»).

## Keine PDF-Lesezeichen im Brief

Entscheidung 2026-12-02: obsidian-kit 0.116.0 kann eine Gliederung nach Überschriften schreiben (`pure/pdf/outline`, `outlineFromHeadings`), Letterhead schaltet sie nicht ein. Grund: Letterhead setzt die Seiten selbst (`PdfWriter`, DIN-Kopf aus `layoutHead`, Rumpf aus `layoutBody`) statt über `renderPdf`, und ein Brief von ein bis zwei Seiten hat nichts, wozwischen eine Lesezeichen-Leiste navigieren könnte. Trägt nicht mehr, sobald jemand lange Schriftsätze mit Zwischenüberschriften exportiert.

## Das PDF ist der Prüfgegenstand

Letterheads teuerste Defekte lagen in der Naht zwischen Obsidian und der puren Engine (das Export-DOM ist nicht das Preview-DOM); der GUI-Smoke misst deshalb die Datei, die im Vault landet (`docs/SMOKE.md`).

## SDD-Artefakte außerhalb des Repos

Specs, Pläne und Task-Reports liegen nicht im öffentlichen Repo, sondern im Arbeitskontext des Maintainers (CORE-META-14): Sie tragen Vault-Pfade und Schwester-Repo-Interna, die hier niemandem nützen. Das Repo behält die Design-Essenz in diesen beiden Dateien und in `CHANGELOG.md`. Keine absoluten Pfade außerhalb des Repos in committete Dateien; Gate: `scripts/check-no-abs-paths.mjs` (Teil von `npm test`).

## Der Code liegt im Kit (Welle 41, 2026-12-03)

Das Plugin trägt nur noch `src/obsidian/main.ts`; die App `letterhead` liegt im obsidian-kit (`src/apps/letterhead`) und wird vendort (Zielbild Johannes 2026-12-02: Plugins vendoren nur, auch Fachlogik bei einem Verbraucher). Preis: jede Fachänderung braucht Kit-Branch, Kit-Gate, Tag und Neu-Vendoring.
