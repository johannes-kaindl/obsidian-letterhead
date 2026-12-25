// vendored from obsidian-kit@0.171.0, src/apps/letterhead/obsidian/html-engine.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  HTML rendering engine — Desktop `window.print()` + on-screen
 *  preview. Kept deliberately (the two-engines model: HTML/CSS for
 *  desktop print + preview, vector-PDF for mobile).
 *
 *  Ported VERBATIM from main.js.reference:
 *    buildCss              — 505-628  (DIN-critical: --bk-din-* tokens,
 *                             envelope-window-critical — every value kept
 *                             exactly as in the reference)
 *    PRINT_WRAPPER_CSS      — 629-644
 *    STANDALONE_WRAPPER_STYLESHEET — 645-655
 *    buildStandaloneDoc     — 656-664
 *    SCREEN_PREVIEW_STYLESHEET     — 665-679
 *    PRESET_STYLESHEET             — 680-721
 *    buildLetterHtml        — 1010-1094 (was `buildLetterHtml(m)`, a method
 *                             on the plugin class; ported as a standalone
 *                             function. The rendered Markdown body reached
 *                             it via `m.bodyHtml` in the reference — here it
 *                             is an explicit third parameter `bodyHtml`
 *                             instead, so this module never needs `app`/
 *                             MarkdownRenderer, which stay in main.ts
 *                             (Task D4).)
 *    doPrint                — 1226-1258 (was a plugin method; ported as a
 *                             standalone function `doPrint(letterHtml, css)`)
 *    BriefkopfPreviewModal  — 1275-1368 (renamed to LetterheadPreviewModal
 *                             as a TS symbol only; internal DOM ids/classes
 *                             `briefkopf-*` / `bk-*` are load-bearing and
 *                             kept unchanged)
 *
 *  This file lives in src/obsidian (not src/core/src/vendor), so it MAY
 *  import `obsidian` — not restricted by `check:pure`.
 * ------------------------------------------------------------------ */

import { Modal, Notice, type App } from 'obsidian';
import { esc, escLines, normStil, toLines } from '../core/frontmatter';
import { printViaFrame } from '../../../kit-obsidian/print-frame';
import { applyPrintMedia, BREAK_ANYWHERE_CLASS, breakWideTables, MEASURE_FRAME_CLASS, MEASURE_FRAME_SIZE, sticksOut, WIDE_TABLE_RULES } from '../../../kit-obsidian/wide-tables';
import { CSP_PRINT_WEBVIEW } from '../../../kit/csp';
import { realClock } from '../../../kit-obsidian/clock';
import { withTimeout } from '../../../kit/timeout';
import { CALLOUT_ALIASES, CALLOUT_COLORS, calloutColor } from '../../../kit/pdf/callout-kinds';
import {
  STILE,
  resolveTokens,
  LETTER_LABELS,
  type LetterheadSettings,
  type LetterLabelSet,
  PRINT_MARGIN_TOP_MM,
  PRINT_MARGIN_TOP_FOLLOW_MM,
  PRINT_MARGIN_BOTTOM_MM
} from '../core/model';
import type { LetterThemeTokens } from '../core/letter-theme';
import { t } from '../strings';

/* ------------------------------------------------------------------ *
 *  buildCss — main.js.reference:505-628
 * ------------------------------------------------------------------ */

/* Callouts as Obsidian renders them (`.callout > .callout-title > .callout-icon + .callout-title-inner`, `.callout-content`) carry no styles here: Obsidian's own
   stylesheet does not travel with the document, so the icon drew at the size of its viewBox on a line of its own. A box with a coloured edge, the same colours as the
   vector PDF (kit `callout-kinds`, also for the aliases). Custom CSS comes later in buildCss and wins. */
const CALLOUT_CSS = [
  `.bk-body .callout{ --bk-callout:${calloutColor('note')}; margin:0 0 var(--bk-space); padding:2mm 3mm; border-left:1mm solid var(--bk-callout);`,
  `    background:color-mix(in srgb, var(--bk-callout) 8%, transparent); break-inside:avoid; -webkit-print-color-adjust:exact; print-color-adjust:exact; }`,
  ...[...Object.keys(CALLOUT_COLORS), ...Object.keys(CALLOUT_ALIASES)].map((k) => `.bk-body .callout[data-callout="${k}"]{ --bk-callout:${calloutColor(k)}; }`),
  `.bk-body .callout-title{ display:flex; align-items:center; gap:1.5mm; font-weight:bold; }`,
  `.bk-body .callout-icon{ display:flex; flex:none; color:var(--bk-callout); }`,
  `.bk-body .callout-icon svg{ width:1.1em; height:1.1em; }`,
  `.bk-body .callout-fold{ display:none; }`,
  `.bk-body .callout-content{ margin-top:1.5mm; }`,
  `.bk-body .callout-content > :last-child{ margin-bottom:0; }`,
  // Obsidian 1.16.2 legt Zoom-Knöpfe auf jedes Diagramm; auf Papier sind sie nur ein Kasten neben der Zeichnung.
  `.bk-body .pele-zoom{ display:none; }`,
].join('\n  ');

