// vendored from obsidian-kit@0.171.0, src/pure/pdf/dom-to-ir.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Block, Inline, ListItem, Cell, Align } from './ir';
import type { ExtractedCode } from './code-blocks';

const EMPTY = new Uint8Array(0);
const nameOf = (n: Node) => (n.nodeName || '').toUpperCase();
const isText = (n: Node) => n.nodeType === 3;
const isElem = (n: Node) => n.nodeType === 1;

const hasClass = (el: Element, c: string) => ` ${el.getAttribute('class') || ''} `.includes(` ${c} `);
// A rendered callout: `div.callout` in the preview, `details.callout` after the kit's `foldCallouts` (export). Obsidian 1.15.1 writes `data-callout="<type as written, lower case>"`.
// A note embed (`![[note]]`) is a span or div that holds whole blocks (title, paragraphs, lists): reading it as inline text glued its title to the first paragraph.
const isEmbed = (el: Element): boolean => hasClass(el, 'markdown-embed');
const BLOCK_IN_EMBED = /^(DIV|P|H[1-6]|LI|BLOCKQUOTE|PRE|TR)$/;

const isCallout = (el: Element): boolean => (nameOf(el) === 'DIV' || nameOf(el) === 'DETAILS') && hasClass(el, 'callout');
const isMathEl = (el: Element) => {
  const nm = nameOf(el);
  return nm === 'MJX-CONTAINER' || nm === 'MATH' || hasClass(el, 'math');
};

// Chrome, not content: a callout's Lucide icon is decoration and reporting it as a lost
// graphic is noise where nothing is missing. Two markers carry across renderers — `aria-hidden`
// (the W3C way to say "purely decorative") and `icon` in the class name.
const isDecorative = (el: Element): boolean =>
  el.getAttribute('aria-hidden') === 'true' || /(^|[\s-])icon([\s-]|$)/.test(el.getAttribute('class') || '');

// The two texts a reader sees where a formula or a graphic was dropped. They live in the
// options rather than in an i18n call because this layer is pure — an import of the host's
// string catalogue would drag in exactly the coupling `check:pure` guards against. The
// defaults stay German so a consumer that vendors a newer copy keeps the texts it had.
// `image` is the bare word, not a bracketed text: a table cell shows `[image: alt]` or
// `[image]`, so the word has to be composable with the alt text (since 0.42.0).
// `imageFailed` is the full text `resolveImages` shows for an image without alt text that could
// not be decoded (a bare `[image: alt]` would read wrong with nothing to name); with alt text
// the `image` word is reused, so one options object serves `domToIrSync` and `resolveImages`.
//
// `mathSource` (since 0.82.2) is the marker for a formula whose LaTeX source is known; `{0}` is
// replaced by the source (`'[Formel: {0}]'`). It is an optional template next to `math` rather
// than a change of `math`, so a consumer without it keeps the plain `[Formel]` it had. A formula
// without `data-latex` (the old SVG form) falls back to `math`.
export interface PdfPlaceholders { math?: string; mathSource?: string; graphic?: string; image?: string; imageFailed?: string }
// `codeText`: the code a placeholder paragraph stands for (see `codeFor`), null for any other text.
type ResolvedPlaceholders = { math: string; mathSource?: string; graphic: string; image: string; imageFailed: string; codeText?: (text: string) => string | null };
const DEFAULT_PLACEHOLDERS: ResolvedPlaceholders = { math: '[Formel]', graphic: '[Grafik]', image: 'Bild', imageFailed: '[Bild konnte nicht eingebettet werden]' };
const resolvePlaceholders = (ph?: PdfPlaceholders): ResolvedPlaceholders => ({
  math: ph?.math ?? DEFAULT_PLACEHOLDERS.math,
  mathSource: ph?.mathSource,
  graphic: ph?.graphic ?? DEFAULT_PLACEHOLDERS.graphic,
  image: ph?.image ?? DEFAULT_PLACEHOLDERS.image,
  imageFailed: ph?.imageFailed ?? DEFAULT_PLACEHOLDERS.imageFailed,
});

