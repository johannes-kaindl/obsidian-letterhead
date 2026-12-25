---
plugin: letterhead
bereich: reference
summary: "Reference of the Letterhead settings."
---

# Reference — settings

> 🇬🇧 English · [🇩🇪 Deutsch](settings.de.md)

Settings → Community plugins → **Letterhead**. The plugin UI follows the Obsidian app language (English by default, German localised); this reference uses the English labels. The language of the **letter** is independent of this (the **Letter language** setting).

The page starts with a help row and the **Overview**, a menu that jumps to the sections below. **Settings layout** under [Appearance](#appearance) changes this arrangement.

## Letter

| Setting | Values | Meaning |
|---------|--------|---------|
| **Layout** | `DIN 5008 (German standard)` · `Modern / international` | Base letter layout. DIN = German standard, window-envelope-ready; Modern = free, international layout. Browser PDF, print dialog and preview only: the vector PDF always uses DIN. |
| **Style** | `A · Neutral (sans-serif)` · `B · Classic (serif)` · `C · Technical (monospaced accents)` | The complete look (font, colours, spacing, letterhead typography). Overridable per letter via the `style` frontmatter field. |
| **Info line** | `Full (info block)` · `Date only` | Full: info block to the right of the address (tax number, references, … date). Date only: a plain right-aligned place/date line — for employer and private correspondence. Overridable per letter via the `layout` frontmatter field (German: `infozeile`). |
| **DIN 5008 form** | `Form A (27 mm)` · `Form B (45 mm)` | Position of the address field and the fold marks. Form B is the default. |

| Setting | Meaning |
|---|---|
| **Letter language** | Language of the printed labels: `Deutsch` (Anlagen, Ihr Zeichen, Datum, Tel.) or `English` (Enclosures, Your ref., Date, Phone). Overridable per letter via the `language` frontmatter field. |
| **Default closing** | Default closing when `closing` is missing from the frontmatter. Empty = the language default ("Mit freundlichen Grüßen" / "Kind regards"). |

### The three styles

| Style | Character |
|-------|-----------|
| **A · Neutral** | Sans-serif (Helvetica/Arial). The neutral, safe default for authorities and employers. |
| **B · Classic** | Serif typeface (Palatino/Georgia). Traditional, authoritative, refined and personal. |
| **C · Technical** | Sans-serif body text with monospaced labels in the header, info block and enclosure note. Disciplined, gridded. |

All styles are pure black/grey and leave the DIN geometry (window-envelope position) untouched.

## Sender profile

Default sender (name, company/addition, street, postal code and city, phone, email, website). It applies to every letter and is overridable per letter in the frontmatter (`sender` list or `sender_name` etc.), except for the return address line. The name (or logo) appears on the left of the letterhead, the contact details on the right.

| Setting | Meaning |
|---------|---------|
| **Return address line** | A small line above the recipient address (for the window envelope). Empty = generated automatically from `Name · Street · Postcode City` of the letter's sender. Filled in, it stands in every letter with the DIN layout, also in one with another sender. The Modern layout does not print this line. |

## Elements

| Setting | Meaning |
|---------|---------|
| **Fold marks** | Two marks for folding to fit the window envelope. |
| **Hole mark** | Hole mark at 148.5 mm for filing. |
| **Print offset top (mm)** | Print-offset fine-tuning (default 0): shifts the entire letter content downwards if the address sits too high in the envelope window; try 2–4 mm. Fold/hole marks stay paper-relative and unchanged, so the fold remains correct. The plugin always sets the print margins automatically: page 1 top 10 mm (the DIN letterhead sits high by design), continuation pages top 25 mm, bottom 20 mm everywhere. |
| **Show logo** + **Logo path** | Image instead of the name in the letterhead; a vault-relative path (e.g. `assets/logo.png`), embedded as a data URL. |
| **Show name next to the logo** | DIN layout, with a logo: also shows the sender name (and addition) to the right of the logo, centred on its height. Off by default — the logo alone, as before. Applies to the browser PDF, the print dialog, the preview and the vector PDF alike. To make room, the logo is limited to 14 mm height and the name is set in at most 12 pt and wraps to up to three lines; a very long name can still run into the contact lines, so keep it short. |

## Frontmatter (per letter)

A compact overview of the frontmatter fields directly in the settings, plus the row **Insert frontmatter template** with the button **Insert into active note** (also the command **Insert letter frontmatter into note**): adds recipient, subject, salutation, place, date, enclosures, closing, signature, style, info line, language and the free rows `info_1` to `info_4` to the frontmatter of the active note without overwriting existing values. Full reference: [frontmatter fields](frontmatter.md).

## Storage

| Setting | Meaning |
|---------|---------|
| **Output destination** | Where the exported PDF is written: **Beside the note** · **Attachment folder** (the one from Obsidian's settings) · **Custom folder** · **Share / open in another app**. Applies to both PDF exports (**Export letter as PDF** and its vector variant), not to the print dialog — there the OS decides where the file goes. An existing file is never overwritten: the next free number is appended instead (`Name 2.pdf`). |
| **Custom folder** | Vault-relative target folder, e.g. `Export/Letters`. Only shown when **Output destination** is set to *Custom folder* — a field that is inert in the other three modes would be a trap. |
| **Filename template** | Name of the exported PDF, and the name the print dialog proposes. See the placeholder table below. |

### Filename placeholders

Anything in the field that is not a placeholder is kept literally, so `Letter {date} — {recipient}` works as written. Characters a filesystem rejects are replaced; an empty result falls back to the note name. Schemes written with the former German names (`{notiz}`, `{datum}`, `{datum_lang}`, `{empfaenger}`, `{betreff}`, `{unserzeichen}`) keep working.

| Placeholder | Yields |
|-------------|--------|
| `{note}` | Name of the note the letter was generated from. |
| `{date}` | Date as **YYYY-MM-DD**, so letters sort chronologically in a file manager. This normalises the raw frontmatter value; it does not reformat the date printed in the letter. |
| `{date_long}` | The date as it appears in the letter (per the **Date locale** setting). |
| `{recipient}` | First line of the recipient address. |
| `{subject}` | Subject line. |
| `{reference}` | The `unser zeichen` / `our ref.` field. |

### Defaults for new and existing installations

Fresh installations start with **Output destination: Beside the note** and the filename template **`{date} {recipient}`**. Existing installations keep the behaviour they had before these settings existed (output destination **Share / open in another app**, scheme **`{note}`**), so an update never silently changes where your letters land.

## Appearance

| Setting | Meaning |
|---------|---------|
| **Theme** | Text colors and text font from the letter style (default), an installed Obsidian theme, the active one, or a `.css` file in the themes folder. Overridable per letter via `letter-theme` (or `theme`). |
| **Themes folder** | Vault folder with your own theme files (`.css`). |
| **Print profile** | How colors are prepared for paper: *Like on screen* · *Print in color, saving ink* (default) · *Print in black and white*. |
| **Custom CSS** | Your own CSS for details beyond style + info line; loaded last and wins. The field is pre-filled with a **fully commented-out** (inactive) preset that documents all tokens — uncomment a line to activate it. The vector PDF reads only the plain `--bk-*` values (colours, sizes, gaps). See [theming](theming.md). |
| **Reset custom CSS** | Replaces the custom CSS with the commented-out preset after a confirmation; the current CSS is saved to `custom-css-backup.css` in the plugin folder first. |
| **Font (CSS font-family)** | Optional override. Empty = the default of the chosen style; the placeholder shows the effective value. Browser PDF, print dialog and preview only: the vector PDF uses the standard PDF font of the style. |
| **Print size** | Base font size, set with a slider. Without a value of your own the size of the style applies, shown as `10 pt (style)`; the button next to the slider (**Use the style's size**) returns to it. |
| **Settings layout** | How this settings page is arranged: **Jump menu** (default, the overview jumps to the sections on the same page) · **Subpages** (each section on a page of its own) · **Single page** (all sections one after the other, without the overview). |

## Advanced

| Setting | Meaning |
|---------|---------|
| **Date locale** | e.g. `de-DE`, `en-GB`, `en-US` — format of the date output. |

> **Gone in 1.4.0:** the **Mobile export** setting used to offer a choice between the vector PDF and an HTML/Quick Look route. The fallback was dropped in favour of the degradation model (mobile export always produces a PDF; anything the engine cannot represent is reported as a notice). The dropdown was removed in a later cleanup; the stored key is still accepted so old configurations load.