export function buildCss(s: LetterheadSettings, stilKey: string | null | undefined, theme: LetterThemeTokens = {}): string {
  const stil = STILE[(normStil(stilKey) || 'sachlich') as keyof typeof STILE] || STILE.sachlich;
  const t2 = resolveTokens(stilKey, s, theme);
  const form = s.dinForm === 'A'
    ? { headTop: '12mm', f1: '87mm', f2: '192mm', addrTop: '27mm', infoTop: '32mm' }
    : { headTop: '14mm', f1: '105mm', f2: '210mm', addrTop: '45mm', infoTop: '50mm' };
  const font = String(s.fontFamily || '').trim() || t2.fontFamily;
  const fs = t2.fontSizePt;
  const offset = Number(s.printOffsetTopMm) || 0;

  return `
  :root{
    /* --- Page geometry (DIN-critical: envelope-window alignment) ---
       All positions are measured from the PAPER edge; the components
       subtract --bk-print-margin-top (the @page margin) internally. */
    --bk-page-width:210mm; --bk-page-height:297mm;
    --bk-margin-left:25mm; --bk-margin-right:20mm;
    --bk-print-margin-top:${PRINT_MARGIN_TOP_MM}mm;
    --bk-print-margin-top-follow:${PRINT_MARGIN_TOP_FOLLOW_MM}mm;
    --bk-print-margin-bottom:${PRINT_MARGIN_BOTTOM_MM}mm;
    --bk-print-offset:${offset}mm;
    --bk-din-head-top:calc(${form.headTop} + var(--bk-print-offset));
    --bk-din-address-top:calc(${form.addrTop} + var(--bk-print-offset)); --bk-din-address-left:25mm;
    --bk-din-address-width:85mm; --bk-din-address-height:40mm;
    --bk-din-info-top:calc(${form.infoTop} + var(--bk-print-offset)); --bk-din-info-width:64mm;
    --bk-din-dateline-top:calc(84mm + var(--bk-print-offset));
    --bk-din-fold-1:${form.f1}; --bk-din-fold-2:${form.f2}; --bk-din-hole:148.5mm;
    --bk-din-content-top:calc(98.46mm + var(--bk-print-offset));
    /* --- Typography (safe to customize) --- */
    --bk-font-family:${font};
    --bk-font-size:${fs}pt;
    --bk-line-height:${t2.lineHeight};
    /* --- Letterhead name (safe to customize) --- */
    --bk-name-font:${t2.nameFont};
    --bk-name-size:${t2.nameSize};
    --bk-name-weight:${t2.nameWeight};
    --bk-name-spacing:${t2.nameSpacing};
    --bk-name-transform:${t2.nameTransform};
    /* --- Colors (safe to customize) --- */
    --bk-color-text:${t2.colorText};
    --bk-color-muted:${t2.colorMuted};      /* info-block labels, head contact */
    --bk-color-rule:${t2.colorRule};        /* fold/hole marks + return-address underline */
    --bk-color-hairline:${t2.colorHairline};/* letterhead separator */
    /* --- Spacing (safe to customize) --- */
    --bk-space:${t2.space};                 /* base paragraph rhythm */
    --bk-block-gap:${t2.blockGap};          /* gap between letter blocks */
    --bk-signature-gap:${t2.signatureGap};  /* room for a handwritten signature */
  }
  .bk-letter{ position:relative; box-sizing:border-box; width:var(--bk-page-width);
    min-height:calc(var(--bk-page-height) - var(--bk-print-margin-top) - var(--bk-print-margin-bottom));
    margin:0 auto; background:#fff; color:var(--bk-color-text);
    font-family:var(--bk-font-family); font-size:var(--bk-font-size); line-height:var(--bk-line-height); }
  .bk-letter *{ box-sizing:border-box; }

  /* fold + hole marks (left margin / Heftrand) — paper-true positions */
  .bk-mark{ position:absolute; left:0; width:5mm; height:0; border-top:0.3mm solid var(--bk-color-rule); }
  .bk-mark.bk-lo{ width:8mm; }
  .bk-f1{ top:calc(var(--bk-din-fold-1) - var(--bk-print-margin-top)); }
  .bk-f2{ top:calc(var(--bk-din-fold-2) - var(--bk-print-margin-top)); }
  .bk-lo{ top:calc(var(--bk-din-hole) - var(--bk-print-margin-top)); }

  /* ---- DIN 5008 layout ---- */
  .bk-din .bk-head{ position:absolute; top:calc(var(--bk-din-head-top) - var(--bk-print-margin-top));
    left:var(--bk-margin-left); right:var(--bk-margin-right);
    display:flex; justify-content:space-between; align-items:flex-end; gap:12mm;
    padding-bottom:3mm; border-bottom:0.3mm solid var(--bk-color-hairline); }
  .bk-din .bk-head img{ max-height:calc(var(--bk-din-address-top) - var(--bk-din-head-top) - 8mm); max-width:90mm; }
  .bk-din .bk-head-name{ font-family:var(--bk-name-font); font-size:var(--bk-name-size);
    font-weight:var(--bk-name-weight); letter-spacing:var(--bk-name-spacing);
    text-transform:var(--bk-name-transform); line-height:1.1; white-space:nowrap; }
  .bk-din .bk-head-brand{ display:flex; align-items:center; gap:4mm; min-width:0; }
  .bk-din .bk-head-brand img{ flex-shrink:0; max-height:14mm; }
  .bk-din .bk-head-brand > div{ min-width:0; }
  .bk-din .bk-head-brand .bk-head-name{ white-space:normal; font-size:min(var(--bk-name-size), 12pt); }
  .bk-din .bk-head-brand + .bk-head-contact{ flex-shrink:0; white-space:nowrap; }
  .bk-din .bk-head-zusatz{ font-size:9pt; color:var(--bk-color-muted); margin-top:1mm; }
  .bk-din .bk-head-contact{ text-align:right; font-size:8.5pt; line-height:1.5; color:var(--bk-color-muted); }

  .bk-din .bk-address{ position:absolute; top:calc(var(--bk-din-address-top) - var(--bk-print-margin-top));
    left:var(--bk-din-address-left);
    width:var(--bk-din-address-width); height:var(--bk-din-address-height); overflow:hidden; }
  .bk-din .bk-return{ font-size:7pt; line-height:1.3; color:var(--bk-color-muted);
    padding-bottom:1.2mm; border-bottom:0.25mm solid var(--bk-color-rule);
    margin-bottom:4.5mm; white-space:nowrap; overflow:hidden; }
  .bk-din .bk-recipient{ white-space:pre-line; line-height:1.45; }

  .bk-din .bk-infoblock{ position:absolute; top:calc(var(--bk-din-info-top) - var(--bk-print-margin-top));
    right:var(--bk-margin-right);
    width:var(--bk-din-info-width); font-size:9pt; line-height:1.35; }
  .bk-din .bk-info-item{ display:flex; justify-content:space-between; align-items:baseline; gap:10px; padding:0.7mm 0; }
  .bk-din .bk-info-label{ color:var(--bk-color-muted); white-space:nowrap; }
  .bk-din .bk-info-value{ text-align:right; }

  .bk-din .bk-dateline{ position:absolute; top:calc(var(--bk-din-dateline-top) - var(--bk-print-margin-top));
    right:var(--bk-margin-right);
    text-align:right; font-size:var(--bk-font-size); line-height:1.4; white-space:nowrap; }

  .bk-din .bk-content{ margin-left:var(--bk-margin-left); margin-right:var(--bk-margin-right);
    padding-top:calc(var(--bk-din-content-top) - var(--bk-print-margin-top)); }

  /* ---- Modern layout ---- */
  .bk-modern{ padding:calc(var(--bk-margin-left) - var(--bk-print-margin-top)) var(--bk-margin-right)
    calc(var(--bk-margin-left) - var(--bk-print-margin-bottom)); }
  .bk-modern .bk-m-head{ display:flex; justify-content:space-between; align-items:flex-start;
    gap:10mm; margin-bottom:16mm; }
  .bk-modern .bk-m-logo{ max-height:22mm; max-width:80mm; }
  .bk-modern .bk-m-sender{ text-align:right; font-size:9pt; line-height:1.35; margin-left:auto; }
  .bk-modern .bk-m-name{ font-family:var(--bk-name-font); font-weight:var(--bk-name-weight);
    letter-spacing:var(--bk-name-spacing); text-transform:var(--bk-name-transform); font-size:12pt; }
  .bk-modern .bk-m-recipient{ white-space:pre-line; line-height:1.35; margin-bottom:12mm; }
  .bk-modern .bk-m-date{ text-align:right; margin-bottom:10mm; }

  /* ---- shared body blocks ---- */
  .bk-betreff{ font-weight:bold; margin:0 0 var(--bk-block-gap); }
  .bk-greeting{ margin:0 0 3mm; }
  .bk-body p{ margin:0 0 var(--bk-space); }
  .bk-body ul, .bk-body ol{ margin:0 0 var(--bk-space); padding-left:6mm; }
  .bk-body h1, .bk-body h2, .bk-body h3{ font-size:1em; font-weight:bold; margin:4mm 0 2mm; }
  .bk-body{ text-align:left; }
  /* Tables: a plain hairline grid like the vector PDF (its table border is the same --bk-color-hairline); Custom CSS comes later and wins. */
  .bk-body table{ border-collapse:collapse; margin:0 0 var(--bk-space); max-width:100%; }
  .bk-body th, .bk-body td{ border:0.25mm solid var(--bk-color-hairline); padding:1mm 2mm; text-align:left; vertical-align:top; }
  .bk-body th{ font-weight:bold; }
  /* Nothing may be wider than the text block: Chromium then prints the whole letter smaller and cuts off the rest. A web address breaks only where it would run out
     (break-word leaves the widths of table columns alone), a code line wraps like text. Which table cells break inside a word is measured: see fitLetter. */
  .bk-betreff, .bk-body, .bk-enclosures{ overflow-wrap:break-word; }
  .bk-body pre{ white-space:pre-wrap; overflow-wrap:anywhere; }
  /* In a table cell code keeps its lines, or the cell shrinks to one character; only a cell that has to give way wraps it. */
  .bk-body :is(td,th) pre{ white-space:pre; overflow-wrap:inherit; }
  .bk-body .${BREAK_ANYWHERE_CLASS} pre{ white-space:pre-wrap; }
  .bk-body .callout-title-inner{ min-width:0; }
  ${WIDE_TABLE_RULES.trim()}
  /* A letter is never wider than its text block; without this a large image runs over the right margin and off the sheet. */
  .bk-body img{ max-width:100%; height:auto; }
  /* A size given in the note (|200x50) keeps its ratio when it shrinks; where attr() takes no type yet, the ratio of the image itself applies. */
  .bk-body img[width][height]{ aspect-ratio:attr(width type(<number>)) / attr(height type(<number>)); }
  /* Obsidian puts a copy button into every code block; on paper (browser PDF, print dialog, preview) it is a grey box with an icon. */
  .bk-body .copy-code-button{ display:none; }
  ${CALLOUT_CSS}
  .bk-closing{ margin-top:var(--bk-block-gap); }
  .bk-signature{ margin-top:var(--bk-signature-gap); white-space:pre-line; }
  .bk-enclosures{ margin-top:14mm; font-size:9.5pt; line-height:1.45; color:var(--bk-color-muted); }
  .bk-encl-label{ color:var(--bk-color-text); margin-bottom:1.6mm; }
  .bk-encl-list{ list-style:none; margin:0; padding:0; }
  .bk-encl-list li{ padding:0.3mm 0; }
  ${stil.extraCss || ''}
  ${s.customCss || ''}
  `;
}

