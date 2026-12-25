# Letterhead – DIN 5008 & modern letters

> 🇩🇪 Deutsch · [🇬🇧 English](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/README.md)

Ein Obsidian-Plugin, das aus einer Notiz einen professionell formatierten Geschäftsbrief macht — deutscher **DIN 5008** oder ein klares **modernes** Layout — und ihn als PDF exportiert: auf dem Desktop als PDF-Datei direkt aus dem gerenderten Brief (der Druckdialog des Betriebssystems bleibt für Papier erhalten), auf **iPhone/iPad** als echtes, textselektierbares PDF mit einem Tipp.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE-DOCS) ![Platform](https://img.shields.io/badge/platform-Obsidian%20(Desktop%20%7C%20iOS)-lightgrey)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/hero-clip.webp" width="800" alt="Eine Notiz, deren Eigenschaften den Empfänger enthalten; über die Befehlspalette öffnet sich die Briefvorschau, und beim Herunterscrollen steht die Anschrift im Anschriftfeld des Briefs (englische Oberfläche)"></p>

<sub>Der Empfänger ist eine Eigenschaft der Notiz. Öffne die Briefvorschau, und er steht im Anschriftfeld.</sub>

<p>
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/hero-din-de.png" alt="DIN-5008-Geschäftsbrief (Deutsch)" width="340">
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/hero-modern-en.png" alt="Moderner Geschäftsbrief (Englisch)" width="340">
</p>

<sub><b>DIN 5008</b> (Deutsch) · <b>Modern</b> (Englisch) — zwei Layouts, zwei Briefsprachen.</sub>

<p align="center">
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/settings.png" alt="Letterhead-Einstellungen: Hilfe-Zeile, darunter je eine Zeile für die Bereiche Brief, Absender-Profil, Elemente, Frontmatter (pro Brief), Ablage, Darstellung und Erweitert (Aufnahme in englischer Oberfläche)" width="290">
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/note-and-frontmatter.png" alt="Obsidian-Notiz, deren Frontmatter-Eigenschaften die Brieffelder enthalten" width="300">
</p>

<sub>Die Einstellungen mit ihrer Übersicht und eine Notiz, deren Eigenschaften die Brieffelder enthalten.</sub>

## Funktionen

- **Briefe aus deinen Notizen:** Das Frontmatter einer Notiz hält die Metadaten, der Notiztext (Markdown) wird zum Brieftext — ein Befehl macht daraus einen fertig formatierten Geschäftsbrief.
- **PDF-Export & Druck, überall:** ein Befehl, **Brief als PDF exportieren**, wählt den Weg selbst. Desktop (macOS/Windows/Linux) → der Brief wird als HTML/CSS gerendert und von der Browser-Engine in Obsidian in eine PDF-Datei gedruckt — ohne Druckdialog, dein eigenes CSS gilt; **iPhone/iPad** → ein echtes, textselektierbares **Vektor-PDF**, das im Plugin erzeugt und mit **einem Tipp** geteilt wird (System-Teilen-Menü → „In Dateien sichern" oder beliebig weiterleiten). Die eingebaute PDF-Engine hat keine Laufzeit-Abhängigkeiten und braucht kein eigenes Netz — kein Electron, kein Node — und rendert reiche Briefinhalte (Tabellen, eingebettete Bilder, Code-Blöcke, mehrseitige Paginierung), nicht nur reinen Text. Was die Engine nicht darstellen kann, wird als Hinweis gemeldet statt still verschluckt. Zwei weitere Befehle: **Brief als PDF exportieren (Vektor, feste DIN-Gestaltung)** baut dieses Vektor-PDF auf jeder Plattform (es liest aus deinem eigenen CSS nur die einfachen `--bk-*`-Werte), und **Brief drucken (Druckdialog)** öffnet den Druckdialog des Betriebssystems für Papier (nur Desktop). Scheitert das Browser-PDF, fällt der Export auf das Vektor-PDF zurück und sagt es dir. Druckränder werden automatisch gesetzt (Seite 1 oben 10 mm, Folgeseiten 25 mm, unten 20 mm) — DIN-Positionen bleiben papiergenau. Das mobile PDF nutzt die Standard-PDF-Schriften (Helvetica/Times/Courier), bleibt dadurch winzig und öffnet in jedem Viewer identisch.
- **Zwei Layouts:** `DIN 5008` (deutscher Standard, fensterkuvert-tauglich) und `Modern` (international) — wählbar unter **Einstellungen → Layout**.
- **Drei Stile per Dropdown:** Sachlich (neutral serifenlos), Klassisch (Serife), Technisch (monospaced Akzente) — plus Infozeile „Vollständig" (Infoblock) oder „Nur Datum"; beides pro Brief im Frontmatter überschreibbar.
- **Zweisprachig:** Plugin-UI folgt der Obsidian-App-Sprache (Englisch/Deutsch); die Briefsprache ist separat einstellbar — deutsche oder englische Brief-Labels (Anlagen/Enclosures, Ihr Zeichen/Your ref., …), pro Brief per Frontmatter `sprache` umschaltbar.
- **Metadaten aus dem Frontmatter:** Empfänger und Absender als YAML-Listen, Betreff, Anrede, Grußformel, Datum, Infoblock (inkl. Steuernummer + freie Zeilen), Anlagenvermerk — deutsche und englische Feld-Aliasse. Befehl **Brief-Frontmatter in Notiz einfügen** legt die Felder an; die Einstellungen zeigen eine Feldübersicht.
- **Absender-Profil** in den Einstellungen, pro Brief überschreibbar (Liste `absender` oder Einzelfelder).
- **Seitenechte Vorschau:** zeigt die fertigen A4-Blätter inklusive Seitenumbrüchen.
- **DIN-Extras:** Faltmarken (105/210 mm bzw. 87/192 mm), Lochmarke (148,5 mm), Druckversatz-Feinjustierung fürs Kuvertfenster.
- **Kein CSS nötig** — Stil und Infozeile direkt in den Einstellungen; für Feinschliff bleiben dokumentierte CSS-Design-Tokens + kommentiertes Preset auf Knopfdruck.
- **Lokal, ohne Telemetrie** — kein Tracking und keine Server des Plugins; das Rendering läuft lokal (die Browser-Engine in Obsidian am Desktop, die eigene PDF-Engine auf dem Handy). Der einzige Netzverkehr: Web-Inhalte, die der Brieftext selbst enthält, etwa ein `http`- oder `https`-Bild, eine eingebettete Webseite oder ein Video, werden beim Rendern des Briefs geladen, also bei Vorschau, Druck und Export (Bilder beim Export am Desktop mit 15 Sekunden Frist je Bild); ein Brief ohne Web-Inhalte stellt keine Anfrage.
- TypeScript, per esbuild gebündelt, ohne Laufzeit-Abhängigkeiten, mobil-tauglich (`isDesktopOnly: false`), AGPL-3.0.

## Voraussetzungen

- **Obsidian 1.16.2 oder neuer** (Desktop und Mobile — das Plugin ist nicht desktop-only).
- **Desktop:** macOS, Windows oder Linux. Der Export schreibt eine PDF-Datei mit der Browser-Engine in Obsidian; der Druckdialog des Betriebssystems ist ein eigener Befehl für Papier.
- **iPhone/iPad:** iOS/iPadOS. Der Export erzeugt ein Vektor-PDF im Plugin und übergibt es dem System-Teilen-Menü.
- **Sonst nichts.** Keine Laufzeit-Abhängigkeiten, keine Node-APIs, keine Telemetrie; ohne Web-Inhalte im Brief arbeitet das Plugin vollständig offline. Der Export am Desktop nutzt die Browser-Engine, die Obsidian mitbringt (Electrons `<webview>`), das Vektor-PDF braucht sie nicht.
- Zum Bauen aus dem Quelltext: **Node.js** und npm (siehe [Entwicklung](#entwicklung)).

## Installation

Repository: [github.com/johannes-kaindl/obsidian-letterhead](https://github.com/johannes-kaindl/obsidian-letterhead) (kanonisch: [git.jkaindl.de/jkaindl/obsidian-letterhead](https://git.jkaindl.de/jkaindl/obsidian-letterhead))

### Aus dem Community-Plugin-Verzeichnis (empfohlen)

Letterhead ist im Community-Plugin-Verzeichnis gelistet:

1. **Einstellungen → Community-Plugins → Durchsuchen** öffnen.
2. Nach **„Letterhead"** suchen und **Installieren** wählen.
3. Letterhead **aktivieren**, dann das Absender-Profil in den Einstellungen ausfüllen.

### Alternative: AnySource Sideloader

[AnySource Sideloader](https://github.com/johannes-kaindl/anysource-sideloader) installiert und aktualisiert Plugins von beliebigen Git-Forges, unabhängig vom Community-Store.

1. AnySource Sideloader installieren und aktivieren. (Seine eigene Erstinstallation läuft von Hand — die Unabhängigkeit vom Store ist ja gerade der Zweck —, aber nur dieses eine Mal; danach hält er sich und alles Weitere selbst aktuell.)
2. Den Katalog abonnieren, der Letterhead neben den übrigen Plugins desselben Autors listet: `https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json` — oder nur dieses eine Repository als Quelle hinzufügen: `https://git.jkaindl.de/jkaindl/obsidian-letterhead`
3. Letterhead installieren, dann das Absender-Profil in den Einstellungen ausfüllen.

Updates kommen danach wie bei jedem anderen Plugin.

### Manuelle Installation

`main.js`, `manifest.json` und `styles.css` aus dem [letzten Release](https://github.com/johannes-kaindl/obsidian-letterhead/releases/latest) herunterladen und in den Vault kopieren.

Oder lade `letterhead.zip` aus dem Release — es enthält genau diese Dateien — und entpacke es nach `.obsidian/plugins/`; mit `checksums.sha256` prüfst du den Download: `shasum -a 256 -c checksums.sha256`.

```bash
# Plugin in den Vault kopieren
cp manifest.json main.js styles.css \
   "<dein-vault>/.obsidian/plugins/letterhead/"

# …oder aus einem Klon mit gesetztem OBSIDIAN_PLUGIN_DIR:
npm run deploy
```

Dann: Obsidian → Einstellungen → Community-Plugins → neu laden → **Letterhead** aktivieren → Absender-Profil ausfüllen.

## Nutzung

1. Notiz öffnen und mit dem Befehl **Brief-Frontmatter in Notiz einfügen** die Felder anlegen (oder siehe [Beispiel](examples/example-letter.md)), dann ausfüllen.
2. Befehl **Brief als PDF exportieren** (Befehlspalette oder Briefumschlag-Icon). Mit **Brief-Vorschau öffnen** vorab seitenecht prüfen.
3. **Desktop:** Die PDF wird ins eingestellte **Ausgabeziel** geschrieben (standardmäßig neben die Notiz) — ohne Dialog. Für Papier stattdessen **Brief drucken (Druckdialog)** ausführen und die Skalierung auf 100 % lassen. **iPhone/iPad:** Die fertige PDF wird ins eingestellte **Ausgabeziel** geschrieben, danach öffnet sich das System-Teilen-Menü: **„In Dateien sichern“** tippen oder beliebig weiterleiten. Mit *Teilen / in anderer App öffnen* wird sie nur geteilt und nicht in einem sichtbaren Ordner deines Vaults gespeichert.

Der Notiztext unter dem Frontmatter ist der Brieftext und wird als Markdown gerendert.

## Kommandozeile

Letterhead ergänzt Befehle an Obsidians Kommandozeile (sie muss in Obsidians allgemeinen Einstellungen eingeschaltet sein; es gibt sie seit Obsidian 1.12.2, und dieses Plugin braucht ohnehin 1.16.2). Aufruf als `obsidian <befehl>` gegen die laufende Desktop-App, die Antworten sind englisch. In einem Vault, der nicht der Standard-Vault ist, steht `vault=<name>` **vor** dem Befehl, sonst lautet die Antwort `Error: Command … not found`. Dieselbe Antwort kommt, solange Letterhead nicht gestartet ist, weil sich seine Einstellungsdatei nicht lesen lässt ([Troubleshooting](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/troubleshooting.md#letterhead-has-not-started), englisch). Der Exit-Code der Kommandozeile ist auch bei einem Fehler 0: Ein Fehler ist eine Zeile mit `Error: ` am Anfang auf der Standardausgabe, mit `format=json` eine Antwort mit `"ok": false`.

| Befehl | Parameter | Was er tut |
|---|---|---|
| `letterhead:status` | | Nennt die Befehle und die Einstellungen, die über einen Export entscheiden; vom Absender-Profil nur, ob es eines gibt |
| `letterhead:export` | genau eines von `path=`, `file=`; `dry-run` | Schreibt den Brief dieser Notiz als PDF wie **Brief als PDF exportieren**: am Desktop mit der Browser-Engine, scheitert sie, mit der Vektor-Engine; die Antwort nennt die Engine |
| `letterhead:export-vector` | genau eines von `path=`, `file=`; `dry-run` | Dasselbe mit der Vektor-Engine und ihrer festen DIN-Gestaltung |
| `letterhead:insert-frontmatter` | genau eines von `path=`, `file=`; `dry-run` | Ergänzt im Frontmatter die Brief-Felder, die der Notiz noch fehlen |
| `letterhead:check` | genau eines von `path=`, `file=` | Sagt, was dem Brief dieser Notiz fehlt (Empfänger, Betreff, Absender, ein lesbares Datum, die Logo-Datei, Felder, die nicht im Frontmatter stehen); liest nur und nennt keine Feldwerte |
| `letterhead:reset-css` | `overwrite`; `dry-run` | Setzt das eigene CSS auf das auskommentierte Preset zurück; das bisherige CSS wird vorher als `custom-css-backup.css` im Plugin-Ordner gesichert (eine ältere Sicherung wird ersetzt) |

`path=` ist ein genauer Pfad ab der Vault-Wurzel, `file=` wird wie ein Wikilink aufgelöst. Die Befehle wirken nie von sich aus auf die aktive Notiz. `dry-run` schreibt nichts und nennt die Datei oder die Felder, die der echte Aufruf schreiben würde. Für Skripte `format=json` anhängen.

```text
$ obsidian letterhead:export-vector path=letters/First.md dry-run
(dry run, nothing written) Would export letters/First.md to letters/2026-03-05 Sample Company.pdf with the vector engine.
```

Liegt diese PDF schon da, nimmt ein Export die nächste Nummer und ersetzt nichts (Antworten auf die tragenden Felder gekürzt):

```text
$ obsidian letterhead:export path=letters/First.md dry-run format=json
{"ok":true,"effect":"none","dry_run":true,"planned":{"effect":"created","paths":["letters/2026-03-05 Sample Company 2.pdf"]},"data":{"engine":"browser","recipient_missing":false, …}, …}

$ obsidian letterhead:export path=letters/First.md format=json
{"ok":true,"effect":"created","paths":["letters/2026-03-05 Sample Company 2.pdf"],"data":{"engine":"browser","destination":"beside-note", …}, …}

$ obsidian letterhead:insert-frontmatter path=drafts/Draft.md format=json
{"ok":true,"effect":"changed","paths":["drafts/Draft.md"],"data":{"added":["empfaenger","betreff","anrede", …]}, …}
```

Ein Export wird abgelehnt, und nichts wird geschrieben, solange das Ausgabeziel **Teilen / in anderer App öffnen** ist:

```text
$ obsidian letterhead:export path=letters/First.md dry-run format=json
{"ok":false,"error":{"code":"refused","message":"the output destination is \"Share / open in another app\", which opens a dialog of the system","hint":"Change \"Output destination\" in the settings of the plugin to a place in the vault."}, …}
```

- **Außer den Dateien in `paths`** legt ein Export die auf dem Weg zum Ziel fehlenden Ordner an (eigener Ordner, Anhang-Ordner), zeigt in der App dieselben Meldungen wie der Befehl und lädt Web-Inhalte, die der Brieftext enthält, etwa `http`- und `https`-Bilder. Ein Probelauf legt nichts an, auch nicht den Anhang-Ordner; lässt sich der Pfad dort ausnahmsweise nicht nennen, ohne den Ordner anzulegen, wird der Probelauf abgelehnt und sagt das.
- **`insert-frontmatter` schreibt den ganzen Frontmatter-Block neu**, im Editor, wenn die Notiz dort offen ist: Die Werte bleiben, ein YAML-Kommentar im Block geht verloren. Ein Block, der kein gültiges YAML ist, und eine Notiz, die nicht in UTF-8 gespeichert ist, werden abgelehnt und bleiben, wie sie sind.
- **Dauer:** Die Beispielbriefe, auch einer mit lokalem Bild, brauchten rund eine Sekunde. Lange Briefe und Briefe mit entfernten Bildern sind von der Kommandozeile aus nicht gemessen.

## Konfiguration

Alles wird unter **Einstellungen → Letterhead** eingestellt; CSS ist für nichts davon nötig. Das Wesentliche:

| Bereich | Was du dort einstellst |
|---------|------------------------|
| **Brief** | `DIN 5008` oder `Modern`; einer von drei Stilen (Sachlich / Klassisch / Technisch); vollständige Infozeile oder schlichte Datumszeile; DIN-Form A (27 mm) oder B (45 mm); **Briefsprache** (deutsche oder englische gedruckte Bezeichnungen, unabhängig von der Oberflächensprache); Standard-Grußformel. |
| **Absender-Profil** | Name, Zusatz, Straße, PLZ/Ort, Telefon, E-Mail, Web, dazu die Rücksendeangabe für das Kuvertfenster. Jedes Feld außer der Rücksendeangabe ist pro Brief im Frontmatter überschreibbar; bleibt sie leer, folgt sie dem Absender des Briefs. |
| **Elemente** | Faltmarken, Lochmarke, Druckversatz (schiebt den Inhalt nach unten, wenn die Anschrift im Fenster zu hoch sitzt), Logo statt Absendername (auf Wunsch mit dem Namen daneben). |
| **Frontmatter (pro Brief)** | Die Felder, die ein Brief aus seiner Notiz nimmt, und ein Knopf, der sie einfügt. |
| **Ablage** | Ausgabeziel, eigener Ordner, Dateinamen-Schema. |
| **Darstellung** | Theme, Themen-Ordner, Druckprofil, eigenes CSS und sein Zurücksetzen, Schriftart, Druckgröße und der Aufbau der Einstellungsseite. |
| **Erweitert** | Datums-Locale. |

**Farbthemes.** Unter *Darstellung* übernimmt **Theme** die Textfarben und die Textschrift aus einem installierten Obsidian-Theme, dem aktiven oder einer `.css`-Datei in deinem **Themen-Ordner**; Standard ist der Briefstil selbst. Eine Notiz überschreibt das mit der Eigenschaft `letter-theme` (oder `theme`). Das **Druckprofil** bereitet die Farben für Papier auf (Standard: *Farbdruck, tintensparend*; auch *Schwarz-Weiß-Druck* oder *Wie am Bildschirm*). Vollständig gelesen wird nur das aktive Obsidian-Theme in seinem laufenden hellen oder dunklen Modus; andere Themes und Theme-Dateien liefern nur die Werte, die wörtlich darin stehen. Das Vektor-PDF übernimmt die Farben, nicht die Schrift.

Zwei Einstellungen entscheiden, wo die PDF landet und wie sie heißt:

- **Ausgabeziel** — wohin die exportierte PDF geschrieben wird: **Neben der Notiz**, **Anhang-Ordner** (der aus Obsidians Einstellungen), **Eigener Ordner** oder **Teilen / in anderer App öffnen**, dann wird sie nicht in einem sichtbaren Ordner deines Vaults gespeichert. Eine vorhandene Datei wird nie überschrieben, sondern bekommt die nächste freie Nummer (`Name 2.pdf`). Gilt für beide PDF-Exporte, nicht für den Druckdialog.
- **Dateinamen-Schema** — wie die exportierte PDF heißt und was der Druckdialog vorschlägt. Platzhalter `{note}` `{date}` `{date_long}` `{recipient}` `{subject}` `{reference}` (die früheren deutschen Namen wie `{datum}` gelten weiter); alles andere im Feld bleibt wörtlich stehen. `{date}` liefert **YYYY-MM-DD**, damit Briefe im Dateimanager chronologisch sortieren; `{date_long}` gibt das Datum so aus, wie es im Brief steht.

Bestehende Installationen behalten ihr bisheriges Verhalten (*Teilen / in anderer App öffnen*, `{note}`); nur Neuinstallationen starten mit den neuen Vorgaben. Vollständige Referenz: [docs/reference/settings.de.md](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/settings.de.md).

## Funktionsweise

Ein Brief ist eine ganz normale Notiz. Ihr **Frontmatter trägt die Metadaten** (Empfänger, Betreff, Anrede, Grußformel, Anlagen, …), der **Notiztext ist der Brieftext** und wird als Markdown gerendert. Die Feldnamen gibt es deutsch und englisch als Aliase — `betreff:` und `subject:` sind dasselbe Feld.

Der Export nimmt danach einen von zwei bewusst verschiedenen Wegen:

- **Desktop** rendert den Brief als HTML/CSS und druckt ihn mit der Browser-Engine in Obsidian (derselben wie im Druckdialog) ohne Dialog in eine PDF-Datei; das Ergebnis entspricht dem, was jedes andere Programm auf deinem Rechner drucken würde. **Brief drucken (Druckdialog)** übergibt denselben Brief für Papier dem **Druckdialog des Betriebssystems**. Scheitert das Drucken in eine Datei, baut das Plugin stattdessen das Vektor-PDF und zeigt einen Hinweis.
- **iPhone/iPad** können so nicht drucken, deshalb baut das Plugin die PDF selbst (auf dem Desktop tut das der Befehl **Brief als PDF exportieren (Vektor, feste DIN-Gestaltung)**): ein echtes, textselektierbares **Vektor-PDF** (PDF 1.7, PDF-Standardschriften), auf dem Gerät erzeugt und mit einem Tipp ans Teilen-Menü übergeben. Tabellen, eingebettete Bilder, Code-Blöcke und mehrseitige Paginierung werden direkt ins PDF gerendert. Was die Engine nicht darstellen kann, wird als Hinweis gemeldet statt still verschluckt.

Beide Wege teilen sich dieselbe Geometrie. Die DIN-5008-Positionen — Anschriftfeld, Falzmarken bei 105/210 mm (bzw. 87/192 mm), Lochmarke bei 148,5 mm — werden als absolute Papierkoordinaten gesetzt, damit die Empfängeranschrift im Fensterkuvert sitzt. Die Druckränder setzt das Plugin automatisch (Seite 1: 10 mm oben, Folgeseiten: 25 mm, unten überall 20 mm).

## Dokumentation

- [Dokumentations-Index](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/README.md) — alle Anleitungen an einem Ort (englisch).
- [Getting started](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/tutorial.de.md) — dein erster Brief, von der leeren Notiz zum PDF.
- [Troubleshooting](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/troubleshooting.md) — die genaue Meldung, ihre Ursache und die Abhilfe (englisch).
- [Referenz — Frontmatter-Felder](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/frontmatter.de.md) · [Einstellungen](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/settings.de.md) · [Theming / CSS-Tokens](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/theming.de.md)
- [Erläuterung — DIN-5008-Maße](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/explanation/din5008.de.md)

## Theming

Stil und Infozeile wählst du direkt in den Einstellungen — ganz ohne CSS. Für Feinschliff darüber hinaus läuft das Aussehen komplett über CSS Custom Properties (Design-Tokens): Das Feld **Eigenes CSS** (**Einstellungen → Darstellung**) ist mit einem vollständig auskommentierten Preset vorbefüllt — eine Zeile einkommentieren und anpassen; der Button **Preset zurücksetzen** (Zeile **Eigenes CSS zurücksetzen**) stellt diesen Ausgangszustand nach einer Rückfrage wieder her (dein bisheriges CSS wird als `custom-css-backup.css` im Plugin-Ordner gesichert), alternativ [`presets/letterhead-theme.css`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/presets/letterhead-theme.css) kopieren. Als *DIN-kritisch* markierte Geometrie-Tokens halten die Anschrift im Kuvertfenster — bewusst ändern. Vollständige Tokenliste: [docs/reference/theming.de.md](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/theming.de.md).

## Entwicklung

TypeScript, per `esbuild` zu `main.js` gebündelt. `main.js` ist Build-Output (gitignored, nicht committet) — einmal Abhängigkeiten installieren, dann bauen und ins Vault deployen.

```bash
npm install
npm run build     # Typecheck + esbuild → main.js
npm test          # vitest
npm run gate      # Typecheck (src, Tests, Skripte) + Test + check:pure + Lint + Build
npm run deploy    # bauen, dann main.js manifest.json styles.css → $OBSIDIAN_PLUGIN_DIR kopieren
```

Vollständige Architektur-Hinweise stehen in [`docs/internal/architecture.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/internal/architecture.md), ihre Begründungen in [`docs/internal/decisions.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/internal/decisions.md); die verbleibenden bewussten Abweichungen vom Workspace-Profil `ts-node · obsidian-plugin` stehen in `AGENTS.md`.

## Datenschutz & Sicherheit

Letterhead läuft auf deinem Gerät: keine Telemetrie, kein Tracking, keine eigenen Server. Eine Netzanfrage entsteht nur für Web-Inhalte, die der Brieftext selbst enthält, etwa ein `http`- oder `https`-Bild, eine eingebettete Webseite oder ein Video (bei Vorschau, Druck und Export geladen; ein Logo wird aus deinem Vault gelesen und nie geholt). Die Quelle ist TypeScript in `src/`, lesbar und prüfbar; `main.js` selbst ist Build-Output, keine committete Datei. Base64-Kodierung (`bytesToBase64`) bettet dein Logo und beim Export am Desktop die Bilder des Briefs als inline `data:`-URLs ein. Über den Release-Workflow gebaute GitHub-Releases tragen eine Sigstore/SLSA-Build-Provenance-Attestation, die GitHub Actions frisch aus der getaggten Quelle erzeugt — prüfe mit `gh attestation verify main.js --repo johannes-kaindl/obsidian-letterhead`, dass das laufende `main.js` aus dieser Quelle stammt. 1.6.5 und 1.6.6 wurden nicht so gebaut und haben keine Attestation; sie liefern stattdessen `checksums.sha256`; [`SECURITY.de.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/SECURITY.de.md) erklärt, was welcher Weg belegt, wie du einen Build in der Zwischenzeit selbst prüfst und wie du Sicherheitslücken meldest.

## Lizenz

Code: **AGPL-3.0-or-later** — siehe [`LICENSE`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE); kommerzielle Dual-License-Option in [`LICENSING.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSING.md).

Dokumentation/Texte: **CC BY-SA 4.0** — siehe [`LICENSE-DOCS`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE-DOCS).
