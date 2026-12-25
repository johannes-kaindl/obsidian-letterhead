---
plugin: letterhead
bereich: tutorial
summary: "Ziel: in fünf Minuten von einer leeren Notiz zu einem fertigen PDF-Geschäftsbrief."
---

# Tutorial — dein erster Brief

> 🇩🇪 Deutsch · [🇬🇧 English](tutorial.md)

Ziel: in fünf Minuten von einer leeren Notiz zu einem fertigen PDF-Geschäftsbrief.

## 1. Plugin installieren & aktivieren

`manifest.json`, `main.js` und `styles.css` nach `<dein-vault>/.obsidian/plugins/letterhead/` kopieren (oder `npm run deploy`), dann in Obsidian → Einstellungen → Community-Plugins neu laden und **Letterhead** aktivieren.

## 2. Absender & Stil einmalig einstellen

Einstellungen → **Letterhead**:

- **Absender-Profil** ausfüllen (Name, Firma, Straße, PLZ + Ort, Telefon, E-Mail, Website). Gilt für alle Briefe, pro Brief überschreibbar.
- **Stil** wählen: Sachlich (neutral serifenlos), Klassisch (Serife) oder Technisch (monospaced Akzente).
- **Infozeile**: „Vollständig“ (Infoblock mit Zeichen/Datum) oder „Nur Datum“ (schlichte Orts-/Datumszeile, z. B. für Bewerbungen und Privatpost).

## 3. Eine Brief-Notiz anlegen

Neue Notiz öffnen, dann Befehlspalette → **Brief-Frontmatter in Notiz einfügen** — das legt die wichtigsten Felder an (auch als Button **In aktive Notiz einfügen** in den Einstellungen unter **Frontmatter (pro Brief)**). Ausfüllen, darunter den Brieftext schreiben:

```markdown
---
empfaenger:
  - Muster GmbH
  - Frau Erika Beispiel
  - Musterstraße 12
  - 12345 Musterstadt
betreff: Angebot Nr. 2026-0042
anrede: Sehr geehrte Frau Beispiel,
datum: 2026-06-10
anlagen:
  - Leistungsverzeichnis
  - AGB
---

vielen Dank für Ihre Anfrage. Anbei unser Angebot …
```

Listen wie `empfaenger` und `anlagen` haben einen Listenpunkt pro Zeile und lassen sich auch bequem in Obsidians Eigenschaften-Ansicht pflegen. Alle Felder (inkl. `absender` als Liste, `stil`, `infozeile`, Infoblock-Zeilen): [Frontmatter-Referenz](reference/frontmatter.de.md). Ein vollständiges Beispiel liegt unter [`examples/example-letter.md`](../examples/example-letter.md).

## 4. Vorschau prüfen

Befehlspalette → **Brief-Vorschau öffnen**. Die Vorschau zeigt die fertigen A4-Seiten inklusive Seitenumbrüchen — so siehst du das Layout, ohne zu drucken.

## 5. Als PDF exportieren

Befehlspalette oder Briefumschlag-Icon → **Brief als PDF exportieren**.

- **Desktop (macOS/Windows/Linux):** Das Plugin rendert den Brief und druckt ihn mit der Browser-Engine von Obsidian in eine PDF-Datei — ohne Dialog. Die Datei landet dort, wo du das **Ausgabeziel** eingestellt hast (Einstellungen → Ablage), standardmäßig neben der Notiz. Für Papier nimmst du stattdessen **Brief drucken (Druckdialog)**: Es öffnet sich der Druckdialog des Betriebssystems; Skalierung auf **100 %** lassen. Scheitert das Drucken in eine Datei, baut das Plugin stattdessen das Vektor-PDF und zeigt einen Hinweis. **Brief als PDF exportieren (Vektor, feste DIN-Gestaltung)** baut dieses Vektor-PDF mit Absicht; es ignoriert Klassen- und Schriftregeln aus deinem eigenen CSS.
- **iPhone/iPad:** Das Plugin baut die fertige PDF selbst — ein echtes, textselektierbares Vektor-PDF — und schreibt sie dorthin, wo du das **Ausgabeziel** eingestellt hast (Einstellungen → Ablage). Danach öffnet sich das System-Teilen-Menü mit der fertigen Datei: **„In Dateien sichern“** tippen oder beliebig weiterleiten. Mit *Teilen / in anderer App öffnen* wird die Datei nur geteilt und nicht in einem sichtbaren Ordner deines Vaults gespeichert. Das ist der ganze Export — ein Tipp, keine HTML-Zwischendatei, kein Umweg über die Schnellansicht.

Druckränder setzt das Plugin automatisch (Seite 1 oben 10 mm, Folgeseiten 25 mm, unten 20 mm) — gelten auf beiden Wegen, also nichts anpassen.

## 6. Falten & Kuvertieren

An den Falzmarken (links, bei 105/210 mm) falten und so ins DIN-lang-Fensterkuvert stecken, dass die Anschrift im Fenster liegt. Sitzt sie bei deinem Kuvert ein paar Millimeter zu hoch, hilft die Einstellung **Druckversatz oben (mm)** (2–4 mm).

## Weiter

- Alle Felder: [Frontmatter-Referenz](reference/frontmatter.de.md)
- Alle Einstellungen: [Einstellungs-Referenz](reference/settings.de.md)
- Feinschliff per CSS: [Theming / CSS-Tokens](reference/theming.de.md)
- Warum diese Maße: [DIN 5008](explanation/din5008.de.md)