/* Wrapper for the self-contained letter document. Used by BOTH export paths
   since 1.4.1: the iOS share file and the desktop print frame. The letter must
   stay visible on screen (iOS opens the file in Safari before printing), which
   is why there is no @media print gate — inside a frame that holds nothing but
   the letter, the print rules apply either way.

   It replaces the former PRINT_WRAPPER_CSS, whose `body > *:not(...)` hiding
   trick only existed because the letter used to share Obsidian's document.
   The @page margins come from the --bk-print-margin-* tokens (var() works in
   @page margins), so Custom CSS can set them by overriding the tokens — a plain
   @page rule in Custom CSS loses: this block comes after it, and
   `@page:first` is more specific than `@page` anyway. The fallbacks keep the
   margins valid if the tokens are missing (buildStandaloneDoc with bare css).
   main.js.reference:645-655 */
/* Die Laufzeit-Stylesheets dieses Moduls heißen „…_STYLESHEET“: die Endung „_CSS“ steht im Kit für Texte, die ein Plugin in seine styles.css kopiert. */
export const STANDALONE_WRAPPER_STYLESHEET = `
  @page{ size:A4; margin:var(--bk-print-margin-top-follow, ${PRINT_MARGIN_TOP_FOLLOW_MM}mm) 0 var(--bk-print-margin-bottom, ${PRINT_MARGIN_BOTTOM_MM}mm) 0; }
  @page:first{ margin-top:var(--bk-print-margin-top, ${PRINT_MARGIN_TOP_MM}mm); }
  html, body{ margin:0; padding:0; background:#fff; }
  .bk-body p{ orphans:2; widows:2; }
  .bk-signature, .bk-enclosures, .bk-closing{ break-inside:avoid; }
`;

