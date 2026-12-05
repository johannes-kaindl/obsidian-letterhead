// vendored from code-kit@0.109.0, src/ts/pure/css-color.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Origin: obsidian-plugins `3d-codeblocks/src/core/shapes/parse.ts` (`HEX`, `normalizeColor`), 2026-11; the same pattern stood character for
// character in `obsidian-letterhead/src/core/model.ts` (`HEX_COLOR`) and, as a transitional copy, in `svg-studio/src/core/background.ts`.
// `hexToRgb` and `rgbToHex` (0.66.0) replace six hand-written variants in timescape, kuro-screensaver, perlin-studio (two files), svg-studio and
// obsidian-kit (`hexToRgb01`); how they differed is in `tests/css-color.test.ts`.
// `parseCssColor` and the WCAG contrast helpers (Welle 42, theme source): a theme's computed values come as `rgb()`, `rgba()`, `oklch()` and
// `color(srgb …)` (measured 2026-12-05, Obsidian 1.15.1, three themes), raw theme files also write hex, `hsl()` and names.

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Is `v` a hex colour of the form `#rgb` or `#rrggbb` (any case, no alpha, no colour name, no `rgb()`)? A guard for values that come from saved
 *  settings or user input; the string is returned unchanged by the guard, use {@link normalizeHex} for a canonical form. */
export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

/** The canonical form of a hex colour: lower case, always six digits (`#ABC` → `#aabbcc`); `null` if `v` is not a hex colour in the sense of
 *  {@link isHexColor}. */
export function normalizeHex(v: string): string | null {
  if (!isHexColor(v)) return null;
  const hex = v.slice(1).toLowerCase();
  return hex.length === 3 ? `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}` : `#${hex}`;
}

/** Red, green, blue as integers 0..255. */
export type Rgb = [number, number, number];

/** A hex colour in the sense of {@link isHexColor} (`#rgb` or `#rrggbb`, any case) as `[r, g, b]` (0..255); `#rgb` is expanded by doubling each digit
 *  (`#abc` → `#aabbcc`, as CSS does). `null` for anything else: no hash, whitespace, eight digits, a name, a non-string. The failure is a value, not
 *  a colour and not a throw: the caller knows whether black or an error is right (a contrast calculation throws, a colour field falls back). Input
 *  that a user types (trim, optional `#`) is the caller's to prepare. */