// Graphically rendered elements — MathJax, Mermaid, bare SVG — carry no text node at all.
// Checking only `textContent` let them vanish without a trace *and* without incrementing the
// counter, so the host's summary notice stayed silent too. Silent loss is worse than visible
// simplification: the PDF gave no hint that anything was missing. Returns the placeholder to
// show in the PDF, or null when the element is just an empty layout wrapper or decoration.
// A marker holds one PDF line: 120 characters is roughly one line of body text in Helvetica 11 pt
// on A4, and a longer source (an `aligned` block) cannot be read in a marker anyway.
const MATH_SOURCE_MAX = 120;
function mathMarker(el: Element, ph: ResolvedPlaceholders): string {
  if (!ph.mathSource) return ph.math;
  const holder = nameOf(el) === 'MJX-MATH' ? el : el.querySelector('mjx-math[data-latex]');
  const raw = (holder?.getAttribute('data-latex') ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return ph.math;
  const src = raw.length > MATH_SOURCE_MAX ? `${raw.slice(0, MATH_SOURCE_MAX - 1)}…` : raw;
  return ph.mathSource.split('{0}').join(src);
}

// A wrapper that merely holds a formula is itself the formula; a wrapper with prose around it
// is not — it is walked, and its formulas are found one by one inside the paragraphs.
function onlyMath(el: Element): boolean {
  const copy = el.cloneNode(true) as Element;
  for (const m of Array.from(copy.querySelectorAll('mjx-container, math, .math'))) m.parentNode?.removeChild(m);
  return !(copy.textContent || '').trim();
}

function graphicPlaceholder(el: Element, ph: ResolvedPlaceholders): string | null {
  if (isDecorative(el)) return null;
  const isMath = isMathEl(el) || (!!el.querySelector('mjx-container, math') && onlyMath(el));
  // MathJax 4 (CHTML) writes the glyphs as real text, so a formula is recognised before the
  // text check — otherwise `runsFrom` takes the glyphs over and the PDF shows `=2` (2026-11-09).
  if (isMath) return mathMarker(el, ph);
  const nm = nameOf(el);
  const self = nm === 'SVG' || nm === 'CANVAS';
  // A drawn Mermaid diagram (`div.mermaid` holding a svg) and any svg with labels carry their text in the
  // graphic itself (`svg text`, `foreignObject`): the labels are part of the picture, not prose. Taking them
  // over as text put the nodes into the PDF without spaces ("janeinStart der PruefungAlles gut?Ende"), and inside
  // an embed even uncounted (measured 2026-11-12, Obsidian 1.15.1, pilot/mermaid-dom.ts). Only an undrawn
  // Mermaid block (no svg yet) keeps its source text.
  if (hasClass(el, 'mermaid') && el.querySelector('svg')) return ph.graphic;
  const inner = el.querySelector('svg, canvas');
  if (!self && !inner) return null;
  if (!self && inner && isDecorative(inner)) return null;
  if (!self && textOutsideGraphics(el)) return null;
  return ph.graphic;
}

// The text of a wrapper without its drawn parts: a wrapper that holds prose next to a graphic is walked
// (the prose is text, the graphic is found one by one), a wrapper that holds only the graphic is the graphic.
function textOutsideGraphics(el: Element): boolean {
  const copy = el.cloneNode(true) as Element;
  for (const g of Array.from(copy.querySelectorAll('svg, canvas'))) g.parentNode?.removeChild(g);
  return !!(copy.textContent || '').trim();
}

// A rendered task list item keeps its state only in the checkbox element; without a marker
// `- [ ]` and `- [x]` become visually identical bullets in the PDF.
function taskMarker(li: Element): string | null {
  const box = li.querySelector('input[type="checkbox"]');
  if (!box) return null;
  const checked = (box as HTMLInputElement).checked || box.hasAttribute('checked')
    || hasClass(li, 'is-checked') || (li.getAttribute('data-task') || '').toLowerCase() === 'x';
  return checked ? '[x] ' : '[ ] ';
}

// The block of one `<img>`; `data` is filled by `resolveImages`. Obsidian writes the width of `![[bild.png|180]]` as the `width` attribute of the
// image; only a plain positive pixel count is taken over (a percentage or an empty value means nothing here).
function imageBlock(img: Element): Extract<Block, { type: 'image' }> {
  const width = img.getAttribute('width') || '';
  return { type: 'image', data: EMPTY, wPx: 0, hPx: 0, alt: img.getAttribute('alt') || undefined, ...(/^[1-9]\d*$/.test(width) ? { widthPx: Number(width) } : {}) };
}

// The line decorations of a run as keys that exist only when set, so a document without them yields the same IR as before.
/** Hintergrund eines `<mark>` (Obsidian `==…==`). */
export const MARK_BACKGROUND = '#fff2a8';

const decoration = (ctx: { strike?: boolean; underline?: boolean; mark?: boolean }): { strike?: true; underline?: true; background?: string } =>
  ({ ...(ctx.strike ? { strike: true as const } : {}), ...(ctx.underline ? { underline: true as const } : {}), ...(ctx.mark ? { background: MARK_BACKGROUND } : {}) });

// Inline runs (bold/italic/code/link, strike for del/s, underline for ins/u) from an element's descendants. `imageText`: a table
// cell has no room for an image block, so an image there becomes a visible `[Bild: alt]`
// run instead of vanishing (paperize-w8, 2026-09-25). Elsewhere images become blocks.
function runsFrom(node: Node, ctx: { bold: boolean; italic: boolean; code: boolean; link?: string; strike?: boolean; underline?: boolean; mark?: boolean; embed?: boolean }, acc: Inline[], ph: ResolvedPlaceholders, stats?: { graphics: number }, imageText = false): Inline[] {
  for (const c of Array.from(node.childNodes || [])) {
    if (isText(c)) {
      const txt = c.textContent || '';
      if (txt) acc.push({ text: txt, bold: ctx.bold || undefined, italic: ctx.italic || undefined, code: ctx.code || undefined, link: ctx.link, ...decoration(ctx) });
    } else if (isElem(c)) {
      const nm = nameOf(c);
      if (nm === 'BR') { acc.push({ text: '\n', ...decoration(ctx) }); continue; }
      if (nm === 'IMG') {
        if (imageText) {
          const alt = (c as Element).getAttribute('alt');
          acc.push({ text: alt ? `[${ph.image}: ${alt}]` : `[${ph.image}]`, bold: ctx.bold || undefined, italic: ctx.italic || undefined, link: ctx.link, ...decoration(ctx) });
        }
        continue; // otherwise the image is emitted as its own block by the caller
      }
      if (nm === 'UL' || nm === 'OL') continue; // nested lists are handled as separate child blocks
      if (nm === 'INPUT') continue; // the task checkbox is surfaced via taskMarker, not as a run
      // A placeholder where only text is taken over (a quote inside a list item): the code as text, never the placeholder's name.
      const code = nm === 'P' ? ph.codeText?.((c.textContent || '').trim()) : null;
      if (code != null) { acc.push({ text: ` ${code} `, code: true, ...decoration(ctx) }); continue; }
      if (isCallout(c as Element)) continue; // a callout inside a list item is a block of its own (parseList), not a run of the item's text
      const gph = graphicPlaceholder(c as Element, ph);
      if (gph) { acc.push({ text: gph, ...decoration(ctx) }); if (stats) stats.graphics++; continue; }
      const next = {
        bold: ctx.bold || nm === 'STRONG' || nm === 'B',
        italic: ctx.italic || nm === 'EM' || nm === 'I',
        code: ctx.code || nm === 'CODE',
        link: nm === 'A' ? ((c as HTMLAnchorElement).getAttribute('href') || ctx.link) : ctx.link,
        strike: ctx.strike || nm === 'DEL' || nm === 'S',
        underline: ctx.underline || nm === 'INS' || nm === 'U',
        mark: ctx.mark || nm === 'MARK',
        embed: ctx.embed || isEmbed(c as Element),
      };
      // Inside an embed every block starts on its own line (a list item or table cell has no room for blocks).
      const ownLine = next.embed && (BLOCK_IN_EMBED.test(nm) || isEmbed(c as Element));
      const breakLine = (): void => { const last = acc[acc.length - 1]; if (ownLine && last && !last.text.endsWith('\n')) acc.push({ text: '\n', ...decoration(ctx) }); };
      breakLine();
      runsFrom(c, next, acc, ph, stats, imageText);
      breakLine();
    }
  }
  return acc;
}

function mergeRuns(runs: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (r.text === '\n') { out.push(r); continue; }
    if (last && last.text !== '\n' && !!last.bold === !!r.bold && !!last.italic === !!r.italic && !!last.code === !!r.code && last.link === r.link && !!last.strike === !!r.strike && !!last.underline === !!r.underline && last.background === r.background) last.text += r.text;
    else out.push({ ...r });
  }
  return out.filter((r) => r.text !== '');
}