/* Build a self-contained HTML document for the iOS share/print path. Pure:
   no Obsidian imports. letterHtml comes from buildLetterHtml (esc()-escaped),
   css from buildCss (includes the --bk-* tokens and the data:-URL logo).
   main.js.reference:656-664 */
export function buildStandaloneDoc(letterHtml: string, css: string): string {
  return `<!doctype html><html lang="de"><head>` +
    `<meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>Brief</title>` +
    `<style>${css}${STANDALONE_WRAPPER_STYLESHEET}</style>` +
    `</head><body>${letterHtml}</body></html>`;
}

/* The standalone document for the Kit print module (`printHtmlToPdf`): the same letter as the print dialog, plus the
   code-kit policy for a print <webview> (no scripts, no frames, no network except https images: the letter body comes from
   Obsidian's renderer, other plugins' post-processors included, and the <webview> is not the app's iframe).
   Images must already be data: URLs (see renderMarkdownToHtml in main.ts: kit inlineImages). */
export function buildChromiumDoc(letterHtml: string, css: string): string {
  return buildStandaloneDoc(letterHtml, css)
    .replace('<meta charset="utf-8">', () => `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP_PRINT_WEBVIEW}">`);
}

/** Longer than any layout takes; a letter whose remote image never answers is measured without it. */
const FIT_TIMEOUT_MS = 3000;

/** Measures the letter as the print engine lays it out, in a hidden frame, and lets the cells that burst a table running off the sheet break inside words.
 *  A letter where everything fits comes back as the very same text. `tooWide`: something still runs past the page (a table with dozens of columns, a wide formula);
 *  Chromium then prints the letter smaller and cuts off the right edge, so the caller has to say it. A failed measurement must not stop the print. */
