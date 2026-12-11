// vendored from code-kit@0.123.0, src/ts/pure/print-profile.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// new in Welle 42 (theme source for exports, building block 5 of the design "Runde C": print is its own preparation, independent of light and dark).

import { contrastRatio, formatCssColor, mixOver, parseCssColor, relativeLuminance, type Rgba } from "./css-color";
import type { ThemeValues, ThemeVariant } from "./theme-roles";

/** A theme's values for paper. `color`: white ground, light surfaces (little ink), near black text, the accent stays. `mono`: the same in greys, the signal
 *  colours as four steps of lightness (info lightest, then good, warning, error darkest).
 *
 *  **What is guaranteed**: the text colours of {@link TEXT_VARIABLES} and the signal colours reach 4.5:1 (WCAG AA) on the white ground and on every surface,
 *  `--code-normal` on `--code-background`, `--text-on-accent` on `--interactive-accent` (black or white, whichever reads better). **Every other value** that is one
 *  colour ({@link parseCssColor}) has its lightness turned round when the input ground is dark and is turned to grey in `mono`; no contrast is promised for it.
 *  Values that are no single colour (fonts, lengths, shadows, anything with `var()`) are handed on as they are: feed this computed values.
 *
 *  Variables of the guaranteed set that are missing are only added where print cannot do without them (ground, text, muted text, surfaces, border); a theme without
 *  an accent gets none invented. No I/O, the input is not changed. */
export type PrintMode = "color" | "mono";

export interface PrintValues {
  values: Map<string, string>;
  /** Variables of the guaranteed set whose value was missing or not one colour; those with a fixed paper value were set anyway, the others left as they were. */
  unreadable: string[];
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };
const MIN_CONTRAST = 4.5;
const MIN_SURFACE = 0.85;

/** Grounds with the value a missing or unreadable one gets. */
const SURFACES: readonly (readonly [string, string | null])[] = [["--background-secondary", "#f4f4f4"], ["--code-background", "#f4f4f4"], ["--background-primary-alt", null]];
const TEXT_VARIABLES: readonly (readonly [string, string | null])[] = [
  ["--text-muted", "#4d4d4d"], ["--text-faint", null], ["--text-accent", null], ["--link-color", null], ["--link-external-color", null], ["--bold-color", null],
  ["--italic-color", null], ["--blockquote-color", null], ["--h1-color", null], ["--h2-color", null], ["--h3-color", null], ["--h4-color", null], ["--h5-color", null], ["--h6-color", null],
];
const SIGNALS: readonly (readonly [string, string])[] = [["--color-blue", "#6b6b6b"], ["--color-green", "#555555"], ["--color-orange", "#3a3a3a"], ["--color-red", "#1c1c1c"]];

/** HSL lightness turned round, hue and chroma kept: every channel moves by the same amount. */
const invert = (c: Rgba): Rgba => {
  const shift = 255 - Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  return { r: c.r + shift, g: c.g + shift, b: c.b + shift, a: c.a };
};

/** The grey of the same relative luminance. */
const grey = (c: Rgba): Rgba => {
  const l = relativeLuminance(c);
  const v = Math.round((l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055) * 255);
  return { r: v, g: v, b: v, a: c.a };
};

/** `from` moved towards `to` in steps until `done` accepts the colour as it will be written (integers). Ends at `to`. */
const towards = (from: Rgba, to: Rgba, done: (c: Rgba) => boolean): Rgba => {
  const start = mixOver(from, WHITE);
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const c = { r: Math.round(start.r + (to.r - start.r) * t), g: Math.round(start.g + (to.g - start.g) * t), b: Math.round(start.b + (to.b - start.b) * t), a: 1 };
    if (done(c)) return c;
  }
  return to;
};