function inlinesOf(el: Element, ph: ResolvedPlaceholders, stats?: { graphics: number }, imageText = false): Inline[] {
  return mergeRuns(runsFrom(el, { bold: false, italic: false, code: false }, [], ph, stats, imageText));
}

// The images that belong to this list item itself — not those of a nested list, which the
// recursive parseList claims. Nearest UL/OL ancestor decides.
function ownImages(li: Element, listEl: Element): HTMLImageElement[] {
  return Array.from(li.querySelectorAll('img')).filter((img) => {
    let p = img.parentElement;
    while (p && p !== listEl) {
      const nm = nameOf(p);
      if (nm === 'UL' || nm === 'OL') return false;
      if (isCallout(p)) return false; // the callout claims its own images (parseCallout), in the order resolveImages walks
      p = p.parentElement;
    }
    return true;
  });
}

function cellAlign(td: Element): Align | undefined {
  const s = (td.getAttribute('style') || '').toLowerCase();
  if (s.includes('center')) return 'center';
  if (s.includes('right')) return 'right';
  const a = (td.getAttribute('align') || '').toLowerCase();
  if (a === 'center' || a === 'right' || a === 'left') return a;
  return undefined;
}

export function domToIrSync(
  root: HTMLElement,
  opts?: { pageBreakMarker?: string; codes?: ExtractedCode[]; resolvePlaceholder?: (text: string) => number | null; placeholders?: PdfPlaceholders },
): { blocks: Block[]; imageEls: HTMLImageElement[]; unsupportedCount: number } {
  const blocks: Block[] = [];
  const imageEls: HTMLImageElement[] = [];
  let unsupportedCount = 0;
  // Inline graphics (a formula inside a paragraph) are counted while collecting runs and
  // folded into unsupportedCount at the end.
  const gstats = { graphics: 0 };
  const marker = opts?.pageBreakMarker;
  const codes = opts?.codes;
  const resolvePlaceholder = opts?.resolvePlaceholder;
  const placeholders: ResolvedPlaceholders = { ...resolvePlaceholders(opts?.placeholders), codeText: (txt) => codeFor(txt)?.text ?? null };

  // A placeholder paragraph stands for a fenced block that was pulled out of the Markdown
  // before rendering (see extractCodeBlocks) — Obsidian post-processors from other plugins
  // never saw it, so the original code is still intact here.
  const codeFor = (txt: string): ExtractedCode | null => {
    if (!codes || !codes.length || !resolvePlaceholder) return null;
    const i = resolvePlaceholder(txt);
    return i === null ? null : (codes[i] ?? null);
  };

  // The code block this element is: a `<pre>`, or the placeholder paragraph of a block taken out before rendering.
  const codeBlockOf = (el: Element): Block | null => {
    const nm = nameOf(el);
    if (nm === 'P') { const code = codeFor((el.textContent || '').trim()); return code ? { type: 'code', lang: code.lang, text: code.text } : null; }
    if (nm !== 'PRE') return null;
    const lm = /language-(\S+)/.exec(el.querySelector('code')?.getAttribute('class') || '');
    return { type: 'code', lang: lm ? lm[1] : undefined, text: textWithCode(el) };
  };

  // The text of an element of which only the text is taken over, with the code in place of its placeholders.
  const textWithCode = (el: Element): string => {
    if (!codes || !codes.length) return el.textContent || '';
    const copy = el.cloneNode(true) as Element;
    for (const p of Array.from(copy.querySelectorAll('p'))) {
      const code = codeFor((p.textContent || '').trim());
      if (code) p.textContent = `\n${code.text}\n`;
    }
    return copy.textContent || '';
  };

  // Callout → IR block. Title: the formatted runs of `.callout-title-inner` (Obsidian writes the type name there when the note gives no title; the fallback below covers a DOM without it).
  // Body: the content element read like a blockquote, so nested callouts, lists, code and tables recurse through the same walker and the image order stays depth-first.
  const parseCallout = (el: Element): Block => {
    const kind = (el.getAttribute('data-callout') || 'note').trim().toLowerCase() || 'note';
    const head = Array.from(el.children).find((c) => hasClass(c, 'callout-title') || nameOf(c) === 'SUMMARY');
    const inner = head ? (head.querySelector('.callout-title-inner') ?? (nameOf(head) === 'SUMMARY' ? head : null)) : null;
    let title = inner ? inlinesOf(inner, placeholders, gstats) : [];
    if (!title.length) title = [{ text: kind.charAt(0).toUpperCase() + kind.slice(1) }];
    const content = Array.from(el.children).find((c) => hasClass(c, 'callout-content'));
    let body: Block[] = [];
    if (content) {
      const sub = domToIrSync(content as HTMLElement, opts);
      body = sub.blocks; imageEls.push(...sub.imageEls); unsupportedCount += sub.unsupportedCount;
    }
    const collapsed = el.getAttribute('data-callout-fold') === '-' || hasClass(el, 'is-collapsed');
    return collapsed ? { type: 'callout', kind, title, blocks: body, collapsed: true } : { type: 'callout', kind, title, blocks: body };
  };

  const parseList = (listEl: Element): ListItem[] => {
    const items: ListItem[] = [];
    for (const li of Array.from(listEl.children)) {
      if (nameOf(li) !== 'LI') continue;
      // Split the LI's own inline text from nested lists. Its own images go first, as image
      // blocks behind the text, and are collected BEFORE the nested lists are parsed: the
      // order of imageEls must match the depth-first order resolveImages walks the blocks in.
      // Until 0.41.x an image here only raised unsupportedCount and was lost (paperize-w8).
      const childBlocks: Block[] = [];
      const images = ownImages(li, listEl);
      let inl: Inline[] = [];
      if (Array.from(li.children).some((c) => codeBlockOf(c))) {
        // A code block is a block of its own: the text before the first one stays the text of the item, what follows comes below it in the order of the note.
        let pending: Node[] = [];
        let first = true;
        const flush = (): void => {
          const runs = inlinesOf({ childNodes: pending } as unknown as Element, placeholders, gstats);
          if (first) inl = runs;
          else if (runs.some((r) => r.text.trim())) childBlocks.push({ type: 'paragraph', inlines: runs });
          for (const img of images) {
            if (!pending.some((n) => n === img || (isElem(n) && (n as Element).contains(img)))) continue;
            childBlocks.push(imageBlock(img));
            imageEls.push(img);
          }
          first = false;
          pending = [];
        };
        for (const c of Array.from(li.childNodes)) {
          const sub = isElem(c) ? (c as Element) : null;
          const code = sub && codeBlockOf(sub);
          const nm = sub ? nameOf(sub) : '';
          if (sub && (code || nm === 'UL' || nm === 'OL' || isCallout(sub))) {
            flush();
            childBlocks.push(code || (isCallout(sub) ? parseCallout(sub) : { type: 'list', ordered: nm === 'OL', items: parseList(sub) }));
          } else pending.push(c);
        }
        flush();
      } else {
        for (const img of images) {
          childBlocks.push(imageBlock(img));
          imageEls.push(img);
        }
        for (const sub of Array.from(li.children)) {
          const nm = nameOf(sub);
          if (nm === 'UL' || nm === 'OL') childBlocks.push({ type: 'list', ordered: nm === 'OL', items: parseList(sub) });
          else if (isCallout(sub)) childBlocks.push(parseCallout(sub));
        }
        inl = inlinesOf(li, placeholders, gstats);
      }
      const mark = taskMarker(li);
      if (mark) {
        if (inl[0]) inl[0].text = inl[0].text.replace(/^\s+/, '');
        inl.unshift({ text: mark });
      }
      items.push({ inlines: inl, children: childBlocks.length ? childBlocks : undefined });
    }
    return items;
  };

  const parseTable = (tableEl: Element): Block => {
    let header: Cell[] = [];
    const rows: Cell[][] = [];
    const thead = tableEl.querySelector('thead');
    const tbody = tableEl.querySelector('tbody') || tableEl;
    if (thead) {
      const tr = thead.querySelector('tr');
      if (tr) header = Array.from(tr.children).map((td) => {
        if (td.querySelector('img')) unsupportedCount++;
        return { inlines: inlinesOf(td, placeholders, gstats, true), align: cellAlign(td) };
      });
    }
    for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
      if (thead && tr.parentElement && tr.parentElement.nodeName.toUpperCase() === 'THEAD') continue;
      const cells = Array.from(tr.children).map((td) => {
        if (td.querySelector('img')) unsupportedCount++;
        return { inlines: inlinesOf(td, placeholders, gstats, true), align: cellAlign(td) };
      });
      if (cells.length) rows.push(cells);
    }
    return { type: 'table', header, rows };
  };

  const paragraphImages = (el: Element): void => {
    const own = nameOf(el) === 'IMG' ? [el as HTMLImageElement] : Array.from(el.querySelectorAll('img'));
    for (const img of own) {
      blocks.push(imageBlock(img));
      imageEls.push(img);
    }
  };

  // A paragraph that holds a note embed: the text before it, the blocks of the embed, the text after it — in that order.
  const splitAroundEmbeds = (el: Element): void => {
    let pending: Node[] = [];
    const flush = (): void => {
      const inl = inlinesOf({ childNodes: pending } as unknown as Element, placeholders, gstats);
      if (inl.some((r) => r.text.trim())) blocks.push({ type: 'paragraph', inlines: inl });
      for (const n of pending) if (isElem(n)) paragraphImages(n as Element);
      pending = [];
    };
    for (const c of Array.from(el.childNodes)) {
      const child = isElem(c) ? (c as Element) : null;
      if (child && isEmbed(child)) { flush(); walk(child); }
      else if (child && child.querySelector('.markdown-embed')) { flush(); splitAroundEmbeds(child); }
      else pending.push(c);
    }
    flush();
  };

  const walk = (node: Node) => {
    for (const c of Array.from(node.childNodes || [])) {
      if (isText(c)) { const t = (c.textContent || '').trim(); if (t) blocks.push({ type: 'paragraph', inlines: [{ text: t }] }); continue; }
      if (!isElem(c)) continue;
      const el = c as Element;
      // Skip decorative chrome wholesale rather than descending into it. Obsidian's export
      // path renders a callout icon as a bare `<svg width="16" height="16">` with no class
      // and no aria-hidden — only its *container* is recognisable, so checking the element
      // alone let the naked SVG through one level down. The text guard keeps an element that
      // merely happens to be called "icon-legend" from swallowing its own content.
      if (isDecorative(el) && !(el.textContent || '').trim()) continue;
      const nm = nameOf(el);
      const code = codeBlockOf(el);
      if (/^H[1-6]$/.test(nm)) blocks.push({ type: 'heading', level: Number(nm[1]) as 1, inlines: inlinesOf(el, placeholders, gstats) });
      else if (nm === 'P') {
        const txt = (el.textContent || '').trim();
        if (marker && txt === marker) { blocks.push({ type: 'pagebreak' }); continue; }
        if (code) { blocks.push(code); continue; }
        if (el.querySelector('.markdown-embed')) { splitAroundEmbeds(el); continue; }
        const inl = inlinesOf(el, placeholders, gstats);
        if (inl.length) blocks.push({ type: 'paragraph', inlines: inl });
        paragraphImages(el);
      }
      else if (nm === 'UL' || nm === 'OL') blocks.push({ type: 'list', ordered: nm === 'OL', items: parseList(el) });
      else if (nm === 'BLOCKQUOTE') { const inner: Block[] = []; const sub = domToIrSync(el as HTMLElement, opts); inner.push(...sub.blocks); imageEls.push(...sub.imageEls); unsupportedCount += sub.unsupportedCount; blocks.push({ type: 'blockquote', blocks: inner }); }
      else if (code) blocks.push(code);
      else if (nm === 'TABLE') blocks.push(parseTable(el));
      else if (nm === 'IMG') { blocks.push(imageBlock(el)); imageEls.push(el as HTMLImageElement); }
      else if (nm === 'HR') blocks.push({ type: 'hr' });
      else if (isCallout(el)) blocks.push(parseCallout(el));
      else if (isEmbed(el)) walk(el);
      else if (nm === 'DIV' || nm === 'SECTION' || nm === 'ARTICLE') {
        const ph = graphicPlaceholder(el, placeholders);
        if (ph) { blocks.push({ type: 'unsupported', text: ph }); unsupportedCount++; }
        else walk(el);
      }
      else {
        const ph = graphicPlaceholder(el, placeholders);
        if (ph) { blocks.push({ type: 'unsupported', text: ph }); unsupportedCount++; continue; }
        const t = textWithCode(el).trim();
        if (t) { blocks.push({ type: 'unsupported', text: t }); unsupportedCount++; }
      }
    }
  };

  walk(root);
  return { blocks, imageEls, unsupportedCount: unsupportedCount + gstats.graphics };
}