export async function fitLetter(letterHtml: string, css: string, buildDoc: (html: string, css: string) => string): Promise<{ html: string; tooWide: boolean }> {
  let frame: HTMLIFrameElement | null = null;
  try {
    const built = createEl('iframe', { cls: MEASURE_FRAME_CLASS, attr: { ...MEASURE_FRAME_SIZE, sandbox: 'allow-same-origin', 'aria-hidden': 'true', tabindex: '-1' } });
    frame = built;
    const loaded = new Promise<void>((resolve) => { built.addEventListener('load', () => resolve(), { once: true }); });
    built.srcdoc = buildDoc(letterHtml, css);
    activeDocument.body.appendChild(built);
    // An image that never answers holds `load` back, not the layout: after the deadline the letter is measured as it stands.
    await withTimeout(loaded, FIT_TIMEOUT_MS, realClock).catch(() => undefined);
    const doc = built.contentDocument;
    const letter = doc?.querySelector<HTMLElement>('.bk-letter');
    if (!doc || !letter) throw new Error('the measuring frame stayed empty');
    applyPrintMedia(doc);
    const changed = breakWideTables(letter);
    // `scrollWidth` misses what runs out to the left (dir="rtl"), what a scrolling wrapper hides and a sheet that is itself wider than the paper (the frame).
    const tooWide = letter.scrollWidth > letter.clientWidth + 1 || letter.getBoundingClientRect().right > built.clientWidth + 1
      || Array.from(letter.querySelectorAll('table')).some((table) => sticksOut(table, letter));
    if (!changed) return { html: letterHtml, tooWide };
    // The parser drops the first line break inside <pre>; written back as it stands, a letter would lose one empty line.
    for (const pre of Array.from(letter.querySelectorAll('pre, listing, textarea'))) {
      const first = pre.firstChild;
      if (first?.nodeType === Node.TEXT_NODE && first.nodeValue?.startsWith('\n')) first.nodeValue = `\n${first.nodeValue}`;
    }
    return { html: letter.outerHTML, tooWide };
  } catch (e) {
    console.warn('Letterhead: could not measure the letter, it prints as it is', e);
    return { html: letterHtml, tooWide: false };
  } finally {
    frame?.remove();
  }
}

/* main.js.reference:665-679 */
export const SCREEN_PREVIEW_STYLESHEET = `
  html,body{ margin:0; padding:0; }
  body{ background:#d9d9d9; padding:14px 0; }
  .bk-letter{ margin:0; }
  /* paginated preview: one .bk-sheet per printed page; .bk-page-clip is the
     page content area (@page margins), the letter copy inside is shifted up
     by the height of all previous pages — same slicing as the print engine */
  .bk-sheet{ position:relative; width:var(--bk-page-width); height:var(--bk-page-height);
    margin:0 auto 6mm; background:#fff; overflow:hidden;
    box-shadow:0 2px 14px rgba(0,0,0,.35); }
  .bk-sheet .bk-page-clip{ position:absolute; left:0; right:0; overflow:hidden; }
  /* Fit-to-frame scaling. The factor is handed in as --bk-preview-scale so the
     code sets a value, not a style (obsidianmd/no-static-styles-assignment);
     the neutral 1 doubles as the pre-measurement reset. */
  #bk-preview-stage{ transform-origin:top center; transform:scale(var(--bk-preview-scale, 1)); }
  /* Probe used to convert mm to device px inside the frame. */
  .bk-mm-probe{ position:absolute; visibility:hidden; height:100mm; width:10mm; }
`;

/* Inert (fully commented) starter that pre-fills the Custom CSS field.
   "Reset preset" restores it. Kept identical to presets/briefkopf-theme.css.
   main.js.reference:680-721 */
export const PRESET_STYLESHEET = `/* =====================================================================
   Briefkopf – Custom CSS (optionaler Feinschliff)
   ---------------------------------------------------------------------
   Alles unten ist auskommentiert und damit wirkungslos. Zum Aktivieren
   eine Zeile aus ihrem Kommentar holen und den Wert anpassen.
   Stil (Style) und Infozeile (Info line) wählst du direkt in den
   Einstellungen — dieses Feld ist nur für Feinheiten darüber hinaus.
   "Reset preset" stellt diesen Ausgangszustand wieder her.
   Workflow: Zeile aktivieren -> "Open letter preview" -> prüfen.
   Alle Tokens und Klassen: docs/reference/theming.md
   ===================================================================== */

/* ---------- Typografie (SICHER) ---------- */
/* :root { --bk-font-family: "Helvetica Neue", Arial, sans-serif; } */
/* :root { --bk-font-size: 10pt; } */
/* :root { --bk-line-height: 1.45; } */

/* ---------- Name im Briefkopf (SICHER) ---------- */
/* :root { --bk-name-size: 15.5pt; } */
/* :root { --bk-name-weight: 600; } */
/* :root { --bk-name-spacing: 0.005em; } */
/* :root { --bk-name-transform: uppercase; } */

/* ---------- Farben (SICHER) ---------- */
/* :root { --bk-color-text: #1a1a1a; } */
/* :root { --bk-color-muted: #555555; } */
/* :root { --bk-color-rule: #000000; } */
/* :root { --bk-color-hairline: #c8c8c8; } */

/* ---------- Abstände (SICHER) ---------- */
/* :root { --bk-space: 2.6mm; } */
/* :root { --bk-block-gap: 6mm; } */
/* :root { --bk-signature-gap: 16mm; } */

/* ---------- Seitengeometrie (DIN-KRITISCH: Fensterkuvert!) ---------- */
/* :root { --bk-din-address-top: 45mm; } */
/* :root { --bk-margin-left: 25mm; } */

/* ---------- Beispiele: einzelne Komponenten ---------- */
/* .bk-betreff { color: #0a7d3c; } */
/* .bk-din .bk-head-name { letter-spacing: 0.3px; } */
`;

