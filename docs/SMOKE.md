---
plugin: letterhead
bereich: internal
summary: "Erfüllt CORE-TEST-02 (b): das getrackte Werkzeug, das die mechanisch entscheidbaren Abnahmepunkte gegen ein echtes Obsidian fährt statt gegen den Mock."
---

# GUI-Smoke — Abnahme gegen ein laufendes Obsidian

Erfüllt CORE-TEST-02 (b): das **getrackte** Werkzeug, das die mechanisch entscheidbaren Abnahmepunkte gegen ein echtes Obsidian fährt statt gegen den Mock.

```bash
npm run build
npm run smoke:gui -- --setup          # Staging-Vault aus fixtures/vault/ bauen
npm run smoke:gui                     # Lauf gegen Port 9222, Vault obsidian-letterhead
npm run smoke:gui -- --port 9334      # gegen eine Zweitinstanz
npm run smoke:gui -- --keep           # erzeugte PDFs stehen lassen (Ansehen)
```

## Warum das PDF der Prüfgegenstand ist, nicht das DOM

Letterheads teuerste Defekte lagen alle in der Naht zwischen Obsidian und der puren Engine: **das Export-DOM ist nicht das Preview-DOM.** Drei belegte Fälle, alle gegen den Obsidian-Mock unsichtbar:

- Ein Fence, der ohne Leerzeile an einer Textzeile klebt, ist valides CommonMark. Der interne Platzhalter landete per Soft Break im selben Absatz, wurde nicht mehr aufgelöst — der Codeblock fiel aus dem PDF, und `LETTERHEADCODE0` wurde als Fließtext gedruckt. Bestand seit 1.4.0, behoben in 1.6.4 (Prüfpunkt **E4**).
- MathJax und nacktes SVG tragen keinen Textknoten; der Fallback prüfte nur `textContent` und ließ sie **spurlos und ungezählt** fallen — die Sammel-Notice schwieg, während Inhalt fehlte (**E5**, **E7**).
- `- [ ]` und `- [x]` wurden optisch gleiche Bullets: der Brief log über den Stand der Aufgaben (**E2**).

Der Treiber misst deshalb **die Datei, die im Vault landet**. Das ist zugleich der einzige Ort, an dem sich Degradation von Verlust unterscheiden lässt: ein PDF ohne die Grafik und ohne Zähler sieht von innen genauso aus wie eines, in dem nie eine war.

Gelesen wird ohne PDF-Bibliothek: die Engine schreibt ihre Content-Streams unkomprimiert und jeden Textlauf als `(...) Tj`, escaped werden nur `(`, `)` und `\`. Das Fixture trägt dafür `MARK…`-Marker an jedem Feld und jedem Element — sie machen mechanisch entscheidbar, was den Weg durch `dom-to-ir` und die Layout-Schicht überstanden hat.

Die WinAnsi-Rückschrift im Treiber (`winAnsi()`) ist kein Beiwerk: Latin-1 und WinAnsi stimmen erst ab `0xA0` überein, und das **€** liegt bei `0x80`. Ohne sie wäre C6 dauerhaft rot bei intaktem Code — ein Prüfwerkzeug, das seinen eigenen Messkanal falsch dekodiert, meldet den Fehler beim Prüfling.

## Was der Treiber bewusst NICHT auslöst

`letterhead:print-letter` ruft auf dem Desktop `doPrint()` und öffnet den **OS-Druckdialog**. Ein modaler Systemdialog blockiert jede weitere CDP-Kommunikation; der Lauf hinge, und niemand sähe warum. Gemessen wird stattdessen `letterhead:export-letter-pdf` (`exportViaPdf`, Vektor-Engine, Gruppen B–I) und der Haupt-Befehl `letterhead:export-letter` (Kit-Druckmodul, Gruppe J) — beide ohne Dialog. Der Druckdialog bleibt Handarbeit und steht als übersprungener Punkt im Protokoll.

Ebenfalls übersprungen und im Lauf begründet: die iOS-Share-Kaskade (`navigator.share()` und das System-Share-Sheet, plattformgebunden; der Desktop-Teil `canShare` falsch → `openWithDefaultApp` läuft in I1–I4 gegen einen Stub) und das SVG-Logo im Briefkopf — auf iOS taintet WebKit dort das Canvas (bekannter, vorbestehender Bug), auf dem Desktop rastert Chromium korrekt. Ein grüner Punkt auf dem Desktop würde die Grenze verdecken statt sie zu messen.

## Voraussetzung

⚠️ **Der Debug-Port ist geteilte Infrastruktur.** Vor jedem Lauf prüfen, wer sonst an Obsidian hängt — ein `quit` zerstört fremde Messreihen, und der eigene Lauf ist danach sauber grün:

```bash
lsof -nP -iTCP:9222 -sTCP:LISTEN >/dev/null && echo "läuft bereits — NICHT beenden"
curl -s http://127.0.0.1:9222/json/list | grep -o '"title":"[^"]*"'   # wen träfe ein Quit?
```

Der CDP-Lock ist die Eintrittskarte, nicht eine Schutzoption:

```bash
python3 ~/.claude/hooks/obsidian-cdp-lock.py acquire --label obsidian-letterhead \
  --exclusive focus --intent "GUI-Smoke, ca. 3 min, Staging-Vault obsidian-letterhead"
