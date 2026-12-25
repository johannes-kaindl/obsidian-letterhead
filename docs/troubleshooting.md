---
plugin: letterhead
bereich: how-to
summary: "Each entry starts with what you see — the wording is the plugin's own English text — then the cause and what to do."
---

# Troubleshooting

Each entry starts with what you see — the wording is the plugin's own English text — then the cause and what to do. If yours is not here, see [Getting help](#getting-help).

## Letterhead has not started

> Letterhead has not started, because its settings file cannot be read (.obsidian/plugins/letterhead/data.json). This way the file stays as it is. Restore it from a backup or from the version history of Obsidian Sync, and Letterhead starts by itself. Or start over: the damaged file is kept under another name, and your synced devices get the new settings too. The command “Letterhead: Check settings file” shows this notice again.

**Cause:** the file with your settings is damaged, only partly synced, or locked by another program. Until it can be read, the envelope icon, the settings tab and all letter commands are missing, also on the command line, which answers `Error: Command … not found`.

**Fix:** put a readable `data.json` back, from a backup or from the version history of Obsidian Sync. Letterhead then starts by itself with your settings, also when another program had only locked the file and releases it. Or click **Start over with default settings** in the notice: Letterhead starts with the defaults, you fill in the sender profile again, and the damaged file stays in the plugin folder as `data-unreadable-….json`. That file can contain your sender profile, so delete it when you no longer need it. If you closed the notice, run the command **Check settings file**.

## Open a Markdown note first

> Letterhead: Open a Markdown note first.

**Cause:** a command ran while no Markdown note had focus — a PDF, an image, a canvas or an empty pane is in front.

**Fix:** click into the letter note and run the command again.

## No recipient in the frontmatter

> Letterhead: No recipient in the frontmatter (field "empfaenger").

**Cause:** the note has no recipient. The message names the German field; `recipient` (and `an`, `to`, `adresse`, `anschrift`) are the same field. The letter is still produced, just without an address in the window.

**Fix:** add the recipient as a list, one bullet per envelope line:

```yaml
recipient:
  - Muster GmbH
  - Frau Erika Beispiel
  - Musterstraße 12
  - 12345 Musterstadt
```

The command **Insert letter frontmatter into note** scaffolds the main fields. All fields: [frontmatter reference](reference/frontmatter.md).

## Could not update the frontmatter

> Letterhead: Could not update the frontmatter. “Offer” is not saved as UTF-8; nothing was written, because its special characters would be lost. Save the file as UTF-8 in another editor.

**Cause:** **Insert letter frontmatter into note** could not write the letter fields into the note. The second part of the message gives the reason, here a file that is stored in another encoding, for example Latin-1.

**Fix:** follow the reason in the message, then run the command again:

- *is not saved as UTF-8*: open the file in a text editor and save it as UTF-8.
- *The properties of “…” cannot be read*: repair the block between the first two `---` lines, it has to be valid YAML with one `name: value` per property.
- *The change to “…” was not saved*: check the note, the free disk space and whether the file is write-protected.

## Something in the letter is wider than the page

> Letterhead: Something in the letter is wider than the page. The letter prints smaller, and text at the right edge may be missing. Split a wide table or leave out columns.

**Cause:** long lines of code and long web addresses wrap to the width of the text. In a table that runs off the page, only the cells that are too wide break inside words, and the table may reach into the right margin, up to 5 mm from the edge of the paper. A table with very many columns, about 25 or more, can still be too wide, and so can a page width you set yourself in **Custom CSS**. The browser engine behind the desktop PDF and the print dialog then scales the whole page down, to two thirds at most, so margins, fold marks and text all shrink together. What is still too wide after that is cut off at the edge.

**Fix:** split the table or leave out columns, then export again. A table that only reaches into the page margin prints in full size and stays as it is. If you still use the older **Custom CSS** rule for `.bk-body img`, you can remove it: images are limited to the text width.

## Printing is not possible

> Letterhead: Printing is not possible.

**Cause:** on the desktop the letter is handed to the operating system's print dialog through a hidden frame, and opening that dialog failed.

**Fix:** run **Print letter (print dialog)** again. If it keeps failing, use **Export letter as PDF**, which writes the PDF file without the dialog (and falls back to the vector PDF if the browser engine fails).

## The browser PDF failed, using the vector PDF instead

> Letterhead: The browser PDF failed, using the vector PDF instead.

**Cause:** on the desktop, **Export letter as PDF** prints the letter to a file with Obsidian's built-in browser engine. That step timed out, found nothing to print or is not available, so the plugin built the vector PDF instead. The file is still written to your **Output destination**. Details are in the developer console (Ctrl+Shift+I, or Cmd+Option+I on macOS).

**Fix:** nothing is lost, but the vector PDF ignores class and font rules from your Custom CSS (see [theming](reference/theming.md)). Run the command again; if it keeps falling back, tell us the console message.

## The file could not be handed to the system

> Letterhead: Could not hand the file to the system.

**Cause:** the PDF was built, but writing it or opening the share sheet failed. Details are in the developer console (Ctrl+Shift+I, or Cmd+Option+I on macOS).

**Fix:** under **Settings → Letterhead → Storage** try a different **Output destination** — a folder instead of *Share / open in another app*, or the other way round — and export again. If the console shows an error, [open an issue](#getting-help) with it.

## The settings could not be saved

> Letterhead: The settings could not be saved (.obsidian/plugins/letterhead/data.json). Your latest change is lost when Obsidian closes. Check the free disk space and whether the file is write-protected.

**Cause:** Obsidian could not write the settings file, for example because the disk is full or the file is write-protected. The change applies until you close Obsidian.

**Fix:** free some disk space or remove the write protection, then change any setting of Letterhead. Every change saves all settings, the lost one included.

## The logo does not show

> Letterhead: Could not load the logo – assets/logo.png

**Cause:** **Logo path** is not a vault-relative path to an existing image. Supported are PNG, SVG, GIF, WebP and JPEG.

**Fix:** check the path under **Settings → Letterhead**, spelled exactly as in the file explorer, for example `assets/logo.png`.

## The address does not line up with the envelope window

**Cause:** printers and envelopes differ by a few millimetres.

**Fix:** raise **Print offset top (mm)** in the settings, try 2–4 mm, and print a test page against a real envelope. Leave scaling at 100 % in the print dialog; any other scaling moves the DIN positions.

## Some elements look simplified in the PDF

> Letterhead: 2 element(s) were simplified for the PDF.

**Cause:** when the plugin builds the PDF itself — always on iPhone and iPad, on the desktop through **Export letter as PDF (vector, fixed DIN layout)** or as the fallback of **Export letter as PDF** — what its engine cannot represent is reduced to plain text. The notice counts them.

**Fix:** check the letter against the PDF. On the desktop, **Export letter as PDF** renders with Obsidian's browser engine and does not have this limit (unless the notice named the fallback).

## Getting help

Still stuck? [Open an issue](https://github.com/johannes-kaindl/obsidian-letterhead/issues) with your Obsidian version, the plugin version (Settings → Community plugins) and what you expected to happen.