/* ------------------------------------------------------------------ *
 *  buildLetterHtml — main.js.reference:1010-1094 (was a plugin method,
 *  `buildLetterHtml(m)`). The reference read the rendered Markdown body
 *  off the model (`m.bodyHtml`, set at main.js.reference:923/989 by
 *  `renderMarkdownToHtml`, which needs `app` and stays in main.ts). Here
 *  it is passed explicitly as `bodyHtml` instead of living on the model.
 * ------------------------------------------------------------------ */

/** The letter model as consumed by `buildLetterHtml`/`buildEnclosuresHtml` —
 *  everything `resolveLetter()` (main.ts, Task D4) assembles, minus the
 *  rendered Markdown body (passed separately, see module doc above). */
export interface LetterHtmlModel {
  recipient: string[];
  betreff: string;
  anrede: string;
  gruss: string;
  unterschrift: string;
  ort: string;
  datum: string;
  anlagen: string[];
  stil: string;
  infozeile: string;
  sprache: string;
  labels: LetterLabelSet;
  steuernummer: string;
  ihrZeichen: string;
  ihrSchreiben: string;
  unserZeichen: string;
  telefonBezug: string;
  infoExtra: Array<[string, string]>;
  senderName: string;
  senderZusatz: string;
  senderStrasse: string;
  senderPlzOrt: string;
  senderTelefon: string;
  senderEmail: string;
  senderWeb: string;
  ruecksende: string;
  logo: string;
}

/* main.js.reference:999-1008 */
function buildEnclosuresHtml(m: LetterHtmlModel): string {
  if (!m.anlagen || m.anlagen.length === 0) return '';
  const L = m.labels || LETTER_LABELS.de;
  const label = m.anlagen.length === 1 ? L.anlage : L.anlagen;
  const items = m.anlagen.map((a) => `<li>${esc(a)}</li>`).join('');
  return `<div class="bk-enclosures">
      <div class="bk-encl-label">${label}</div>
      <ul class="bk-encl-list">${items}</ul>
    </div>`;
}