export async function resolveImages(
  blocks: Block[],
  imageEls: HTMLImageElement[],
  decode: (src: string) => Promise<{ data: Uint8Array; wPx: number; hPx: number } | null>,
  placeholders?: PdfPlaceholders,
): Promise<{ blocks: Block[]; unsupportedAdded: number }> {
  const ph = resolvePlaceholders(placeholders);
  let unsupportedAdded = 0;
  let imgIdx = 0;
  const mapBlock = async (b: Block): Promise<Block> => {
    if (b.type === 'image') {
      const el = imageEls[imgIdx++];
      const src = el ? (el.getAttribute('src') || el.src || '') : '';
      const dec = src ? await decode(src) : null;
      if (!dec) { unsupportedAdded++; return { type: 'unsupported', text: b.alt ? `[${ph.image}: ${b.alt}]` : ph.imageFailed }; }
      return { ...b, data: dec.data, wPx: dec.wPx, hPx: dec.hPx };
    }
    if (b.type === 'blockquote') return { type: 'blockquote', blocks: await Promise.all(b.blocks.map(mapBlock)) };
    if (b.type === 'callout') return { ...b, blocks: await Promise.all(b.blocks.map(mapBlock)) }; // `map` runs synchronously: the image index is taken in document order, as for a blockquote
    // List items carry image blocks in `children` since 0.42.0. `map` runs synchronously, so the
    // image index is taken in depth-first order — the order domToIrSync collected imageEls in.
    if (b.type === 'list') {
      return {
        type: 'list', ordered: b.ordered,
        items: await Promise.all(b.items.map(async (it) => (it.children
          ? { inlines: it.inlines, children: await Promise.all(it.children.map(mapBlock)) }
          : it))),
      };
    }
    return b;
  };
  const out = await Promise.all(blocks.map(mapBlock));
  return { blocks: out, unsupportedAdded };
}
