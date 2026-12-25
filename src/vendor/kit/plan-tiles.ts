// vendored from code-kit@0.148.1, src/ts/pure/plan-tiles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Fit content onto pages: shrink it onto one page as long as its text stays readable, else scale to the smallest readable size and cut
 *  it into overlapping tiles. `contentW`/`contentH` are content units, `pageW`/`pageH`/`overlap` page units, `fontPx` the text size in the
 *  content and `minFontPx` the smallest one wanted on the page. Never enlarges.
 *
 *  Tiles come row by row, `x`/`y`/`w`/`h` in content units. Each starts one view minus the overlap after the one before; the last of a row
 *  or column ends with the content. New in code-kit (2026-12-23). Pure. */

export interface TileInput { contentW: number; contentH: number; pageW: number; pageH: number; fontPx: number; minFontPx: number; overlap: number }
export interface Tile { x: number; y: number; w: number; h: number; col: number; row: number }
export interface TilePlan { scale: number; cols: number; rows: number; tiles: Tile[] }

/** Relative slack for quotients such as `642 / 0.6`, so a rounding error never costs an extra (empty) tile. */
const SLACK = 1e-9;

function axis(content: number, view: number, overlap: number): { start: number; size: number }[] {
  if (content <= view * (1 + SLACK)) return [{ start: 0, size: content }];
  const step = view - overlap;
  const n = Math.ceil((content - overlap) / step - SLACK);
  return Array.from({ length: n }, (_, i) => ({ start: i * step, size: Math.min(view, content - i * step) }));
}

/** Throws `RangeError` for a size that is not a finite number above 0, and for an overlap that is negative, not finite or not smaller
 *  than the page. */
export function planTiles(input: TileInput): TilePlan {
  const { contentW, contentH, pageW, pageH, fontPx, minFontPx, overlap } = input;
  for (const [name, v] of Object.entries({ contentW, contentH, pageW, pageH, fontPx, minFontPx })) {
    if (!Number.isFinite(v) || v <= 0) throw new RangeError(`planTiles: ${name} must be a finite number above 0, got ${v}`);
  }
  if (!Number.isFinite(overlap) || overlap < 0 || overlap >= pageW || overlap >= pageH) {
    throw new RangeError(`planTiles: overlap must be at least 0 and smaller than the page, got ${overlap}`);
  }
  const fit = Math.min(1, pageW / contentW, pageH / contentH);
  const min = Math.min(1, minFontPx / fontPx);
  if (fit >= min * (1 - SLACK)) return { scale: fit, cols: 1, rows: 1, tiles: [{ x: 0, y: 0, w: contentW, h: contentH, col: 0, row: 0 }] };
  const xs = axis(contentW, pageW / min, overlap / min);
  const ys = axis(contentH, pageH / min, overlap / min);
  const tiles = ys.flatMap((y, row) => xs.map((x, col) => ({ x: x.start, y: y.start, w: x.size, h: y.size, col, row })));
  return { scale: min, cols: xs.length, rows: ys.length, tiles };
}