export function buildLetterHtml(m: LetterHtmlModel, s: LetterheadSettings, bodyHtml: string): string {
  const marks =
    (s.showFoldMarks ? '<div class="bk-mark bk-f1"></div><div class="bk-mark bk-f2"></div>' : '') +
    (s.showHoleMark ? '<div class="bk-mark bk-lo"></div>' : '');
  const enclosures = buildEnclosuresHtml(m);

  if (s.layout === 'modern') {
    const senderLines = [m.senderZusatz, m.senderStrasse, m.senderPlzOrt, m.senderTelefon, m.senderEmail, m.senderWeb]
      .filter(Boolean).map((x) => `<div>${esc(x)}</div>`).join('');
    return `<div class="bk-letter bk-modern">
        ${marks}
        <header class="bk-m-head">
          ${m.logo ? `<img class="bk-m-logo" src="${m.logo}" alt="">` : '<div></div>'}
          <div class="bk-m-sender">
            ${m.senderName ? `<div class="bk-m-name">${esc(m.senderName)}</div>` : ''}
            ${senderLines}
          </div>
        </header>
        <section class="bk-m-recipient">${escLines(m.recipient)}</section>
        <div class="bk-m-date">${m.ort ? esc(m.ort) + ', ' : ''}${esc(m.datum)}</div>
        ${m.betreff ? `<div class="bk-betreff">${esc(m.betreff)}</div>` : ''}
        ${m.anrede ? `<div class="bk-anrede bk-greeting">${esc(m.anrede)}</div>` : ''}
        <div class="bk-body">${bodyHtml}</div>
        ${m.gruss ? `<div class="bk-gruss bk-closing">${esc(m.gruss)}</div>` : ''}
        ${m.unterschrift ? `<div class="bk-signatur bk-signature">${escLines(toLines(m.unterschrift))}</div>` : ''}
        ${enclosures}
      </div>`;
  }

  // DIN 5008 — letterhead: name (or logo) left, contact right, hairline below
  const contactLines = [
    [m.senderStrasse, m.senderPlzOrt].filter(Boolean).join(' · '),
    [m.senderTelefon ? (m.labels || LETTER_LABELS.de).telPrefix + m.senderTelefon : '', m.senderEmail].filter(Boolean).join(' · '),
    m.senderWeb || ''
  ].filter(Boolean).map((x) => `<div>${esc(x)}</div>`).join('');

  const nameBlock = m.senderName
    ? `<div><div class="bk-head-name">${esc(m.senderName)}</div>${m.senderZusatz ? `<div class="bk-head-zusatz">${esc(m.senderZusatz)}</div>` : ''}</div>`
    : '';
  const headLeft = m.logo
    ? (s.showNameWithLogo && nameBlock ? `<div class="bk-head-brand"><img src="${m.logo}" alt="">${nameBlock}</div>` : `<img src="${m.logo}" alt="">`)
    : (nameBlock || '<div></div>');

  const head = (m.logo || m.senderName || contactLines)
    ? `<header class="bk-head">${headLeft}${contactLines ? `<div class="bk-head-contact">${contactLines}</div>` : ''}</header>`
    : '';

  // info zone: full info block (DIN Informationsblock) or a plain date line
  let infozone: string;
  if (m.infozeile === 'nurdatum') {
    infozone = `<div class="bk-dateline">${m.ort ? esc(m.ort) + ', ' : ''}${esc(m.datum)}</div>`;
  } else {
    const L = m.labels || LETTER_LABELS.de;
    const rows: Array<[string, string]> = [];
    const addRow = (label: string, val: string): void => { if (val) rows.push([label, val]); };
    addRow(L.steuernummer, m.steuernummer);
    addRow(L.ihrZeichen, m.ihrZeichen);
    addRow(L.ihrSchreiben, m.ihrSchreiben);
    addRow(L.unserZeichen, m.unserZeichen);
    addRow(L.telefon, m.telefonBezug);
    for (const [k, v] of m.infoExtra) addRow(k, v);
    rows.push([L.datum, m.datum]);
    infozone = `<div class="bk-infoblock">` + rows.map(([l, v]) =>
      `<div class="bk-info-item"><span class="bk-info-label">${esc(l)}</span><span class="bk-info-value">${esc(v)}</span></div>`
    ).join('') + `</div>`;
  }

  return `<div class="bk-letter bk-din">
      ${marks}
      ${head}
      <section class="bk-anschrift bk-address">
        ${m.ruecksende ? `<div class="bk-ruecksende bk-return">${esc(m.ruecksende)}</div>` : ''}
        <div class="bk-empf bk-recipient">${escLines(m.recipient)}</div>
      </section>
      ${infozone}
      <div class="bk-content">
        ${m.betreff ? `<div class="bk-betreff">${esc(m.betreff)}</div>` : ''}
        ${m.anrede ? `<div class="bk-anrede bk-greeting">${esc(m.anrede)}</div>` : ''}
        <div class="bk-body">${bodyHtml}</div>
        ${m.gruss ? `<div class="bk-gruss bk-closing">${esc(m.gruss)}</div>` : ''}
        ${m.unterschrift ? `<div class="bk-signatur bk-signature">${escLines(toLines(m.unterschrift))}</div>` : ''}
        ${enclosures}
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ *
 *  doPrint — main.js.reference:1226-1258 (was a plugin method)
 * ------------------------------------------------------------------ */

/* The letter is printed from inside its own hidden frame, never from Obsidian's document (store review 1.4.0: no-forbidden-elements,
   no-unsanitized/property). Frame, title swap (the dialog proposes the window title as the filename), safety net and second-print
   handling are the kit's `printViaFrame`. DESKTOP ONLY: mobile goes through exportNote and must never reach doPrint; the single caller
   (printLetter, command print-letter) is gated on Platform.isDesktopApp (see .claude/rules/export-und-druck.md). */
/** @returns a cancel function that restores the title and drops the frame. */
export function doPrint(letterHtml: string, css: string, filename?: string): () => void {
  return printViaFrame(buildStandaloneDoc(letterHtml, css), { filename, onError: () => { new Notice(t('notice_print_failed')); } });
}

/* ------------------------------------------------------------------ *
 *  Preview modal — main.js.reference:1275-1368 (was `BriefkopfPreviewModal`;
 *  renamed to `LetterheadPreviewModal` as a TS symbol only — the internal
 *  DOM ids/classes `bk-preview-stage`, `briefkopf-preview-modal`,
 *  `briefkopf-preview-frame`, `briefkopf-preview-actions` are unchanged.)
 * ------------------------------------------------------------------ */

/** Minimal host contract the modal needs from the plugin: triggering the
 *  export flow when the user clicks "Export PDF" in the preview. */
export interface LetterheadPreviewHost {
  exportLetter(): void | Promise<void>;
}

export class LetterheadPreviewModal extends Modal {
  private plugin: LetterheadPreviewHost;
  private html: string;
  private css: string;
  private resizeObserver: ResizeObserver | null = null;

  constructor(app: App, plugin: LetterheadPreviewHost, html: string, css: string) {
    super(app);
    this.plugin = plugin;
    this.html = html;
    this.css = css;
  }

  onOpen(): void {
    this.modalEl.addClass('briefkopf-preview-modal');
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h3', { text: t('modal_title') });

    const frame = contentEl.createEl('iframe', { cls: 'briefkopf-preview-frame' });
    frame.setAttribute('sandbox', 'allow-same-origin');
    /* The empty #bk-fit sheet is filled by fitPreview() with the scale factor.
       Writing the factor into a stylesheet (rather than onto the element) keeps
       obsidianmd/no-static-styles-assignment satisfied WITHOUT reaching for
       setCssProps — that helper lives on Obsidian's HTMLElement.prototype and
       does not exist inside the frame's own realm, so calling it here would
       throw at runtime and be swallowed by the catch below. */
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8">
      <style>${this.css}${SCREEN_PREVIEW_STYLESHEET}</style><style id="bk-fit"></style></head>
      <body><div id="bk-preview-stage">${this.html}</div></body></html>`;

    /* Slice the flowing letter into A4 sheets — same cut positions as the
       print engine (@page margins: page 1 vs. continuation pages). */
    const paginate = (): void => {
      try {
        const doc = frame.contentDocument;
        const stage = doc && doc.getElementById('bk-preview-stage');
        const letter = stage && stage.querySelector('.bk-letter');
        if (!letter || !doc || stage.dataset.paginated) return;
        /* createDiv/createFragment sind Obsidian-Globals (obsidianmd/prefer-create-el statt
           doc.createElement). Sie erzeugen in der HAUPT-Realm — NICHT `doc.win.createDiv()`,
           wie der Linter vorschlägt: `doc` ist das iframe-contentDocument, dessen `.win`
           Obsidian dort NICHT augmentiert (dieselbe Realm-Grenze wie bei setCssProps, s.o.),
           ein Aufruf wäre ein stiller TypeError im catch. Stattdessen adoptiert `doc.adoptNode`
           das Element in die iframe-Realm — die offsetHeight-Messung und das iframe-CSS
           (.bk-mm-probe/.bk-sheet/.bk-page-clip) greifen erst nach der Adoption. */
        const mkDiv = (cls: string): HTMLDivElement => doc.adoptNode(createDiv({ cls }));
        const probe = mkDiv('bk-mm-probe');
        doc.body.appendChild(probe);
        const mm = probe.offsetHeight / 100;
        probe.remove();
        /* The margins are the --bk-print-margin-* tokens, as in the print
           wrapper, so Custom CSS that moves them moves the preview sheets too.
           A probe element resolves var()/calc() to px; a missing or absurd
           result falls back to the built-in margins. */
        const tokenPx = (token: string, fallbackMm: number): number => {
          const t = mkDiv('bk-mm-probe');
          t.style.height = `var(${token}, ${fallbackMm}mm)`;
          doc.body.appendChild(t);
          const px = t.offsetHeight;
          t.remove();
          return px >= 0 && px < 148 * mm ? px : fallbackMm * mm;
        };
        const mTop1 = tokenPx('--bk-print-margin-top', PRINT_MARGIN_TOP_MM);
        const mTopN = tokenPx('--bk-print-margin-top-follow', PRINT_MARGIN_TOP_FOLLOW_MM);
        const mBot = tokenPx('--bk-print-margin-bottom', PRINT_MARGIN_BOTTOM_MM);
        const h1 = Math.round(297 * mm - mTop1 - mBot);
        const hN = Math.round(297 * mm - mTopN - mBot);
        const total = (letter as HTMLElement).offsetHeight;
        const pages = total <= h1 ? 1 : 1 + Math.ceil((total - h1) / hN);
        const frag = doc.adoptNode(createFragment());
        for (let i = 0; i < pages; i++) {
          const sheet = mkDiv('bk-sheet');
          const clip = mkDiv('bk-page-clip');
          clip.style.top = (i === 0 ? mTop1 : mTopN) + 'px';
          clip.style.height = (i === 0 ? h1 : hN) + 'px';
        const copy = letter.cloneNode(true) as HTMLElement;
          copy.style.marginTop = (i === 0 ? 0 : -(h1 + (i - 1) * hN)) + 'px';
          clip.appendChild(copy);
          sheet.appendChild(clip);
          frag.appendChild(sheet);
        }
        stage.textContent = '';
        stage.appendChild(frag);
        stage.dataset.paginated = '1';
      } catch { /* leave the un-paginated letter visible */ }
    };

    /* Fit a whole A4 sheet into the frame. CSS `zoom` is ignored by iOS
       WebKit, so scale the stage with transform (works on every platform).
       Height is tracked so the frame scrolls correctly after scaling. */
    const fitPreview = (): void => {
      try {
        const doc = frame.contentDocument;
        const stage = doc && doc.getElementById('bk-preview-stage');
        const sheet = stage && (doc.querySelector('.bk-sheet') || doc.querySelector('.bk-letter'));
        if (!stage || !sheet || !doc) return;
        const fit = doc.getElementById('bk-fit');
        // reset to neutral scale before measuring the unscaled sheet width
        if (fit) fit.textContent = '';
        const pageW = (sheet as HTMLElement).offsetWidth || 794;
        const z = Math.min(1, (frame.clientWidth - 20) / pageW);
        if (fit) fit.textContent = `#bk-preview-stage{ --bk-preview-scale:${z}; }`;
        doc.body.style.height = Math.ceil(stage.getBoundingClientRect().height + 28) + 'px';
      } catch { /* cross-origin or detached frame — leave unscaled */ }
    };
    frame.addEventListener('load', () => { paginate(); fitPreview(); });
    this.resizeObserver = new ResizeObserver(fitPreview);
    this.resizeObserver.observe(frame);

    const actions = contentEl.createDiv({ cls: 'briefkopf-preview-actions' });
    const exportBtn = actions.createEl('button', { text: t('modal_export'), cls: 'mod-cta' });
    exportBtn.onclick = () => { this.close(); void this.plugin.exportLetter(); };
    const closeBtn = actions.createEl('button', { text: t('modal_close') });
    closeBtn.onclick = () => this.close();
  }

  onClose(): void {
    if (this.resizeObserver) { this.resizeObserver.disconnect(); this.resizeObserver = null; }
    this.contentEl.empty();
  }
}
