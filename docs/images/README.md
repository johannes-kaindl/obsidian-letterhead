# Recording contract — README images

The images in this folder are recorded by `scripts/shots.ts` (`npm run shots`) against a second Obsidian instance, using the fixture in `docs/images/fixture/` (generic English example data, only Letterhead enabled).

| File | Class | Referenced by | Must show |
|---|---|---|---|
| `hero-clip.webp` | hero-video | `README.md`, `README.de.md` | The README clip from clipwerk (`plugins/letterhead`, built with `bin/plugin-stueck letterhead`) from the recording `brief/` (§ Store listing): the recipient property, the command palette, the letter preview, the scroll to the address field. Every action is announced before it happens. 11.5 s, 1280 px wide, animated WebP. Not recorded by `npm run shots`. |
| `settings.png` | feature | `README.md`, `README.de.md` | The Letterhead settings in the default layout **Jump menu**: help row, then the menu **Overview** with one row per section (Letter, Sender profile, Elements, Frontmatter (per letter), Storage, Appearance, Advanced), a down arrow at each row; the sections follow further down on the same page |
| `note-and-frontmatter.png` | feature | `README.md`, `README.de.md` | The `Quotation` note with its letter frontmatter properties |
| `hero-din-de.png` | feature | `README.md`, `README.de.md` | The printed result: a DIN 5008 letter in German (rendered by `tools/render-hero.sh`) |
| `hero-modern-en.png` | feature | `README.md`, `README.de.md` | The printed result: a Modern letter in English (rendered by `tools/render-hero.sh`) |

`hero-din-de.png` and `hero-modern-en.png` are not recorded by `shots.ts`; `tools/render-hero.sh` renders them from the sample letters.

Reproduce: `npm run build && STAGING_VAULTS_DIR=… npm run shots -- --setup`, start a second Obsidian instance on its own profile and debug port, then `npm run shots -- --port <port>`. Recipe and pitfalls: skill `readme-shots`.

## Store listing

The pictures for the Obsidian store and the README clip are composed in clipwerk (`plugins/letterhead/`) from recordings of this repo, made by `scripts/listing.ts` (`npm run listing`). It does not touch the images above. The output (`out/listing/`) is not tracked. Next to each picture lies a JSON file with its size, the font size of the main spot, commit, versions and date; `stellen.json` holds the rectangles of the main spots in image pixels.

State: default theme in dark, no status bar and no ribbon. The letter is a white sheet. The sample note is `fixture/listing/Offer.md`; sender and recipient are invented (`Example Co`, `00000 Sampletown`, `example.org`, a phone number from the range reserved for fiction). Settings: DIN 5008, style A, form B, letter language English, date locale `en-GB`, output beside the note, file name `{date} {recipient}`. The driver moves the other files of the staging vault aside, writes this note, and puts everything back at the end.

**Every PDF is checked before a picture of it is taken** (`pdftotext`, `pdffonts`, Poppler): recipient, subject and sender name are in the text. A desktop PDF embeds all its fonts; a phone PDF uses the unembedded standard fonts of the vector engine, with Helvetica, Times or Courier for the name according to the style. A recording whose state does not come about writes nothing, and the run ends red.

**The phone pictures are not taken on a phone.** They come from Obsidian's mobile emulation (440 × 956, iPhone Pro Max), and the PDF is made with **Export letter as PDF (vector, fixed DIN layout)**, the engine an iPhone uses. After saving, the plugin hands the file to the system; the driver switches that off for the run, so no share sheet and no other program opens. The comparison with a real iPhone is made by hand before these pictures are used.

| Recording | Must show |
|---|---|
| `brief/` | Sequence: the note with its properties, the command palette (opened with Mod+P), the search for the preview command, the preview, the preview scrolled with the mouse wheel to the address field. |
| `ergebnis` | The exported PDF in Obsidian's viewer at 100 %: sender, address field and subject, all visible at once. On failure the driver writes the text layer and the measured rectangles next to the diagnostic picture. |
| `vorher` | The note in source mode: the `recipient` lines of the frontmatter. |
| `vorschau` | The letter preview with the **Export PDF** button. |
| `stil-a`, `stil-b`, `stil-c` | The preview in the styles neutral, classic and technical. The driver checks the font of the sender name. |
| `ergebnis-mobil`, `vorher-mobil`, `vorschau-mobil` | The same three states on the phone. |
| `stil-a-mobil`, `stil-b-mobil`, `stil-c-mobil` | The vector PDF of the phone in the three styles. |

The clip needs the recipient property and the address in the preview at 26 px or more. The driver measures both and takes the first step that reaches it: first the font size of the style, then **Print size** 11 pt, a normal setting of the plugin. `brief/sequenz.json` records the size (`print_size_pt`), the measured waiting time (`wartezeit_ms`), the clicks and the rectangles (`stellen`).

```bash
npm run build && npm run shots -- --setup
npm run listing -- --port <port>                  # everything; --only brief,ergebnis for a selection
```
