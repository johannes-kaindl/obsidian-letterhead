---
plugin: letterhead
bereich: tutorial
summary: "Goal: go from an empty note to a finished PDF business letter in five minutes."
---

# Tutorial — your first letter

> 🇬🇧 English · [🇩🇪 Deutsch](tutorial.de.md)

Goal: go from an empty note to a finished PDF business letter in five minutes.

## 1. Install & enable the plugin

Copy `manifest.json`, `main.js` and `styles.css` into `<your-vault>/.obsidian/plugins/letterhead/` (or run `npm run deploy`), then in Obsidian → Settings → Community plugins reload and enable **Letterhead**.

## 2. Set sender & style once

Settings → **Letterhead**:

- Fill in the **Sender profile** (name, company, street, postal code + city, phone, email, website). It applies to every letter and is overridable per letter.
- Choose a **Style**: Neutral (sans-serif), Classic (serif) or Technical (monospaced accents).
- **Info line**: "Full" (info block with reference/date) or "Date only" (a plain place/date line, e.g. for job applications and private mail).

## 3. Create a letter note

Open a new note, then run the command palette → **Insert letter frontmatter into note** — this scaffolds the most important fields (also available as the button **Insert into active note** in the settings under **Frontmatter (per letter)**). Fill them in and write the letter text below:

```markdown
---
recipient:
  - Muster GmbH
  - Frau Erika Beispiel
  - Musterstraße 12
  - 12345 Musterstadt
subject: Quote no. 2026-0042
salutation: Dear Ms Beispiel,
date: 2026-06-10
enclosures:
  - Schedule of services
  - Terms and conditions
---

Thank you for your enquiry. Please find our quote enclosed …
```

Lists such as `recipient` and `enclosures` have one bullet per line and can also be edited comfortably in Obsidian's Properties view. All fields (including `sender` as a list, `style`, `layout` for the info line, info-block rows): [frontmatter reference](reference/frontmatter.md). A complete example lives at [`examples/example-letter.md`](../examples/example-letter.md).

## 4. Check the preview

Command palette → **Open letter preview**. The preview shows the finished A4 sheets including page breaks — so you can see the layout without printing.

## 5. Export as PDF

Command palette or the envelope icon → **Export letter as PDF**.

- **Desktop (macOS/Windows/Linux):** The plugin renders the letter and prints it to a PDF file with Obsidian's browser engine — no dialog. The file goes to whatever you set as **Output destination** (Settings → Storage), next to the note by default. For paper, use **Print letter (print dialog)** instead: the operating system's print dialog opens; keep scaling at **100%**. If printing to a file fails, the plugin builds the vector PDF instead and shows a notice. **Export letter as PDF (vector, fixed DIN layout)** builds that vector PDF on purpose; it ignores class and font rules from your Custom CSS.
- **iPhone/iPad:** The plugin builds the finished PDF itself — a real, text-selectable vector PDF — and writes it to whatever you set as **Output destination** (Settings → Storage). Then the system share sheet opens with the finished file: tap **"Save to Files"** or send it anywhere. With *Share / open in another app* the file is only shared, not saved to a visible folder of your vault. That is the whole export — one tap, no intermediate HTML file, no Quick Look detour.

The plugin sets the print margins automatically (page 1: 10 mm top, continuation pages: 25 mm, bottom: 20 mm) — this applies on both paths, so there's nothing to adjust.

## 6. Fold & insert into the envelope

Fold along the fold marks (left edge, at 105/210 mm) and slip the letter into the DIN-long window envelope so the address sits in the window. If it sits a few millimetres too high for your envelope, the **Print offset top (mm)** setting helps (try 2–4 mm).

## Next

- All fields: [frontmatter reference](reference/frontmatter.md)
- All settings: [settings reference](reference/settings.md)
- Fine-tuning with CSS: [theming / CSS tokens](reference/theming.md)
- Why these measurements: [DIN 5008](explanation/din5008.md)