npm run smoke:gui
python3 ~/.claude/hooks/obsidian-cdp-lock.py release
```

**`--exclusive focus`, nicht `quit-reload`:** der Treiber ruft `requireVisible`, holt das Fenster also nach vorn. Ein fremdes `activate` mittendrin zerschösse die Messung, und `quit-reload` deckt nur `{quit}`. Umgekehrt gilt dasselbe — hält jemand anderes einen `focus`-Lock, hilft auch **keine Zweitinstanz**: der macOS-Fokus ist systemweit, nicht instanzgebunden. Dann warten.

## Prüfpunkte

| Gruppe | Punkte |
|---|---|
| **A · Grundlage** | Plugin geladen · alle fünf Befehle registriert · Ribbon-Knopf |
| **B · Vektor-PDF** | PDF entsteht neben der Notiz · Datei ist ein PDF · Notice nennt den Pfad · Core-14-Schriften ohne `/FontFile` |
| **C · Briefinhalt** | Empfängeranschrift (3 Zeilen) · Betreff/Anrede/Gruß/Unterschrift · Infoblock-Bezugszeichen · Anlagenvermerk · Absender aus den Einstellungen · Umlaute und € als WinAnsi · Fließtext samt Auszeichnungen |
| **D · Frontmatter** | englische Aliasse · Schlüssel case-insensitiv, Trennzeichen egal · `language: en` schaltet die Brief-Etiketten · Degradations-Platzhalter folgt der Briefsprache · Formel trägt ihre LaTeX-Quelle in der Briefsprache (`[Formula: …]`) |
| **E · Reiche Inhalte** | Tabelle · Task-Zustände unterscheidbar · Codeblock · **klebender Fence** · rohes SVG → `[Grafik]` · PNG als `/DCTDecode` eingebettet · Notice zählt die vereinfachten Elemente · Formeln (im Satz und als Block) stehen als `[Formel: <Quelle>]` im PDF, die Quelle genau einmal |
| **F · Mehrseitigkeit** | Umbruch auf mehrere Seiten · erster, mittlerer und letzter Absatz sind da |
| **G · Ablage** | `nextToNote` im Unterordner · zweiter Export zählt hoch statt zu überschreiben · Dateiname folgt `{datum} {empfaenger}` · `customFolder` legt den Zielordner an |
| **H · Vorschau** | Modal öffnet · paginiert in `.bk-sheet` · Falz- und Lochmarken gezeichnet |
| **I · Teilen** | Fremddatei im Export-Ordner löst die Rückfrage aus, „Keep them“ lässt sie liegen · „Delete them“ löscht sie · ohne Fremddatei keine Rückfrage, die Datei geht einmal an die (Stub-)Standard-App · Gegenprobe: die Antwort entscheidet. Prüfung und Stub liegen in `tools/obsidian-cdp/teilen.ts` im Dach |
| **J · Browser-PDF** | `export-letter` schreibt am Desktop ein Chromium-PDF (Producer `Skia/PDF`, Marker per Poppler `pdftotext` gelesen, nicht mit dem Vektor-Leser des Treibers) · Rückfall: ist `plugin.desktopPrint` durch einen Wurf ersetzt, entsteht das Vektor-PDF (kein Skia-Producer, Marker im Vektor-Text) und der Hinweis «The browser PDF failed …» erscheint. Beide Punkte tragen die Gegenprobe im jeweils anderen |
| **M · Dekoration** | `Smoke-Degradation.md`: das Icon eines Callouts ist Dekoration und zählt nicht als `[Grafik]`: genau ein `[Grafik]` (das rohe SVG), zwei `[Formel: …]`, die Notice meldet «3 Element(e)», das Callout steht mit Text da (M1; Gegenprobe 2026-11-14: mit abgeschaltetem `isDecorative` im vendorten `dom-to-ir` zählt das Icon mit, `[Grafik]` 2× und «4 Element(e)», M1 rot) |
| **N · Waisenschutz** | `Smoke-Waisen.md`: Überschrift und Bild stehen auf derselben Seite, und zwar auf der zweiten, die letzte Füllzeile auf der ersten (N1). Der Treiber liest die Seiten aus den Content-Streams (`pdfSeitenInhalt`); steht alles auf Seite 1, ist der Fall nicht hergestellt und der Punkt „nichts gemessen“. Gegenprobe im Unit-Test des Kits `tests/apps/letterhead/waisenschutz.test.ts` (dort liegt eine Kopie der Fixture; wer `Smoke-Waisen.md` ändert, ändert beide) (Schutz abgeschaltet: Überschrift allein auf Seite 1). Das Kit zählt den Abstand unter der Überschrift seit obsidian-kit 0.96.0 in der Vorausschau mit (gemessen 2026-12-02: N1 grün). |
| **K · Name neben dem Logo** | PNG-Logo, Rücksendezeile fest gesetzt (automatisch trüge sie den Namen auch ohne die Option): der Absendername steht nur bei eingeschalteter `showNameWithLogo` im PDF, im Vektor-PDF (K1) und im Browser-PDF (K2), je Richtung gemessen |
| **L · Mermaid und Bild** | `Smoke-Mermaid.md`: ein Mermaid-Fence in Callout und Zitat steht als lesbarer Quelltext im Vektor-PDF (L1; der Vektor-Weg zeichnet kein Mermaid, `docs/internal/decisions.md`) · im Browser-PDF ist das Diagramm gezeichnet (L2: Knotenbeschriftung als Text, der Quelltext «graph LR» steht nicht mehr da), die Rahmentexte stehen, und das PNG der Fixture (64×64) steht genau einmal als Rasterbild, gelesen mit Poppler (`pdfimages`; ein nicht geladenes Bild druckt Chromium als Symbol 14×16 und zählt nicht). Mutationsprobe 2026-11-14: mit abgeschaltetem Einbetten wird L2 rot |
| **O · Breite Inhalte** | Browser-PDF, gelesen mit Poppler (`pdftotext -bbox`), Schriftgröße gegen den gewöhnlichen Brief `Smoke.md`: `Smoke-Rechnung.md` (sieben Spalten) behält Wörter, Datum und Preis am Stück und steht in voller Größe auf dem Blatt (O1) · `Smoke-Breit.md` (acht unteilbare Spalten, breiter als das Papier) verliert keinen Text und schrumpft nicht (O2) · `Smoke-Breit-40.md` (vierzig Spalten) meldet, dass etwas breiter ist als die Seite, die beiden anderen melden nichts (O3). Wie die Spalten den Platz teilen, prüft das Kit (`tests/wide-tables.test.ts`) |

**Nicht mechanisch geprüft und deshalb weiter Handarbeit:** wie der Brief *aussieht* — die DIN-Maße am Fensterkuvert, Grauwert, Umbruchästhetik, Logo-Platzierung. Dafür bleibt der Blick aufs Papier (siehe `tools/render-hero.sh`).

## Durchläufe

| Datum | Obsidian | Ergebnis | Gegenprobe |
|---|---|---|---|
| 2026-09-02 | 1.13.7 | **33/33 grün**, 3 begründet übersprungen | **32/33 — genau E4 rot** |
| 2026-09-02 (Kit 0.30.0) | 1.13.7 | **34/34 grün** | **33/34 — genau D4 rot** |
| 2026-10-18 (Teilen I1–I4) | 1.14.4 | **40 grün · 0 rot · 3 übersprungen · 0 nichts gemessen** von 43 (davor 36 von 39) | **38 grün · 2 rot — genau I1 und I4** (in `share-export.ts` die Zeile `if (!clear) return;` ausgebaut, danach zurückgesetzt und neu gebaut: wieder 40 grün) |
| 2026-11-10 (Formeln D5/E8, Kit `pdf/*` 0.82.2) | 1.15.1 | **42 grün · 0 rot · 3 übersprungen · 0 nichts gemessen** von 45 (G5 in 2 von 5 Läufen auf dem neuen Build rot, siehe unten) | **40 grün · 2 rot — genau D5 und E8** (Build vom Stand `29cae5a`, Kit 0.60.2, zurückgesetzt und neu gebaut: wieder 42 grün) |
| 2026-11-11 (Welle 32: Drei Befehle, Browser-PDF J1/J2, Name neben Logo K1/K2) | 1.15.1 | **46 grün · 0 rot · 3 übersprungen · 0 nichts gemessen** von 49 (Baseline davor 42 von 45) | J2 ist die Gegenprobe zu J1 (abgeschaltetes Druckmodul → Vektor-PDF ohne Skia-Producer); K1/K2 messen beide Richtungen. Läufe unter `--exclusive all`: 1 von 6 brach in F mit „Zeitüberschreitung: Runtime.evaluate“ ab (frischer Lauf danach grün), unter `focus` nicht wiederholt |
| 2026-11-24 (Welle 37: @page-Ränder des Browser-PDFs J3/J4) | 1.15.1 | **52 grün · 0 rot · 3 übersprungen · 0 nichts gemessen** von 55 (Baseline davor 49 von 52 nach Welle 32/36 nicht neu gezählt) | J4 ist die Gegenprobe zu J3: Folgeseiten oben ab 25,2 mm und volle Seiten unten 24,5 mm vor der Kante (Standard), mit `--bk-print-margin-*` auf 0mm ab 0,4 mm und 0,7 mm; Mutationsprobe am Plugin-Code (2026-11-24, Zweitinstanz, je ein Lauf, danach zurückgesetzt): `@page` in `STANDALONE_WRAPPER_CSS` ohne die Tokens (feste 25/20 mm) → **51 grün · genau J4 rot** (beide Läufe 25,2 mm statt 25,2 mm); `PRINT_MARGIN_TOP_FOLLOW_MM` von 25 auf 5 → **50 grün · J3 und J4 rot** (J3: Folgeseiten oben ab 5,4 mm statt ≥ 25 mm). Ohne Mutation 52 grün |
| 2026-12-02 (Welle 40: Floor 1.15.1, Kit 0.116.0, Rendern über withRenderedNote) | 1.15.1 | **52 grün · 0 rot · 3 übersprungen · 0 nichts gemessen** von 55 | Zwischenstand mit Vektor-Weg am Dokument: 51 grün · 1 rot (L1, Mermaid in Callout und Zitat als `[Grafik]` statt Quelltext), deshalb rendert der Vektor-Weg wieder lose |
| 2026-12-25 (breite Inhalte O1–O3) | 1.16.2 | **56 grün · 0 rot · 3 übersprungen · 0 nichts gemessen** von 59, an einer Kopie von `f29fcae` mit `wide-tables` aus obsidian-kit main (`281db626e`); am gehobenen Stand wiederholen | keine am Smoke; im Kit dreizehn Mutationen der Regel, alle erkannt |

**Zur Gegenprobe vom 2026-09-02:** ausgebaut wurde die Leerzeilen-Polsterung in `extractCodeBlocks` (`src/vendor/kit/pdf/code-blocks.ts`) — der Fix, der den Codeblock-Verlust bei klebendem Fence behoben hat. E4 wurde rot und nannte dabei das historische Symptom wörtlich: *„Inhalt FEHLT · LETTERHEADCODE als Fließtext SICHTBAR"*. **Kein anderer Punkt fiel mit** — insbesondere blieb E3 (Codeblock *mit* Leerzeile davor) grün, was belegt, dass E4 den klebenden Fall misst und nicht Codeblöcke im Allgemeinen. Der Vendor-Baum wurde danach per `git checkout` wiederhergestellt; Gate grün, und der Build im Staging-Vault ist per sha1 wieder identisch mit dem Repo-Build.

**Zwei Mängel fand der erste Lauf im Treiber selbst, nicht im Plugin** (beide behoben):

- `readSettings` lief **vor** Prüfpunkt A1. Fehlte das Plugin, brach der Lauf mit `TypeError … reading 'settings'` ab — einer Meldung, die auf einen Treiberdefekt zeigt statt auf den tatsächlichen Zustand. A1 läuft jetzt zuerst.
- Ein frisch gebauter Staging-Vault startet in Obsidians **Restricted Mode**; die `community-plugins.json` des Fixtures allein hebt das nicht auf. Der Treiber schaltet jetzt selbst frei — aber nur, wenn der Vault-Name dem Repo-Namen entspricht. In einem fremden Vault wäre das ein Eingriff in den Wirt; dort bleibt der Punkt rot und nennt den Grund.

**Womit der Lauf gefahren wurde:** einer **eigenen Zweitinstanz** auf Port 9334 (`--user-data-dir` mit eigener `obsidian.json`, in der der Staging-Vault vor dem Start steht). Zwei Gründe: an der regulären Instanz hingen acht fremde Vault-Fenster, und `obsidian://open?path=` hat den frisch gebauten Vault **nicht** registriert (gemessen 17:03 — `obsidian.json` blieb unverändert). Der CDP-Lock wird trotzdem genommen: der macOS-Fokus ist systemweit, eine Zweitinstanz ändert daran nichts.

## Was der zweite Durchlauf gelehrt hat (2026-09-02, Kit 0.30.0)

**D4 ist der einzige Punkt, der die Platzhalter-Verdrahtung überhaupt messen kann.** Im deutschen Brief liefert der Kit-Default denselben Text (`[Grafik]`) — ein weggefallenes `placeholders` bliebe dort unsichtbar. Deshalb trägt `Smoke-Englisch.md` ein rohes SVG, und deshalb stehen die beiden erwarteten Texte dort **absichtlich nicht im Fließtext**: in der ersten Fassung taten sie das, wurden mitgedruckt, und D4 konnte nicht mehr unterscheiden, ob das Wort vom Platzhalter oder aus dem Erklärsatz stammte. Wer das Fixture kürzt, nimmt dem Punkt seinen Gegenstand.

⚠️ **Ein Gegenproben-Skript, das mit `git checkout` aufräumt, löscht uncommittete Arbeit.** Am 2026-09-02 hat genau das die frisch gebaute Verdrahtung entfernt — der Lauf davor war grün gewesen *für Code, den es danach nicht mehr gab*. Aufgefallen ist es nur, weil nach einer Fixture-Reparatur noch einmal gefahren wurde. **Also: erst committen, dann sabotieren.** Dann ist `git checkout` im Aufräumpfad eine Rückkehr zum geprüften Stand statt ein Datenverlust. Wer nicht committen will, sichert die Datei vorher als Kopie und spielt die zurück — der Zustand vor der Sabotage ist der Bezugspunkt, nicht `HEAD`.

## Formeln im Vektor-PDF (2026-11-10)

MathJax 4 schreibt die Glyphen einer Formel als echten Text in `mjx-c`; die Quelle überlebt nur in `mjx-math[data-latex]`. Der Wandler übernahm bis Kit 0.82.2 den Text (`E = mc^2` wurde zu `=2`). D5 (englischer Brief, `[Formula: …]`) und E8 (deutscher Brief, im Satz und als Block) messen die Datei; die Fixtures tragen die Quelle mit einem Marker (`MARKFORMELI`, `MARKFORMELB`, `MARKENFORMEL`), damit ein Glyphenrest vom Treffer unterscheidbar ist. Gegengelesen mit `pdftotext` an den erhaltenen PDFs, unabhängig vom Treiber. Die Verdrahtung `phFormulaSource` → `mathSource` in `main.ts` misst nur dieser Smoke; der Vitest-Test in `tests/vendor-smoke.test.ts` speist die Platzhalter selbst ein.

**G5 war auf Obsidian 1.15.1 unstet und ist behoben (2026-11-12):** `messeOrdnerFeld` las die Vorschlagsliste nach dem `input`-Ereignis nach einem festen Schlaf von 400 ms (0 statt 4 Vorschläge in 2 von 4 Läufen auf dem neuen Build, 1 von 4 auf `29cae5a`, je frischer Prozess, 2026-11-10). Der Treiber löst `input` jetzt erneut aus und wartet mit `pollUntil` auf die gefüllte Liste (bis 8 s). Nach der Umstellung 10 von 10 frischen Läufen grün (jeweils 4 Vorschläge, 46 grün · 0 rot · 3 übersprungen · 0 nichts gemessen, Obsidian 1.15.1, 2026-11-12). Der Defekt lag im Treiber, nicht im Plugin.
