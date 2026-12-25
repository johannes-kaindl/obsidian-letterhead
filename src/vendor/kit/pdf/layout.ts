// vendored from obsidian-kit@0.171.0, src/pure/pdf/layout.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/layout.ts
import { mmToPt, pageSizePt, hexToRgb01 } from './geometry';
import { calloutColor } from './callout-kinds';
import { textWidthPt, decorationMetrics } from './metrics';
import { wrapRuns, wrapStyle, WrapRun, WrapSegment } from './wrap';
import { Block, Inline, inlineText } from './ir';
import { LayoutOptions, fontSet } from './options';
import { numberComments, COMMENT_ACCENT, type MarkedInline } from './comments';
import type { HeadingMark } from './outline';

export type DrawOp =
  | { page: number; kind: 'text'; x: number; y: number; str: string; fontKey: string; sizePt: number; rgb: [number, number, number] }
  | { page: number; kind: 'line'; x1: number; y1: number; x2: number; y2: number; wPt: number; rgb: [number, number, number] }
  | { page: number; kind: 'rect'; x: number; y: number; w: number; h: number; rgb: [number, number, number] }
  | { page: number; kind: 'image'; data: Uint8Array; wPx: number; hPx: number; x: number; y: number; w: number; h: number };

// `headings`: je Überschrift (auch in Zitat, Callout, Liste) Ebene, Text, Seite und Oberkante der ersten Zeile — die Zielseiten einer Lesezeichen-Gliederung (`outlineFromHeadings`, seit Welle 40).
export interface LayoutResult { pageCount: number; ops: DrawOp[]; endPage: number; endY: number; headings: HeadingMark[] }

const ASCENT = 0.78;

// Restrained heading scale (multipliers of body size) — calm, letterhead-like
// proportions. `headingScale` in options acts as an overall tuning multiplier.
const HEADING_MUL: Record<number, number> = { 1: 1.45, 2: 1.25, 3: 1.12, 4: 1.0, 5: 0.94, 6: 0.9 };
const TITLE_MUL = 1.7;
const HEADING_SPACE_ABOVE_MUL = 0.55; // of the heading's own size
const HEADING_CHAIN_DEPTH = 3; // the orphan lookahead follows at most this many headings in a row; beyond, the line proxy (an outline without text must not recurse into emptiness)