export function toPrintValues(input: ReadonlyMap<string, string>, mode: PrintMode): PrintValues {
  const read = (name: string): Rgba | null => { const v = input.get(name); return v === undefined ? null : parseCssColor(v); };
  const ground = read("--background-primary");
  const dark = ground !== null && relativeLuminance(mixOver(ground, WHITE)) < 0.18;
  const tone = (c: Rgba): Rgba => (mode === "mono" ? grey(c) : c);
  const turned = (c: Rgba): Rgba => tone(dark ? invert(c) : c);

  const values = new Map(input);
  const unreadable: string[] = [];
  for (const [name, v] of input) {
    const c = parseCssColor(v);
    if (c !== null) values.set(name, formatCssColor(turned(c)));
  }
  const set = (name: string, c: Rgba): void => { values.set(name, formatCssColor(c)); };
  const missing = (name: string, fallback: string | null): void => {
    unreadable.push(name);
    if (fallback !== null) values.set(name, fallback);
  };

  set("--background-primary", WHITE);
  if (ground === null) unreadable.push("--background-primary");

  const grounds: Rgba[] = [WHITE];
  for (const [name, fallback] of SURFACES) {
    const c = read(name);
    if (c === null && fallback === null) continue;
    if (c === null) missing(name, fallback);
    const surface = c === null ? parseCssColor(fallback ?? "") ?? WHITE : towards(turned(c), WHITE, (x) => relativeLuminance(x) >= MIN_SURFACE);
    set(name, surface);
    grounds.push(surface);
  }
  const readable = (c: Rgba): Rgba => towards(c, BLACK, (x) => grounds.every((g) => contrastRatio(x, g) >= MIN_CONTRAST));

  set("--text-normal", { r: 26, g: 26, b: 26, a: 1 });
  if (read("--text-normal") === null) unreadable.push("--text-normal");

  for (const [name, fallback] of TEXT_VARIABLES) {
    const c = read(name);
    if (c !== null) set(name, readable(turned(c)));
    else if (input.has(name) || fallback !== null) missing(name, fallback);
  }

  const code = read("--code-normal");
  if (code !== null) set("--code-normal", readable(turned(code)));

  for (const [name, step] of SIGNALS) {
    const c = read(name);
    if (c === null) { missing(name, mode === "mono" ? step : null); continue; }
    // the hue of the input, not turned round: a signal keeps its colour; in greys it takes its step
    set(name, readable(mode === "mono" ? parseCssColor(step) ?? BLACK : c));
  }

  const accent = read("--interactive-accent");
  if (accent === null) missing("--interactive-accent", null);
  else {
    let fill = tone(mixOver(accent, WHITE));
    const best = (x: Rgba): Rgba => (contrastRatio(WHITE, x) >= contrastRatio(BLACK, x) ? WHITE : BLACK);
    // black or white always reaches 4.58:1 or better on an opaque fill, so the accent itself never has to move
    if (mode === "mono") fill = towards(fill, BLACK, (x) => contrastRatio(WHITE, x) >= MIN_CONTRAST);
    set("--interactive-accent", fill);
    set("--text-on-accent", best(fill));
  }

  const border = read("--background-modifier-border");
  if (border === null) missing("--background-modifier-border", "#c4c4c4");
  else {
    let line = mixOver(turned(border), WHITE);
    if (relativeLuminance(line) > 0.75) line = towards(line, BLACK, (x) => relativeLuminance(x) <= 0.75);
    if (relativeLuminance(line) < 0.4) line = towards(line, WHITE, (x) => relativeLuminance(x) >= 0.4);
    set("--background-modifier-border", line);
  }

  return { values, unreadable };
}

/** A theme prepared for paper: both variants hold the print values of `from` (default `light`), so a mapping works on it unchanged. The raw theme text is not
 *  carried over, it would undo the preparation. */
export function printTheme(theme: ThemeValues, mode: PrintMode, from: ThemeVariant = "light"): ThemeValues {
  const { values } = toPrintValues(theme[from], mode);
  return { light: values, dark: new Map(values), findings: theme.findings };
}
