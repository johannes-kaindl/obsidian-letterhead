---
plugin: letterhead
bereich: how-to
summary: "Each entry starts with what you see — the wording is the plugin's own English text — then the cause and what to do."
---

# Troubleshooting

Each entry starts with what you see — the wording is the plugin's own English text — then the cause and what to do. If yours is not here, see [Getting help](#getting-help).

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

**Cause:** the vector PDF was built, but writing it or opening the share sheet failed. Details are in the developer console (Ctrl+Shift+I, or Cmd+Option+I on macOS).

**Fix:** under **Settings → Letterhead → Storage** try a different **Output destination** — a folder instead of *Share / open in another app*, or the other way round — and export again. If the console shows an error, [open an issue](#getting-help) with it.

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