export function hexToRgb(v: string): Rgb | null {
  const hex = typeof v === "string" ? normalizeHex(v) : null;
  if (hex === null) return null;
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `[r, g, b]` as lower-case `#rrggbb`. Each channel is rounded and clamped to 0..255; a channel that is not a number (`NaN`) is 0. */
export function rgbToHex(rgb: readonly [number, number, number]): string {
  const h = (v: number): string => (Number.isNaN(v) ? 0 : Math.max(0, Math.min(255, Math.round(v)))).toString(16).padStart(2, "0");
  return `#${h(rgb[0])}${h(rgb[1])}${h(rgb[2])}`;
}

/** Red, green, blue 0..255 and alpha 0..1. */
export interface Rgba { r: number; g: number; b: number; a: number }

const NAMED: ReadonlyMap<string, string> = new Map([
  ["black", "#000000"], ["silver", "#c0c0c0"], ["gray", "#808080"], ["grey", "#808080"], ["white", "#ffffff"], ["maroon", "#800000"], ["red", "#ff0000"],
  ["purple", "#800080"], ["fuchsia", "#ff00ff"], ["magenta", "#ff00ff"], ["green", "#008000"], ["lime", "#00ff00"], ["olive", "#808000"], ["yellow", "#ffff00"],
  ["navy", "#000080"], ["blue", "#0000ff"], ["teal", "#008080"], ["aqua", "#00ffff"], ["cyan", "#00ffff"], ["orange", "#ffa500"],
]);

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A component: a number, or a percentage of `full`; `none` is 0; anything else is `NaN`. */
function component(token: string, full: number): number {
  if (token === "none") return 0;
  const percent = token.endsWith("%");
  const body = percent ? token.slice(0, -1) : token;
  if (!NUMBER.test(body)) return NaN;
  return percent ? (Number(body) / 100) * full : Number(body);
}

function hueDegrees(token: string): number {
  if (token === "none") return 0;
  const m = /^(.*?)(deg|grad|rad|turn)?$/.exec(token);
  const body = m?.[1] ?? "";
  if (!NUMBER.test(body)) return NaN;
  const factor = m?.[2] === "turn" ? 360 : m?.[2] === "rad" ? 180 / Math.PI : m?.[2] === "grad" ? 0.9 : 1;
  return (((Number(body) * factor) % 360) + 360) % 360;
}

function hslChannels(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return [f(0), f(8), f(4)];
}

const gammaEncode = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

function oklabChannels(l: number, a: number, b: number): [number, number, number] {
  const L = Math.pow(l + 0.3963377774 * a + 0.2158037573 * b, 3);
  const M = Math.pow(l - 0.1055613458 * a - 0.0638541728 * b, 3);
  const S = Math.pow(l - 0.0894841775 * a - 1.291485548 * b, 3);
  const channel = (v: number): number => gammaEncode(clamp(v, 0, 1)) * 255;
  return [channel(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S), channel(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S), channel(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)];
}

function rgbaOf(rgb: readonly [number, number, number], a: number): Rgba | null {
  if (rgb.some(Number.isNaN) || Number.isNaN(a)) return null;
  const byte = (v: number): number => Math.round(clamp(v, 0, 255));
  return { r: byte(rgb[0]), g: byte(rgb[1]), b: byte(rgb[2]), a: clamp(a, 0, 1) };
}

function functionColor(name: string, body: string): Rgba | null {
  const [main = "", slash, ...extra] = body.split("/");
  if (extra.length > 0) return null;
  const commas = main.includes(",");
  const parts = (commas ? main.split(",") : main.trim().split(/\s+/)).map((p) => p.trim());
  let space = "";
  if (name === "color") space = parts.shift() ?? "";
  let alpha: string | undefined = slash?.trim();
  if (commas && parts.length === 4 && alpha === undefined) alpha = parts.pop();
  if (parts.length !== 3) return null;
  const [x = "", y = "", z = ""] = parts;
  const a = alpha === undefined ? 1 : component(alpha, 1);
  if (name === "rgb" || name === "rgba") return rgbaOf([component(x, 255), component(y, 255), component(z, 255)], a);
  if (name === "hsl" || name === "hsla") {
    const s = component(y, 100) / 100, l = component(z, 100) / 100, h = hueDegrees(x);
    if (Number.isNaN(h) || Number.isNaN(s) || Number.isNaN(l)) return null;
    return rgbaOf(hslChannels(h, clamp(s, 0, 1), clamp(l, 0, 1)), a);
  }
  if (name === "color") return space === "srgb" ? rgbaOf([component(x, 1) * 255, component(y, 1) * 255, component(z, 1) * 255], a) : null;
  if (name === "oklab") return rgbaOf(oklabChannels(component(x, 1), component(y, 0.4), component(z, 0.4)), a);
  if (name === "oklch") {
    const l = component(x, 1), c = component(y, 0.4), h = (hueDegrees(z) * Math.PI) / 180;
    return rgbaOf(oklabChannels(l, c * Math.cos(h), c * Math.sin(h)), a);
  }
  return null;
}

/** One CSS colour as written by a browser or by a theme file: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()`, `hsl()`/`hsla()`, `oklab()`,
 *  `oklch()`, `color(srgb …)` (comma or space syntax, alpha after `/`), `transparent` and the basic colour names (plus `orange`). Channels are rounded to
 *  integers; colours outside sRGB are clipped per channel. `null` for everything else: a value with `var()` or `calc()`, `lab()`, `lch()`, other colour
 *  spaces, `currentColor`, more than one colour, a non-string. The failure is a value, not a guess. */
export function parseCssColor(value: string): Rgba | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(NAMED.get(v) ?? v)?.[1];
  if (hex !== undefined) {
    const long = hex.length <= 4 ? Array.from(hex, (c) => c + c).join("") : hex;
    const n = (at: number): number => parseInt(long.slice(at, at + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: long.length === 8 ? n(6) / 255 : 1 };
  }
  const call = /^([a-z]+)\(([^()]*)\)$/.exec(v);
  return call === null ? null : functionColor(call[1] ?? "", call[2] ?? "");
}

/** `#rrggbb` for an opaque colour, `rgba(r, g, b, a)` (alpha to three decimals) for a translucent one. */
export function formatCssColor(c: Rgba): string {
  const byte = (v: number): number => Math.round(clamp(v, 0, 255));
  return c.a >= 1 ? rgbToHex([c.r, c.g, c.b]) : `rgba(${byte(c.r)}, ${byte(c.g)}, ${byte(c.b)}, ${Math.round(clamp(c.a, 0, 1) * 1000) / 1000})`;
}

/** `top` painted onto the opaque colour `under` (source-over in sRGB, as a browser composites); the result is opaque, channels are not rounded. */
export function mixOver(top: Rgba, under: Rgba): Rgba {
  const mix = (a: number, b: number): number => a * top.a + b * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

/** WCAG 2 relative luminance of the colour's channels (alpha not looked at), 0 black to 1 white. */
export function relativeLuminance(c: Pick<Rgba, "r" | "g" | "b">): number {
  const linear = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
}

/** WCAG 2 contrast ratio (1 to 21) of `foreground` on `background`. A translucent background lies on white, a translucent foreground on that. */
export function contrastRatio(foreground: Rgba, background: Rgba): number {
  const under = mixOver(background, { r: 255, g: 255, b: 255, a: 1 });
  const a = relativeLuminance(mixOver(foreground, under)), b = relativeLuminance(under);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