export function layoutDocument(source: Block[], options: LayoutOptions): LayoutResult {
  const { doc, comments } = numberComments(source);
  const { wPt: PAGE_W, hPt: PAGE_H } = pageSizePt(options.page.size);
  const m = options.page.marginMm;
  const leftPt = mmToPt(m.left);
  const pageRight = PAGE_W - mmToPt(m.right);
  // Randspalte nur bei Kommentaren; der Text endet dann vor ihr, Kopf- und Fußzeile behalten die Seitenränder.
  const columnW = comments.length ? mmToPt(options.comments?.widthMm ?? 45) : 0;
  const rightEdge = comments.length ? pageRight - columnW - mmToPt(4) : pageRight;
  const anchors: { n: number; page: number; top: number }[] = [];
  // Einzug des umgebenden Kastens (Callout): Blöcke darin setzen Breite und Ränder aus diesen drei Aufrufen, nicht aus den Seitenrändern. Ohne Kasten sind beide 0 und die Werte bit-gleich zu `leftPt`, `rightEdge` und ihrer Differenz.
  let boxL = 0, boxR = 0;
  const curLeft = () => leftPt + boxL;
  const curRight = () => rightEdge - boxR;
  const curWidth = () => curRight() - curLeft();
  const topYFirst = PAGE_H - mmToPt(m.top);
  const bottomY = mmToPt(m.bottom);
  const followTop = options.page.followTopMm != null ? PAGE_H - mmToPt(options.page.followTopMm) : topYFirst;

  const F = fontSet(options.fonts.body);
  const baseSize = options.fonts.baseSizePt;
  const freshBaseline = () => followTop - ASCENT * baseSize; // top baseline on pages ≥1
  const lineH = options.fonts.lineHeight;
  const hScale = options.fonts.headingScale;
  const TEXT = hexToRgb01(options.colors.text);
  const MUTED = hexToRgb01(options.colors.muted);
  const RULE = hexToRgb01(options.colors.rule);
  const CODEBG = hexToRgb01(options.colors.codeBg);
  const TBORDER = hexToRgb01(options.colors.tableBorder);

  const ops: DrawOp[] = [];
  const headings: HeadingMark[] = [];
  let page = 0;
  let y = options.page.startY != null ? options.page.startY : topYFirst - ASCENT * baseSize; // baseline of the first line

  const T = (x: number, yy: number, str: string, fontKey: string, sz: number, rgb: [number, number, number]) => {
    if (str !== '' && str != null) ops.push({ page, kind: 'text', x, y: yy, str: String(str), fontKey, sizePt: sz, rgb });
  };

  // One wrapped segment: its text and, if the run asks for them, the strike and underline rules across exactly its width. The run's own colour wins over the block's.
  const drawSegment = (x: number, yy: number, seg: WrapSegment, sz: number, blockRgb: [number, number, number]) => {
    const rgb = seg.color ? hexToRgb01(seg.color) : blockRgb;
    // Die Fläche steht im Strom vor dem Text, sonst deckt sie ihn zu.
    if (seg.background) ops.push({ page, kind: 'rect', x, y: yy - 0.22 * sz, w: textWidthPt(seg.fontKey, sz, seg.text), h: 1.1 * sz, rgb: hexToRgb01(seg.background) });
    if (seg.note) anchors.push({ n: seg.note, page, top: yy + ASCENT * sz });
    T(x, yy, seg.text, seg.fontKey, sz, rgb);
    if (!seg.strike && !seg.underline) return;
    const dm = decorationMetrics(seg.fontKey);
    const x2 = x + textWidthPt(seg.fontKey, sz, seg.text);
    const rule = (offset: number) => {
      const ly = yy + (offset / 1000) * sz;
      ops.push({ page, kind: 'line', x1: x, y1: ly, x2, y2: ly, wPt: (dm.thickness / 1000) * sz, rgb });
    };
    if (seg.underline) rule(dm.underline);
    if (seg.strike) rule(dm.strike);
  };

  // Move the cursor down by h pt; page-break if it would cross the bottom margin.
  const advance = (h: number): number => {
    if (y - h < bottomY) { page += 1; y = freshBaseline(); }
    const yy = y; y -= h; return yy;
  };

  const PAG = options.pagination;

  // Usable content height of a single page.
  const pageContentHeight = followTop - bottomY;
  // Real usable height of a FRESH page: after a break the cursor resets to
  // `followTop - ASCENT*baseSize`, so a block taller than this can't be kept whole
  // even on its own page. Using this (not pageContentHeight) as the break-before
  // threshold avoids a needless extra break for blocks in the ~ASCENT*baseSize window.
  const freshPageCapacity = pageContentHeight - ASCENT * baseSize;
  // Would a block of height h fit at the current cursor position?
  const fitsHere = (h: number): boolean => (y - h) >= bottomY;
  // Force a page break: advance to the top of a fresh page.
  const forceBreak = () => { page += 1; y = freshBaseline(); };
  // Break before the current block if it doesn't fit here but does fit on a fresh page
  // (a block taller than a fresh page must split instead — leave it alone).
  const breakBeforeIfNeeded = (h: number) => {
    if (!fitsHere(h) && h <= freshPageCapacity) forceBreak();
  };

  // Resolve an inline run to a font key for the given base set.
  const runFont = (r: Inline): string => {
    if (r.code) return F.mono;
    if (r.bold && r.italic) return F.boldItalic;
    if (r.bold) return F.bold;
    if (r.italic) return F.italic;
    return F.body;
  };

  // Emit a wrapped run-block at the current cursor, then a gap.
  const emitInlines = (inlines: Inline[], sz: number, fontOverride: ((r: Inline) => string) | null, rgb: [number, number, number], gapAfter: number, indentPt: number) => {
    const runs: WrapRun[] = (inlines.length ? inlines : [{ text: '' }]).map((r) => ({ text: r.text, fontKey: fontOverride ? fontOverride(r) : runFont(r), ...wrapStyle(r) }));
    const lines = wrapRuns(runs, curWidth() - indentPt, sz);
    for (const ln of lines) {
      const yy = advance(sz * lineH);
      for (const seg of ln.segments) drawSegment(curLeft() + indentPt + seg.xPt, yy, seg, sz, rgb);
    }
    y -= gapAfter;
  };

  const paraGap = baseSize * 0.7;
  const headingGapAfter = baseSize * 0.28; // one source for the heading's render and its orphan lookahead
  const QUOTE_INDENT = mmToPt(4); // one source for the quote's render and its orphan lookahead

  // Ordered/unordered list with nested children (indent grows per level).
  const renderListItems = (items: { inlines: Inline[]; children?: Block[] }[], ordered: boolean, level: number) => {
    const indent = mmToPt(6) * (level + 1);
    for (let i = 0; i < items.length; i++) {
      const marker = ordered ? `${i + 1}.` : '•';
      const markerRun: Inline = { text: marker + '  ' };
      const item = items[i];
      if (!item) continue;
      const runs = [markerRun, ...item.inlines];
      emitInlines(runs, baseSize, null, TEXT, baseSize * 0.25, indent - mmToPt(6));
      for (const child of (item.children || [])) {
        if (child.type === 'list') renderListItems(child.items, child.ordered, level + 1);
        else if (child.type === 'code') { const saved = boxL; boxL += indent; renderBlock(child); boxL = saved; } // the box starts where the text of the item starts
        else renderBlockIndented(child, indent, TEXT);
      }
    }
    y -= baseSize * 0.4;
  };

  // Render a single block with an extra left indent (used by lists/blockquotes).
  const renderBlockIndented = (b: Block, indentPt: number, rgb: [number, number, number]) => {
    if (b.type === 'paragraph') emitInlines(b.inlines, baseSize, null, rgb, baseSize * 0.5, indentPt);
    else if (b.type === 'image') placeImage(b, indentPt);
    else if (b.type === 'callout') renderCallout(b, indentPt);
    else renderBlock(b); // headings/etc. inside items fall back to normal rendering
  };


  // Callout (Welle 40): Kasten mit getönter Fläche, Randbalken und Typfarbe, Titelzeile mit Farbmarke, Körper als eingerückte Blockfolge. Der Kasten teilt sich über Seiten:
  // Fläche und Balken werden je Seite aus den Ausdehnungen der gezeichneten Operationen nachträglich VOR den Inhalt gesetzt (PDF malt in Stream-Reihenfolge), verschachtelte Kästen tragen
  // ihren eigenen Einzug. Das Symbol von Obsidian (ein Lucide-SVG) lässt sich mit den Core-14-Schriften nicht zeichnen; die Marke ist ein Quadrat in der Typfarbe.
  const CALLOUT_BAR = 2.2;
  const calloutPadX = mmToPt(2.5);
  const calloutPadY = mmToPt(1.6);
  // What a callout needs to start on a page: top padding, the title line and, if there is a body, its first line — one source for the page break in `renderCallout` and the heading's orphan lookahead.
  const calloutLead = (b: Extract<Block, { type: 'callout' }>): number => calloutPadY + baseSize * lineH * (b.blocks.length ? 2 : 1);
  const calloutTint = (rgb: [number, number, number]): [number, number, number] => [1 - (1 - rgb[0]) * 0.1, 1 - (1 - rgb[1]) * 0.1, 1 - (1 - rgb[2]) * 0.1];
  const opExtent = (o: DrawOp): { top: number; bot: number } => {
    if (o.kind === 'text') return { top: o.y + ASCENT * o.sizePt, bot: o.y - 0.22 * o.sizePt };
    if (o.kind === 'line') return { top: Math.max(o.y1, o.y2), bot: Math.min(o.y1, o.y2) };
    return { top: o.y + o.h, bot: o.y };
  };
  const renderCallout = (b: Extract<Block, { type: 'callout' }>, extraIndent = 0) => {
    const rgb = hexToRgb01(calloutColor(b.kind, options.callout?.colors));
    const titleRuns: Inline[] = b.title.length ? b.title : [{ text: b.kind }];
    const chip = baseSize * 0.5;
    const chipGap = mmToPt(2);
    // Titel und erste Körperzeile bleiben zusammen: passt beides hier nicht, aber auf eine frische Seite, beginnt der Kasten dort.
    breakBeforeIfNeeded(calloutLead(b));
    const savedL = boxL, savedR = boxR;
    boxL += extraIndent;
    const x0 = curLeft(), x1 = curRight();
    const before = ops.length;
    boxL += CALLOUT_BAR + calloutPadX; boxR += calloutPadX;
    y -= calloutPadY;
    emitInlines(titleRuns, baseSize, () => F.bold, rgb, baseSize * 0.25, chip + chipGap);
    const firstText = ops.slice(before).find((o): o is Extract<DrawOp, { kind: 'text' }> => o.kind === 'text');
    if (firstText) ops.push({ page: firstText.page, kind: 'rect', x: x0 + CALLOUT_BAR + calloutPadX, y: firstText.y + (0.72 * baseSize - chip) / 2, w: chip, h: chip, rgb });
    for (let i = 0; i < b.blocks.length; i++) { const inner = b.blocks[i]; if (inner) renderBlock(inner, b.blocks[i + 1]); }
    boxL = savedL; boxR = savedR;
    const byPage = new Map<number, { top: number; bot: number }>();
    for (let i = before; i < ops.length; i++) {
      const o = ops[i];
      if (!o) continue;
      const e = opExtent(o);
      const cur = byPage.get(o.page) || { top: -Infinity, bot: Infinity };
      cur.top = Math.max(cur.top, e.top); cur.bot = Math.min(cur.bot, e.bot);
      byPage.set(o.page, cur);
    }
    const under: DrawOp[] = [];
    for (const [p, r] of byPage) {
      const top = r.top + calloutPadY, bot = r.bot - calloutPadY;
      under.push({ page: p, kind: 'rect', x: x0, y: bot, w: x1 - x0, h: top - bot, rgb: calloutTint(rgb) });
      under.push({ page: p, kind: 'rect', x: x0, y: bot, w: CALLOUT_BAR, h: top - bot, rgb });
    }
    ops.splice(before, 0, ...under);
    // Der nächste Block beginnt unter der Fläche der letzten Seite, nie darin.
    const last = byPage.get(page);
    if (last) y = Math.min(y, last.bot - calloutPadY - baseSize * 0.5 - ASCENT * baseSize);
  };

  // Draw a muted vertical bar spanning the blockquote's text ops added since `fromOp`.
  const drawQuoteBars = (fromOp: number, barX: number) => {
    const byPage = new Map<number, { top: number; bot: number }>();
    for (let i = fromOp; i < ops.length; i++) {
      const o = ops[i];
      if (!o || o.kind !== 'text') continue;
      const cur = byPage.get(o.page) || { top: -Infinity, bot: Infinity };
      cur.top = Math.max(cur.top, o.y + ASCENT * o.sizePt);
      cur.bot = Math.min(cur.bot, o.y);
      byPage.set(o.page, cur);
    }
    for (const [p, r] of byPage) ops.push({ page: p, kind: 'line', x1: barX, y1: r.bot, x2: barX, y2: r.top, wPt: 1.5, rgb: MUTED });
  };

  // Hard-wrap a mono line to the content width by character count.
  const wrapMono = (line: string, sz: number, maxWidthPt: number): string[] => {
    const charW = textWidthPt(F.mono, sz, 'M'); // Courier is fixed-width
    const maxChars = Math.max(1, Math.floor(maxWidthPt / charW));
    if (line.length <= maxChars) return [line];
    const out: string[] = [];
    for (let i = 0; i < line.length; i += maxChars) out.push(line.slice(i, i + maxChars));
    return out;
  };

  // Total rendered height of a code block — mirrors the 'code' case's math exactly (no drift).
  const measureCode = (text: string): number => {
    const sz = baseSize - 1;
    const padPt = mmToPt(2);
    const innerWidth = curWidth() - 2 * padPt;
    const rawLines = text.replace(/\n$/, '').split('\n');
    let lineCount = 0;
    for (const ln of rawLines) lineCount += wrapMono(ln, sz, innerWidth).length;
    return baseSize * 0.2 + lineCount * sz * 1.35 + baseSize * 0.6;
  };

  // Compute column widths: proportional to each column's longest cell text, capped to content width.
  const columnWidths = (header: { inlines: Inline[] }[], rows: { inlines: Inline[] }[][], sz: number): number[] => {
    const cols = header.length || (rows[0] ? rows[0].length : 0);
    if (cols === 0) return [];
    const natural: number[] = new Array<number>(cols).fill(mmToPt(12));
    const measure = (cells: { inlines: Inline[] }[]) => {
      for (let c = 0; c < cols; c++) {
        const txt = inlineText((cells[c] || { inlines: [] }).inlines);
        natural[c] = Math.max(natural[c] ?? 0, textWidthPt(F.body, sz, txt) + mmToPt(4));
      }
    };
    measure(header);
    for (const r of rows) measure(r);
    const sum = natural.reduce((a, b) => a + b, 0) || 1;
    return natural.map((w) => (w / sum) * curWidth());
  };

  // Placed size of an image — single source for the renderer and the orphan lookahead, so the
  // two cannot drift apart. Returns both dimensions rather than deriving width from height
  // afterwards: a degenerate image (hPx 0) has ratio 0, and dividing by it yields NaN.
  //
  // `indentPt` is the left indent of the enclosing list item / blockquote: the image sits that far
  // right, so the available width shrinks by the same amount (it must not run over the right margin).
  const imageSizePt = (b: Extract<Block, { type: 'image' }>, indentPt = 0): { wPt: number; hPt: number } => {
    const maxW = (curWidth() - indentPt) * (options.image.maxWidthPct / 100);
    const ratio = b.hPx / Math.max(1, b.wPx);
    // A width asked for in the note wins over the natural size (also upwards, as in the browser); the text width stays the limit.
    let wPt = Math.min(maxW, mmToPt((b.widthPx || b.wPx) * 0.264583)); // px→mm at 96dpi as a natural cap
    if (!b.widthPx && wPt < mmToPt(10)) wPt = maxW; // tiny natural size → fill available width
    let hPt = wPt * ratio;
    const maxH = (topYFirst - bottomY) * 0.9;
    if (hPt > maxH) { hPt = maxH; wPt = hPt / ratio; }
    return { wPt, hPt };
  };

  // Place an image `indentPt` right of the left margin (0 at top level; the item's indent in lists and quotes).
  const placeImage = (b: Extract<Block, { type: 'image' }>, indentPt: number) => {
    const { wPt, hPt } = imageSizePt(b, indentPt); // same maths the orphan lookahead uses
    if (PAG.keepImagesTogether) breakBeforeIfNeeded(hPt + baseSize * 0.6);
    // Reserve the image height (page-break if needed) and place from the top of the slot.
    const yTop = advance(hPt + baseSize * 0.6);
    const imgBottom = yTop + ASCENT * baseSize - hPt;
    ops.push({ page, kind: 'image', data: b.data, wPx: b.wPx, hPx: b.hPx, x: curLeft() + indentPt, y: imgBottom, w: wPt, h: hPt });
  };

  // Geometry of a table — single source of truth shared by the renderer (rowHeight/drawRow), the keep-together pre-check and the heading orphan lookahead.
  const tableGeometry = (b: Extract<Block, { type: 'table' }>) => {
    const sz = baseSize - 1;
    const cols = columnWidths(b.header, b.rows, sz);
    const padPt = mmToPt(1.5);
    // Height a row would occupy — shared by drawRow (render) and total (keep-together pre-check), so the two can never drift apart.
    const rowHeight = (cells: { inlines: Inline[]; align?: 'left' | 'center' | 'right' }[], headerRow: boolean): number => {
      const wrapped = cols.map((cw, c) => {
        const cell = cells[c] || { inlines: [] };
        const runs: WrapRun[] = (cell.inlines.length ? cell.inlines : [{ text: '' }]).map((r) => ({ text: r.text, fontKey: headerRow ? F.bold : runFont(r) }));
        return wrapRuns(runs, cw - 2 * padPt, sz);
      });
      const maxLines = Math.max(1, ...wrapped.map((w) => w.length));
      return maxLines * sz * lineH + 2 * padPt;
    };
    const total = (): number => {
      let h = b.header.length ? rowHeight(b.header, true) : 0;
      for (const r of b.rows) h += rowHeight(r, false);
      return h;
    };
    return { sz, cols, padPt, rowHeight, total };
  };

  // Height of the first n wrapped lines of a block — a lookahead heuristic used to decide
  // whether a heading would be orphaned at the bottom of a page. For text-bearing blocks
  // (paragraph/heading) this wraps exactly like the renderer does.
  //
  // An image is **atomic**: it never splits, so "the first n lines of it" is meaningless. Using
  // the line proxy here stranded the heading — it fit alongside two notional text lines, then
  // the whole image moved to the next page and left the heading behind above a third of a blank
  // page (Paperize acceptance run, 2026-08-04). Its full height is the only honest measure.
  // Tables and code blocks keep the proxy on purpose: they *can* split (with header repetition),
  // so a partial fit is a real fit.
  // What a heading consumes before its follower starts — space above, its lines, the gap after it (`headingGapAfter`, the value `emitInlines` subtracts) — plus, if a
  // block follows at top level, what that follower needs to stay with it (`measureFirstLines`). `idx` is the heading's index in `doc` (undefined for nested blocks: no lookahead).
  const headingLead = (b: Extract<Block, { type: 'heading' }>, idx: number | undefined, depth: number): number => {
    const sz = baseSize * (HEADING_MUL[b.level] || 1) * hScale;
    const runs: WrapRun[] = (b.inlines.length ? b.inlines : [{ text: '' }]).map((r) => ({ text: r.text, fontKey: F.bold }));
    let h = sz * HEADING_SPACE_ABOVE_MUL + wrapRuns(runs, curWidth(), sz).length * sz * lineH + headingGapAfter;
    const follower = idx === undefined ? undefined : doc[idx + 1];
    if (PAG.headingKeepWithLines > 0 && follower) h += measureFirstLines(follower, PAG.headingKeepWithLines, idx === undefined ? undefined : idx + 1, depth + 1);
    return h;
  };

  // `indentPt`: the left indent the follower is set at (0 at top level, `QUOTE_INDENT` inside a blockquote); only an image's size depends on it.
  const measureFirstLines = (b: Block, n: number, idx?: number, depth = 0, indentPt = 0): number => {
    if (n <= 0) return 0;
    if (b.type === 'image') return imageSizePt(b, indentPt).hPt + baseSize * 0.6;
    if (b.type === 'callout') return calloutLead(b); // a callout starts only where its title and first line fit (renderCallout): the heading needs the same room, or it stays alone above it
    // A quote starts with its first inner block, set at the quote's indent: a leading image, table or code block is just as atomic there as at top level (measured 2026-11-19: the
    // heading stayed alone before a quote that opened with an image or code block). Paragraphs and lists in a quote keep the line proxy: their first line is a real line.
    if (b.type === 'blockquote' && b.blocks[0] && depth < HEADING_CHAIN_DEPTH + 1) return measureFirstLines(b.blocks[0], n, undefined, depth + 1, QUOTE_INDENT);
    // A following heading brings its own space above, its gap after it and its own follower (a chain of at most HEADING_CHAIN_DEPTH headings; deeper, the line proxy below).
    if (b.type === 'heading' && depth < HEADING_CHAIN_DEPTH) return headingLead(b, idx, depth);
    // A table or code block that fits a fresh page is atomic under keep-together: it moves whole, so the heading needs its whole height (the table case adds the
    // `baseSize * 0.2` the renderer subtracts before the check). One that does not fit splits, and the line proxy below is the honest measure.
    if (b.type === 'table' && PAG.keepTablesTogether) {
      const h = tableGeometry(b).total();
      if (h <= freshPageCapacity) return baseSize * 0.2 + h;
    }
    if (b.type === 'code' && PAG.keepCodeTogether) {
      const h = measureCode(b.text);
      if (h <= freshPageCapacity) return h;
    }
    if (b.type === 'paragraph' || b.type === 'heading') {
      const sz = b.type === 'heading' ? baseSize * (HEADING_MUL[b.level] || 1) * hScale : baseSize;
      const runs: WrapRun[] = (b.inlines.length ? b.inlines : [{ text: '' }]).map((r) => ({ text: r.text, fontKey: runFont(r) }));
      const lines = wrapRuns(runs, curWidth(), sz);
      return Math.min(n, lines.length) * sz * lineH;
    }
    return n * baseSize * lineH;
  };

  const renderBlock = (b: Block, next?: Block, idx?: number) => {
    switch (b.type) {
      case 'heading': {
        const sz = baseSize * (HEADING_MUL[b.level] || 1) * hScale;
        const spaceAbove = sz * HEADING_SPACE_ABOVE_MUL; // scales with the heading's size (groups toward following content)
        // Lookahead = exactly what the heading consumes before its follower starts (`headingLead`), plus what the follower needs to stay with it.
        if (PAG.headingKeepWithLines > 0 && next) breakBeforeIfNeeded(headingLead(b, idx, 0));
        y -= spaceAbove;
        const fromOp = ops.length;
        emitInlines(b.inlines, sz, () => F.bold, TEXT, headingGapAfter, 0);
        // Ziel der Gliederung: die erste gezeichnete Zeile der Überschrift (sie kann auf der Folgeseite stehen, wenn der Umbruch davor fiel).
        const first = ops.slice(fromOp).find((o): o is Extract<DrawOp, { kind: 'text' }> => o.kind === 'text');
        headings.push({ level: b.level, text: inlineText(b.inlines.filter((r: MarkedInline) => !r.note)), page: first ? first.page : page, y: Math.min(PAGE_H, first ? first.y + (ASCENT + 0.3) * first.sizePt : y) }); // 0.3 Schriftgrößen Luft über der Zeile, damit der Leser sie nicht an der Fensterkante zeigt
        break;
      }
      case 'paragraph':
        emitInlines(b.inlines, baseSize, null, TEXT, paraGap, 0);
        break;
      case 'list':
        renderListItems(b.items, b.ordered, 0);
        break;
      case 'blockquote': {
        const barX = curLeft() + mmToPt(1.5);
        const savedIndent = QUOTE_INDENT;
        // Render inner blocks indented; draw the quote bar afterwards for the spanned range.
        const before = ops.length;
        for (const inner of b.blocks) renderBlockIndented(inner, savedIndent, MUTED);
        // Draw a muted vertical bar on each page the quote spans.
        drawQuoteBars(before, barX);
        y -= baseSize * 0.3;
        break;
      }
      case 'callout':
        renderCallout(b);
        break;
      case 'hr': {
        const yy = advance(baseSize * lineH);
        const midY = yy + ASCENT * baseSize * 0.4;
        ops.push({ page, kind: 'line', x1: curLeft(), y1: midY, x2: curRight(), y2: midY, wPt: 0.5, rgb: RULE });
        break;
      }
      case 'code': {
        if (PAG.keepCodeTogether) breakBeforeIfNeeded(measureCode(b.text));
        const sz = baseSize - 1;
        const padPt = mmToPt(2);
        const innerWidth = curWidth() - 2 * padPt;
        const rawLines = b.text.replace(/\n$/, '').split('\n');
        const wrapped: string[] = [];
        for (const ln of rawLines) wrapped.push(...wrapMono(ln, sz, innerWidth));
        y -= baseSize * 0.2;
        for (const ln of wrapped) {
          const lineHeightPt = sz * 1.35;
          // Reserve the line, then paint the background rect behind it (before) and the text (after) — PDF paints in stream order.
          const yy = advance(lineHeightPt);
          ops.push({ page, kind: 'rect', x: curLeft(), y: yy - (lineHeightPt - ASCENT * sz), w: curWidth(), h: lineHeightPt, rgb: CODEBG });
          T(curLeft() + padPt, yy, ln, F.mono, sz, TEXT);
        }
        y -= baseSize * 0.6;
        break;
      }
      case 'table': {
        const { sz, cols, padPt, rowHeight, total: measureTable } = tableGeometry(b);
        const drawRow = (cells: { inlines: Inline[]; align?: 'left' | 'center' | 'right' }[], headerRow: boolean) => {
          // Wrap each cell, find the tallest, reserve that height, then paint cells + borders.
          const wrapped = cols.map((cw, c) => {
            const cell = cells[c] || { inlines: [] };
            const runs: WrapRun[] = (cell.inlines.length ? cell.inlines : [{ text: '' }]).map((r) => ({ text: r.text, fontKey: headerRow ? F.bold : runFont(r), ...wrapStyle(r) }));
            return wrapRuns(runs, cw - 2 * padPt, sz);
          });
          // rowH from this row's own wrap (same formula as rowHeight(); avoids a redundant re-wrap).
          const rowH = Math.max(1, ...wrapped.map((w) => w.length)) * sz * lineH + 2 * padPt;
          const yTop = advance(rowH); // baseline slot for first line region
          const rowTopY = yTop + ASCENT * sz + padPt;
          const rowBotY = rowTopY - rowH;
          let x = curLeft();
          for (let c = 0; c < cols.length; c++) {
            if (headerRow) ops.push({ page, kind: 'rect', x, y: rowBotY, w: cols[c] ?? 0, h: rowH, rgb: hexToRgb01(options.colors.codeBg) });
            // cell text lines
            const lines = wrapped[c] ?? [];
            for (let li = 0; li < lines.length; li++) {
              const ly = rowTopY - padPt - ASCENT * sz - li * sz * lineH;
              for (const seg of lines[li]?.segments ?? []) drawSegment(x + padPt + seg.xPt, ly, seg, sz, TEXT);
            }
            // vertical border
            ops.push({ page, kind: 'line', x1: x, y1: rowBotY, x2: x, y2: rowTopY, wPt: 0.4, rgb: TBORDER });
            x += cols[c] ?? 0;
          }
          // right border + horizontal borders
          ops.push({ page, kind: 'line', x1: x, y1: rowBotY, x2: x, y2: rowTopY, wPt: 0.4, rgb: TBORDER });
          ops.push({ page, kind: 'line', x1: curLeft(), y1: rowTopY, x2: x, y2: rowTopY, wPt: 0.4, rgb: TBORDER });
          ops.push({ page, kind: 'line', x1: curLeft(), y1: rowBotY, x2: x, y2: rowBotY, wPt: 0.4, rgb: TBORDER });
        };
        y -= baseSize * 0.2;
        if (PAG.keepTablesTogether) {
          const totalH = measureTable();
          if (totalH <= freshPageCapacity) breakBeforeIfNeeded(totalH);
        }
        if (b.header.length) drawRow(b.header, true);
        for (const r of b.rows) {
          // Decide the page-break explicitly and deterministically — do NOT rely on drawRow's
          // own implicit `advance` break, which would skip the header-repeat step below.
          // (Edge, accepted: if a single header+row jointly exceed a fresh page — a
          // pathologically tall header — drawRow's own advance splits inside the row without a
          // repeated header. Real tables have short headers and never hit this.)
          if (!fitsHere(rowHeight(r, false))) {
            forceBreak();
            if (PAG.repeatTableHeader && b.header.length) drawRow(b.header, true);
          }
          drawRow(r, false);
        }
        y -= baseSize * 0.6;
        break;
      }
      case 'metadata': {
        if (!b.entries.length) break;
        const sz = baseSize - 0.5;
        const keyW = mmToPt(30);
        const lineHt = sz * 1.35;
        y -= baseSize * 0.1;
        for (const e of b.entries) {
          const valLines = wrapRuns([{ text: e.value, fontKey: F.body }], curWidth() - keyW, sz);
          const lns = valLines.length ? valLines : [{ segments: [], widthPt: 0 }];
          for (let li = 0; li < lns.length; li++) {
            const yy = advance(lineHt);
            if (li === 0) T(curLeft(), yy, e.key, F.body, sz, MUTED); // key (muted) only on the first wrapped line
            for (const seg of lns[li]?.segments ?? []) T(curLeft() + keyW + seg.xPt, yy, seg.text, F.body, sz, TEXT);
          }
        }
        // hairline rule separating metadata from the body
        y -= baseSize * 0.2;
        const yy = advance(baseSize * 0.4);
        const midY = yy + ASCENT * sz * 0.5;
        ops.push({ page, kind: 'line', x1: curLeft(), y1: midY, x2: curRight(), y2: midY, wPt: 0.4, rgb: TBORDER });
        y -= baseSize * 0.5;
        break;
      }
      case 'unsupported':
        emitInlines([{ text: b.text }], baseSize, () => F.italic, MUTED, paraGap, 0);
        break;
      case 'image':
        placeImage(b, 0);
        break;
      case 'pagebreak':
        forceBreak();
        break;
      default:
        break; // other block types added in later tasks
    }
  };

  if (options.frame.title) {
    const sz = baseSize * TITLE_MUL * hScale; // largest element, but restrained
    emitInlines([{ text: options.frame.title }], sz, () => F.bold, TEXT, baseSize * 0.7, 0);
  }

  for (let i = 0; i < doc.length; i++) {
    const blk = doc[i];
    if (blk) renderBlock(blk, doc[i + 1], i);
  }

  // Randspalte: jeder Kommentar beginnt auf der Höhe seiner Stelle oder unter dem vorigen; was unten nicht mehr passt, läuft auf die nächste Seite (nötigenfalls eine neue).
  let lastPage = page;
  if (comments.length) {
    const sz = baseSize - 2;
    const lh = sz * lineH;
    const x = pageRight - columnW;
    const accent = hexToRgb01(COMMENT_ACCENT);
    let cp = 0, cy = followTop;
    for (const a of anchors.sort((p, q) => p.n - q.n)) {
      const c = comments[a.n - 1];
      if (!c) continue;
      if (a.page > cp || (a.page === cp && a.top < cy)) { cp = a.page; cy = a.top; }
      const head: WrapRun[] = [{ text: `[${a.n}] `, fontKey: F.bold, color: COMMENT_ACCENT }, ...(c.author ? [{ text: `${c.author}: `, fontKey: F.bold }] : [])];
      const lines = c.text.split('\n').flatMap((part, i) => wrapRuns([...(i === 0 ? head : []), { text: part, fontKey: F.body }], columnW, sz));
      for (const ln of lines) {
        if (cy - lh < bottomY) { cp += 1; cy = followTop; }
        for (const seg of ln.segments) ops.push({ page: cp, kind: 'text', x: x + seg.xPt, y: cy - ASCENT * sz, str: seg.text, fontKey: seg.fontKey, sizePt: sz, rgb: seg.color ? accent : TEXT });
        cy -= lh;
      }
      cy -= sz * 0.5;
      lastPage = Math.max(lastPage, cp);
    }
  }

  // Page numbers (footer, centred) — drawn after content so pageCount is known.
  if (options.frame.pageNumbers) {
    const pageCount = lastPage + 1;
    const sz = baseSize - 2;
    for (let p = 0; p < pageCount; p++) {
      const label = String(p + 1);
      const w = textWidthPt(F.body, sz, label);
      ops.push({ page: p, kind: 'text', x: (PAGE_W - w) / 2, y: bottomY - mmToPt(6), str: label, fontKey: F.body, sizePt: sz, rgb: MUTED });
    }
  }

  const hf = options.frame.runningHeaderFooter;
  if (hf) {
    const pageCount = lastPage + 1;
    const sz = baseSize - 3;
    const yPos = hf.position === 'header' ? PAGE_H - mmToPt(m.top) + mmToPt(6) : bottomY - mmToPt(11);
    for (let p = 0; p < pageCount; p++) {
      if (hf.left) ops.push({ page: p, kind: 'text', x: leftPt, y: yPos, str: hf.left, fontKey: F.body, sizePt: sz, rgb: MUTED });
      if (hf.center) { const w = textWidthPt(F.body, sz, hf.center); ops.push({ page: p, kind: 'text', x: (PAGE_W - w) / 2, y: yPos, str: hf.center, fontKey: F.body, sizePt: sz, rgb: MUTED }); }
      if (hf.right) { const w = textWidthPt(F.body, sz, hf.right); ops.push({ page: p, kind: 'text', x: pageRight - w, y: yPos, str: hf.right, fontKey: F.body, sizePt: sz, rgb: MUTED }); }
    }
  }

  return { pageCount: lastPage + 1, ops, endPage: page, endY: y, headings };
}
