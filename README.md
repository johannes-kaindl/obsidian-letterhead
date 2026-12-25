# Letterhead – DIN 5008 & modern letters

> 🇬🇧 English · [🇩🇪 Deutsch](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/README.de.md)

An Obsidian plugin that turns a note into a professionally formatted business letter — German **DIN 5008** or a clean **modern** layout — and exports it to PDF: on desktop as a PDF file straight from the rendered letter (the OS print dialog stays available for paper), on **iPhone/iPad** as a real, text-selectable PDF shared with one tap.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE-DOCS) ![Platform](https://img.shields.io/badge/platform-Obsidian%20(Desktop%20%7C%20iOS)-lightgrey)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/hero-clip.webp" width="800" alt="A note whose properties hold the recipient; the command palette opens the letter preview, and scrolling down shows the address in the letter's address field"></p>

<sub>The recipient is a note property. Open the letter preview and it sits in the address field.</sub>

<p>
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/hero-din-de.png" alt="DIN 5008 business letter (German)" width="340">
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/hero-modern-en.png" alt="Modern business letter (English)" width="340">
</p>

<sub><b>DIN 5008</b> (German) · <b>Modern</b> (English) — two layouts, two letter languages.</sub>

<p align="center">
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/settings.png" alt="Letterhead settings: help row, then one row each for the sections Letter, Sender profile, Elements, Frontmatter (per letter), Storage, Appearance and Advanced" width="290">
  <img src="https://raw.githubusercontent.com/johannes-kaindl/obsidian-letterhead/main/docs/images/note-and-frontmatter.png" alt="Obsidian note whose frontmatter properties hold the letter fields" width="300">
</p>

<sub>The settings with their overview, and a note whose properties hold the letter fields.</sub>


## Features

- **Letters from your notes:** a note's frontmatter holds the metadata, the note body (Markdown) becomes the letter text — one command turns it into a finished, formatted business letter.
- **PDF export & printing, everywhere:** one command, **Export letter as PDF**, picks the way itself. Desktop (macOS/Windows/Linux) → the letter is rendered as HTML/CSS and printed to a PDF file by the browser engine inside Obsidian — no print dialog, and your Custom CSS applies; **iPhone/iPad** → a real, text-selectable **vector PDF** generated inside the plugin and shared with **one tap** (system share sheet → “Save to Files” or send anywhere). The built-in PDF engine has no runtime dependencies and needs no network of its own — no Electron, no Node — and renders rich letter bodies (tables, embedded images, code blocks, multi-page pagination), not just plain text. Anything it cannot represent is reported as a notice rather than silently dropped. Two more commands: **Export letter as PDF (vector, fixed DIN layout)** builds that vector PDF on any platform (it reads only the plain `--bk-*` values from your Custom CSS), and **Print letter (print dialog)** opens the operating system's print dialog for paper (desktop only). If the browser PDF fails, the export falls back to the vector PDF and tells you. Page margins are set automatically (page 1: 10 mm top, continuation pages: 25 mm, bottom: 20 mm) — DIN positions stay paper-exact. The mobile PDF uses the standard PDF typefaces (Helvetica/Times/Courier), so files stay tiny and open identically in any viewer.
- **Two layouts:** `DIN 5008` (German standard, ready for a window envelope) and `Modern` (international) — choose in **Settings → Layout**.
- **Three styles via dropdown:** Neutral (sans-serif), Classic (serif), Technical (monospaced accents) — plus a full info block or a plain date line; both overridable per letter in frontmatter.
- **Bilingual:** the plugin UI follows the Obsidian app language (English/German); the letter language is a separate setting — German or English letter labels (Anlagen/Enclosures, Ihr Zeichen/Your ref., …), switchable per letter via the `sprache` frontmatter field.
- **Metadata from frontmatter:** recipient and sender as YAML lists, subject, salutation, closing, date, info block (incl. tax number + free-form rows), enclosures — German and English field aliases. The command **Insert letter frontmatter into note** scaffolds the fields; the settings tab shows a field reference.
- **Sender profile** in the settings, overridable per letter (list `absender`/`sender` or individual fields).
- **Paginated preview:** shows the final A4 sheets including page breaks.
- **DIN extras:** fold marks (105/210 mm or 87/192 mm), hole mark (148.5 mm), print-offset fine-tuning for the envelope window.
- **No CSS required** — style and info line are plain settings; for fine-tuning there are documented CSS design tokens + a one-click commented preset.
- **Local, no telemetry** — no tracking and no servers of the plugin; rendering happens locally (Obsidian's built-in browser engine on desktop, the plugin's own PDF engine on mobile). The only network traffic: web content that your letter's body itself contains, such as an `http` or `https` image or an embedded web page or video, is loaded when the letter is rendered, that is when you preview, print or export it (images on a desktop export with a 15 second limit each); a letter without web content makes no request.
- TypeScript, esbuild-bundled, no runtime dependencies, mobile-ready (`isDesktopOnly: false`), AGPL-3.0.

## Requirements

- **Obsidian 1.16.2 or newer** (desktop and mobile — the plugin is not desktop-only).
- **Desktop:** macOS, Windows or Linux. Export writes a PDF file with Obsidian's built-in browser engine; the operating system's print dialog is a separate command for paper.
- **iPhone/iPad:** iOS/iPadOS. Export produces a vector PDF inside the plugin and hands it to the system share sheet.
- **Nothing else.** No runtime dependencies, no Node APIs, no telemetry; without web content in the letter the plugin works fully offline. The desktop export uses the browser engine Obsidian ships with (Electron's `<webview>`), the vector PDF does not need it.
- For building from source: **Node.js** and npm (see [Development](#development)).

## Install

Repository: [github.com/johannes-kaindl/obsidian-letterhead](https://github.com/johannes-kaindl/obsidian-letterhead) (canonical: [git.jkaindl.de/jkaindl/obsidian-letterhead](https://git.jkaindl.de/jkaindl/obsidian-letterhead))

### From Obsidian's Community plugins browser (recommended)

Letterhead is listed in the Community plugins browser:

1. Open **Settings → Community plugins → Browse**.
2. Search for **"Letterhead"** and select **Install**.
3. **Enable** Letterhead, then fill in your sender profile in the settings.

### Alternative: AnySource Sideloader

[AnySource Sideloader](https://github.com/johannes-kaindl/anysource-sideloader) installs and updates plugins from any git forge, independent of the Community Store.

1. Install and enable AnySource Sideloader. (Its own first install is manual — being independent of the store is the point — but it only has to be done once, and it then keeps itself and everything else updated.)
2. Subscribe to the catalog, which lists Letterhead alongside the other plugins from the same author: `https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json` — or add just this one repository as a source: `https://git.jkaindl.de/jkaindl/obsidian-letterhead`
3. Install Letterhead, then fill in your sender profile in the settings.

Updates then arrive the same way any other plugin update does.

### Manual install

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/johannes-kaindl/obsidian-letterhead/releases/latest) and copy them into your vault.

Or download `letterhead.zip` from the release — it contains exactly these files — and unpack it into `.obsidian/plugins/`; `checksums.sha256` lets you verify the download: `shasum -a 256 -c checksums.sha256`.

```bash
# Copy the plugin into your vault
cp manifest.json main.js styles.css \
   "<your-vault>/.obsidian/plugins/letterhead/"

# …or, from a clone with OBSIDIAN_PLUGIN_DIR exported:
npm run deploy
```

Then: Obsidian → Settings → Community plugins → reload → enable **Letterhead** → fill in your sender profile.

## Usage

1. Open a note and scaffold the fields with **Insert letter frontmatter into note** (or see the [example](examples/example-letter.md)), then fill them in.
2. Run **Export letter as PDF** (command palette or the envelope ribbon icon). Use **Open letter preview** for a paginated preview first.
3. **Desktop:** the PDF is written to your **Output destination** (next to the note by default) — no dialog. For paper run **Print letter (print dialog)** instead and keep scaling at 100%. **iPhone/iPad:** the finished PDF is saved to your **Output destination** and then offered in the system share sheet: tap **Save to Files** or send it anywhere. With *Share / open in another app* it is only shared, not saved to a visible folder of your vault.

The note body below the frontmatter is the letter text and is rendered as Markdown.

## Command line

Letterhead adds commands to Obsidian's command line interface (switch it on in Obsidian's general settings; the interface exists since Obsidian 1.12.2, and this plugin needs 1.16.2 anyway). They run as `obsidian <command>` against the running desktop app and answer in English. In a vault that is not the default one, put `vault=<name>` **in front of** the command, otherwise the answer is `Error: Command … not found`. The same answer comes while Letterhead has not started because its settings file cannot be read ([Troubleshooting](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/troubleshooting.md#letterhead-has-not-started)). The exit code of the command line is 0 also when a call fails: an error is a line starting with `Error: ` on standard output, and with `format=json` an answer with `"ok": false`.

| Command | Parameters | What it does |
|---|---|---|
| `letterhead:status` | | Lists the commands and the settings that decide what an export does; of the sender profile only whether there is one |
| `letterhead:export` | exactly one of `path=`, `file=`; `dry-run` | Writes the letter of that note as a PDF, like **Export letter as PDF**: browser engine on the desktop, the vector engine if that fails; the answer names the engine |
| `letterhead:export-vector` | exactly one of `path=`, `file=`; `dry-run` | The same with the vector engine and its fixed DIN layout |
| `letterhead:insert-frontmatter` | exactly one of `path=`, `file=`; `dry-run` | Adds the letter fields the note does not have yet to its frontmatter |
| `letterhead:check` | exactly one of `path=`, `file=` | Says what the letter of that note is missing (recipient, subject, sender, a readable date, the logo file, fields not in the frontmatter); reads only and answers with none of the field values |
| `letterhead:reset-css` | `overwrite`; `dry-run` | Puts the custom CSS back to the commented preset; the current CSS is saved to `custom-css-backup.css` in the plugin folder first (replacing an older backup) |

`path=` is an exact path from the vault root, `file=` is resolved like a wikilink. The commands never act on the active note by themselves. `dry-run` writes nothing and names the file or the fields the real call would write. Add `format=json` for scripts.

```text
$ obsidian letterhead:export-vector path=letters/First.md dry-run
(dry run, nothing written) Would export letters/First.md to letters/2026-03-05 Sample Company.pdf with the vector engine.
```

With that PDF already there, an export takes the next number and replaces nothing (answers shortened to the fields that carry the result):

```text
$ obsidian letterhead:export path=letters/First.md dry-run format=json
{"ok":true,"effect":"none","dry_run":true,"planned":{"effect":"created","paths":["letters/2026-03-05 Sample Company 2.pdf"]},"data":{"engine":"browser","recipient_missing":false, …}, …}

$ obsidian letterhead:export path=letters/First.md format=json
{"ok":true,"effect":"created","paths":["letters/2026-03-05 Sample Company 2.pdf"],"data":{"engine":"browser","destination":"beside-note", …}, …}

$ obsidian letterhead:insert-frontmatter path=drafts/Draft.md format=json
{"ok":true,"effect":"changed","paths":["drafts/Draft.md"],"data":{"added":["empfaenger","betreff","anrede", …]}, …}
```

An export is refused, and nothing is written, while the output destination is **Share / open in another app**:

```text
$ obsidian letterhead:export path=letters/First.md dry-run format=json
{"ok":false,"error":{"code":"refused","message":"the output destination is \"Share / open in another app\", which opens a dialog of the system","hint":"Change \"Output destination\" in the settings of the plugin to a place in the vault."}, …}
```

- **Besides the files in `paths`**, an export creates the folders that are missing on the way to its target (custom folder, attachment folder), shows the same notices in the app as the command does, and loads web content the letter text contains, such as `http` and `https` images. A dry run creates nothing, not even the attachment folder; in the rare case that the path there cannot be told without creating it, the dry run is refused and says so.
- **`insert-frontmatter` writes the whole frontmatter block anew**, in the editor if the note is open there: the values stay, a YAML comment in the block is lost. A block that is not valid YAML and a note that is not stored as UTF-8 are refused and left as they are.
- **Duration:** the sample letters, also one with a local image, took about a second. Long letters and letters with remote images have not been measured from the command line.

## Configuration

Everything is configured in **Settings → Letterhead**; nothing requires CSS. The essentials:

| Area | What you set there |
|------|--------------------|
| **Letter** | `DIN 5008` or `Modern`; one of three styles (Neutral / Classic / Technical); full info block or plain date line; DIN form A (27 mm) or B (45 mm); **letter language** (German or English printed labels, separate from the plugin's UI language); default closing. |
| **Sender profile** | Name, addition, street, postcode/city, phone, email, web, and the return address line for the envelope window. Every field except the return address line is overridable per letter in the frontmatter; left empty, that line follows the sender of the letter. |
| **Elements** | Fold marks, hole mark, print offset (shifts the content down if the address sits too high in the window), logo instead of the sender name (optionally with the name next to it). |
| **Frontmatter (per letter)** | The fields a letter takes from its note, and a button that inserts them. |
| **Storage** | Output destination, custom folder, filename template. |
| **Appearance** | Theme, themes folder, print profile, custom CSS and its reset, font, print size and the layout of the settings page. |
| **Advanced** | Date locale. |

**Color themes.** Under *Appearance*, **Theme** can take the text colors and the text font from an installed Obsidian theme, the active one, or a `.css` file in your **Themes folder**; the default is the letter style itself. A note overrides it with the property `letter-theme` (or `theme`). The **Print profile** prepares the colors for paper (default: *Print in color, saving ink*; also *Print in black and white* or *Like on screen*). Only the active Obsidian theme is read completely, in its current light or dark mode; other themes and theme files give only the values written literally in them. The vector PDF takes the colors, not the font.

Two settings decide where your PDF ends up and what it is called:

- **Output destination** — where the exported PDF is written: **Beside the note**, **Attachment folder** (the one from Obsidian's settings), **Custom folder**, or **Share / open in another app**, which does not save it to a visible folder of your vault. An existing file is never overwritten; the next free number is appended instead (`Name 2.pdf`). Applies to both PDF exports, not to the print dialog.
- **Filename template** — the name of the exported PDF, and the one the print dialog proposes. Placeholders `{note}` `{date}` `{date_long}` `{recipient}` `{subject}` `{reference}` (the former German names such as `{datum}` still work); anything else in the field is kept literally. `{date}` yields **YYYY-MM-DD** so letters sort chronologically in a file manager, `{date_long}` prints the date as it appears in the letter.

Existing installations keep their previous behaviour (*Share / open in another app*, `{note}`); only fresh installations start with the new defaults. Full reference: [docs/reference/settings.md](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/settings.md).

## How it works

A letter is an ordinary note. Its **frontmatter carries the metadata** (recipient, subject, salutation, closing, enclosures, …) and the **note body is the letter text**, rendered as Markdown. Field names exist as German and English aliases, so `subject:` and `betreff:` are the same field.

Export then takes one of two deliberately different routes:

- **Desktop** renders the letter as HTML/CSS and prints it to a PDF file with the browser engine inside Obsidian (the same engine as the print dialog), without a dialog; the result matches what any other application on your machine would print. **Print letter (print dialog)** hands the same letter to the **operating system's print dialog** for paper. If printing to a file fails, the plugin builds the vector PDF instead and shows a notice.
- **iPhone/iPad** cannot print this way, so the plugin builds the PDF itself (on desktop the command **Export letter as PDF (vector, fixed DIN layout)** does the same): a real, text-selectable **vector PDF** (PDF 1.7, standard PDF typefaces), generated on device and passed to the share sheet with one tap. Tables, embedded images, code blocks and multi-page pagination are rendered directly into the PDF. Anything the engine cannot represent is reported as a notice rather than silently dropped.

Both routes share the same geometry. DIN 5008 positions — address field, fold marks at 105/210 mm (or 87/192 mm), hole mark at 148.5 mm — are placed as absolute paper coordinates so the recipient address lines up with a window envelope. Print margins are set automatically (page 1: 10 mm top, continuation pages: 25 mm, 20 mm bottom).

## Documentation

- [Documentation index](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/README.md) — all guides in one place.
- [Getting started](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/tutorial.md) — your first letter, from an empty note to a PDF.
- [Troubleshooting](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/troubleshooting.md) — the exact message, its cause and the fix.
- [Reference — frontmatter fields](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/frontmatter.md) · [settings](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/settings.md) · [theming / CSS tokens](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/theming.md)
- [Explanation — DIN 5008 measurements](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/explanation/din5008.md)

## Theming

Pick a style and info-line mode directly in the settings — no CSS required. For fine-tuning beyond that, the look is driven entirely by CSS custom properties (design tokens): the **Custom CSS** field (**Settings → Appearance**) comes pre-filled with a fully commented-out preset — uncomment a line and adjust it; the **Reset preset** button (row **Reset custom CSS**) restores that initial state after a confirmation (your previous CSS is saved to `custom-css-backup.css` in the plugin folder), or you can copy [`presets/letterhead-theme.css`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/presets/letterhead-theme.css). Geometry tokens marked *DIN-critical* keep the address block aligned with the envelope window — change them deliberately. Full token list: [docs/reference/theming.md](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/reference/theming.md).

## Development

TypeScript, bundled to `main.js` with `esbuild`. `main.js` is build output (gitignored, not committed) — install dependencies once, then build and deploy into your vault.

```bash
npm install
npm run build     # typecheck + esbuild → main.js
npm test          # vitest
npm run gate      # typecheck (src, tests, scripts) + test + check:pure + lint + build
npm run deploy    # build, then copy main.js manifest.json styles.css → $OBSIDIAN_PLUGIN_DIR
```

See [`docs/internal/architecture.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/internal/architecture.md) for the full architecture notes and [`docs/internal/decisions.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/docs/internal/decisions.md) for the reasons behind them; the remaining deliberate deviations from the workspace `ts-node · obsidian-plugin` profile are listed in `AGENTS.md`.

## Privacy & security

Letterhead runs on your device: no telemetry, no tracking, no servers of its own. It makes a network request only for web content that your letter's body itself contains, such as an `http` or `https` image or an embedded web page or video (loaded when you preview, print or export the letter; a logo is read from your vault and never fetched). The source is TypeScript in `src/`, readable and auditable; `main.js` itself is build output, not a committed file. Base64 encoding (`bytesToBase64`) embeds your logo and, in the desktop export, the letter's images as inline `data:` URLs. GitHub releases built by the release workflow carry a Sigstore/SLSA build-provenance attestation, made fresh from the tagged source by GitHub Actions — confirm the `main.js` you run came from this source with `gh attestation verify main.js --repo johannes-kaindl/obsidian-letterhead`. 1.6.5 and 1.6.6 were not built that way and have no attestation; they ship `checksums.sha256` instead; [`SECURITY.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/SECURITY.md) explains what each channel proves, how to verify a build yourself in the meantime, and how to report a vulnerability.

## License

Code: **AGPL-3.0-or-later** — see [`LICENSE`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE); commercial dual-license option in [`LICENSING.md`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSING.md).

Documentation/text: **CC BY-SA 4.0** — see [`LICENSE-DOCS`](https://github.com/johannes-kaindl/obsidian-letterhead/blob/main/LICENSE-DOCS).
