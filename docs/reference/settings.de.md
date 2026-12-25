---
plugin: letterhead
bereich: reference
summary: "Referenz der Einstellungen von Letterhead."
---

# Referenz — Einstellungen

> 🇩🇪 Deutsch · [🇬🇧 English](settings.md)

Einstellungen → Community-Plugins → **Letterhead**. Die Plugin-UI folgt der Obsidian-App-Sprache (Englisch als Standard, Deutsch lokalisiert); diese Referenz nennt die deutschen Bezeichnungen. Die Sprache des **Briefs** ist davon unabhängig (Einstellung **Briefsprache**).

Die Seite beginnt mit einer Hilfe-Zeile und der **Übersicht**, einem Menü, das zu den Bereichen darunter springt. **Aufbau der Einstellungen** unter [Darstellung](#darstellung) ändert diese Gliederung.

## Brief

| Einstellung | Werte | Bedeutung |
|-------------|-------|-----------|
| **Layout** | `DIN 5008 (deutscher Standard)` · `Modern / international` | Brief-Grundlayout. DIN = deutscher Standard, fensterkuvert-tauglich; Modern = freies, internationales Layout. Nur Browser-PDF, Druckdialog und Vorschau: das Vektor-PDF nutzt immer DIN. |
| **Stil** | `A · Sachlich (neutral serifenlos)` · `B · Klassisch (Serife)` · `C · Technisch (monospaced Akzente)` | Komplettes Erscheinungsbild (Schrift, Farben, Abstände, Briefkopf-Typo). Pro Brief per Frontmatter `stil` überschreibbar. |
| **Infozeile** | `Vollständig (Infoblock)` · `Nur Datum` | Vollständig: Infoblock rechts neben der Anschrift (Steuernummer, Zeichen, … Datum). Nur Datum: schlichte rechtsbündige Orts-/Datumszeile — für Arbeitgeber- und Privatkorrespondenz. Pro Brief per Frontmatter `infozeile` überschreibbar. |
| **DIN-5008-Form** | `Form A (27 mm)` · `Form B (45 mm)` | Position des Anschriftfelds und der Faltmarken. Form B ist der Standard. |

| Einstellung | Bedeutung |
|---|---|
| **Briefsprache** | Sprache der gedruckten Labels: `Deutsch` (Anlagen, Ihr Zeichen, Datum, Tel.) oder `Englisch` (Enclosures, Your ref., Date, Phone). Pro Brief per Frontmatter `sprache` überschreibbar. |
| **Standard-Grußformel** | Gilt, wenn `gruss` im Frontmatter fehlt. Leer = Sprach-Standard („Mit freundlichen Grüßen" / „Kind regards"). |

### Die drei Stile

| Stil | Charakter |
|------|-----------|
| **A · Sachlich** | Serifenlos (Helvetica/Arial). Der neutrale, sichere Standard für Behörden und Arbeitgeber. |
| **B · Klassisch** | Serifenschrift (Palatino/Georgia). Traditionell, autoritativ, gediegen-persönlich. |
| **C · Technisch** | Serifenloser Fließtext mit monospaced Labels in Kopf, Infoblock und Anlagenvermerk. Diszipliniert, gerastert. |

Alle Stile sind reines Schwarz/Grau und lassen die DIN-Geometrie (Fensterkuvert-Position) unangetastet.

## Absender-Profil

Standard-Absender (Name, Zusatz / Firma, Straße, PLZ und Ort, Telefon, E-Mail, Website). Gilt für alle Briefe und ist pro Brief im Frontmatter überschreibbar (`absender`-Liste oder `absender_name` usw.), ausgenommen die Rücksendeangabe. Name (oder Logo) erscheint links im Briefkopf, die Kontaktdaten rechts.

| Einstellung | Bedeutung |
|-------------|-----------|
| **Rücksendeangabe** | Kleine Zeile über der Empfängeranschrift (fürs Fensterkuvert). Leer = automatisch aus `Name · Straße · PLZ Ort` des Absenders im Brief. Gefüllt steht sie in jedem Brief mit DIN-Layout, auch in einem mit anderem Absender. Das Layout Modern druckt diese Zeile nicht. |

## Elemente

| Einstellung | Bedeutung |
|-------------|-----------|
| **Faltmarken** | Zwei Markierungen zum Falten fürs Fensterkuvert. |
| **Lochmarke** | Markierung bei 148,5 mm zum Abheften. |
| **Druckversatz oben (mm)** | Druckversatz-Feinjustierung (Standard 0): schiebt den gesamten Briefinhalt nach unten, falls die Anschrift im Kuvertfenster zu hoch sitzt; 2–4 mm probieren. Falt-/Lochmarken bleiben papierbezogen unverändert, damit die Faltung stimmt. Druckränder setzt das Plugin immer automatisch: Seite 1 oben 10 mm (der DIN-Briefkopf sitzt konstruktionsbedingt hoch), Folgeseiten oben 25 mm, unten überall 20 mm. |
| **Logo anzeigen** + **Logo-Pfad** | Bild statt Name im Briefkopf; vault-relativer Pfad (z. B. `assets/logo.png`), als data-URL eingebettet. |
| **Namen neben dem Logo anzeigen** | DIN-Layout, mit Logo: zeigt zusätzlich den Absendernamen (und Zusatz) rechts neben dem Logo, auf dessen Höhe zentriert. Standardmäßig aus — nur das Logo, wie bisher. Gilt für Browser-PDF, Druckdialog, Vorschau und Vektor-PDF gleichermaßen. Damit Platz bleibt, wird das Logo auf 14 mm Höhe begrenzt, der Name steht in höchstens 12 pt und bricht auf bis zu drei Zeilen um; ein sehr langer Name kann trotzdem an die Kontaktzeilen stoßen, also kurz halten. |

## Frontmatter (pro Brief)

Eine kompakte Übersicht der Frontmatter-Felder direkt in den Einstellungen, plus die Zeile **Frontmatter-Vorlage einfügen** mit dem Button **In aktive Notiz einfügen** (auch als Befehl **Brief-Frontmatter in Notiz einfügen**): ergänzt Empfänger, Betreff, Anrede, Ort, Datum, Anlagen, Grußformel, Unterschrift, Stil, Infozeile, Sprache und die freien Zeilen `info_1` bis `info_4` im Frontmatter der aktiven Notiz, ohne vorhandene Werte zu überschreiben. Vollständige Referenz: [Frontmatter-Felder](frontmatter.de.md).

## Ablage

| Einstellung | Bedeutung |
|-------------|-----------|
| **Ausgabeziel** | Wohin die exportierte PDF geschrieben wird: **Neben der Notiz** · **Anhang-Ordner** (der aus Obsidians Einstellungen) · **Eigener Ordner** · **Teilen / in anderer App öffnen**. Gilt für beide PDF-Exporte (**Brief als PDF exportieren** und die Vektor-Variante), nicht für den Druckdialog — dort entscheidet das Betriebssystem, wo die Datei landet. Eine vorhandene Datei wird nie überschrieben, sondern bekommt die nächste freie Nummer (`Name 2.pdf`). |
| **Eigener Ordner** | Vault-relativer Zielordner, z.B. `Export/Briefe`. Wird nur angezeigt, wenn **Ausgabeziel** auf *Eigener Ordner* steht — ein Feld, das in den anderen drei Modi wirkungslos ist, wäre eine Falle. |
| **Dateinamen-Schema** | Name der exportierten PDF und Vorschlag im Druckdialog. Siehe die Platzhalter-Tabelle unten. |

### Platzhalter für den Dateinamen

Alles im Feld, was kein Platzhalter ist, bleibt wörtlich stehen; `Brief {date} — {recipient}` funktioniert also genau so. Zeichen, die ein Dateisystem ablehnt, werden ersetzt; bleibt nichts übrig, greift der Notizname. Schemata mit den früheren deutschen Namen (`{notiz}`, `{datum}`, `{datum_lang}`, `{empfaenger}`, `{betreff}`, `{unserzeichen}`) gelten weiter.

| Platzhalter | Ergibt |
|-------------|--------|
| `{note}` | Name der Notiz, aus der der Brief erzeugt wurde. |
| `{date}` | Datum als **YYYY-MM-DD**, damit Briefe im Dateimanager chronologisch sortieren. Das **normalisiert** den Frontmatter-Rohwert, es formatiert nicht das Datum neu, das im Brief gedruckt wird. |
| `{date_long}` | Das Datum so, wie es im Brief steht (gemäß Einstellung **Datums-Locale**). |
| `{recipient}` | Erste Zeile der Empfängeranschrift. |
| `{subject}` | Betreffzeile. |
| `{reference}` | Das Feld `unser zeichen` / `our ref.`. |

### Vorgaben für neue und bestehende Installationen

Neuinstallationen starten mit **Ausgabeziel: Neben der Notiz** und dem Schema **`{date} {recipient}`**. Bestehende Installationen behalten das Verhalten, das sie vor diesen Einstellungen hatten (Ausgabeziel **Teilen / in anderer App öffnen**, Schema **`{note}`**), ein Update ändert also nie stillschweigend, wo deine Briefe landen.

## Darstellung

| Einstellung | Bedeutung |
|-------------|-----------|
| **Theme** | Textfarben und Textschrift aus dem Briefstil (Standard), einem installierten Obsidian-Theme, dem aktiven oder einer `.css`-Datei im Themen-Ordner. Pro Brief per `letter-theme` (oder `theme`) überschreibbar. |
| **Themen-Ordner** | Vault-Ordner mit eigenen Theme-Dateien (`.css`). |
| **Druckprofil** | Wie die Farben für Papier aufbereitet werden: *Wie am Bildschirm* · *Farbdruck, tintensparend* (Standard) · *Schwarz-Weiß-Druck*. |
| **Eigenes CSS** | CSS für Feinheiten jenseits von Stil + Infozeile; wird zuletzt geladen und gewinnt. Das Feld ist mit einem **komplett auskommentierten** (wirkungslosen) Preset vorbefüllt, das alle Tokens dokumentiert — Zeile einkommentieren = aktivieren. Das Vektor-PDF liest nur die einfachen `--bk-*`-Werte (Farben, Größen, Abstände). Siehe [Theming](theming.de.md). |
| **Eigenes CSS zurücksetzen** | Der Button **Preset zurücksetzen** ersetzt das eigene CSS nach einer Rückfrage durch das auskommentierte Preset; das bisherige CSS wird vorher als `custom-css-backup.css` im Plugin-Ordner gesichert. |
| **Schriftart (CSS font-family)** | Optionaler Override. Leer = Standard des gewählten Stils; der Platzhalter zeigt den wirksamen Wert. Nur Browser-PDF, Druckdialog und Vorschau: das Vektor-PDF nutzt die PDF-Standardschrift des Stils. |
| **Druckgröße** | Grundschriftgröße, eingestellt mit einem Schieberegler. Ohne eigenen Wert gilt die Größe des Stils, angezeigt als `10 pt (Stil)`; der Knopf neben dem Regler (**Größe des Stils verwenden**) führt dorthin zurück. |
| **Aufbau der Einstellungen** | So ist die Einstellungsseite gegliedert: **Menü mit Sprungmarken** (Standard, die Übersicht springt zu den Bereichen auf derselben Seite) · **Unterseiten** (jeder Bereich auf einer eigenen Seite) · **Alles auf einer Seite** (alle Bereiche hintereinander, ohne Übersicht). |

## Erweitert

| Einstellung | Bedeutung |
|-------------|-----------|
| **Datums-Locale** | z. B. `de-DE`, `en-GB`, `en-US` — Format der Datumsausgabe. |

> **Seit 1.4.0 entfallen:** Die Einstellung **Mobiler Export** bot einmal die Wahl zwischen dem Vektor-PDF und einem HTML-/Quick-Look-Weg. Der Fallback wurde zugunsten des Degradations-Modells abgeschafft (der mobile Export erzeugt immer eine PDF; was die Engine nicht darstellen kann, wird als Hinweis gemeldet). Das Dropdown ist bei einer späteren Aufräumung entfernt worden; der gespeicherte Schlüssel wird weiterhin akzeptiert, damit alte Konfigurationen laden.
