// vendored from code-kit@0.123.0, src/ts/pure/theme-paper.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// new in Welle 42 (theme source for exports, Runde C): lifted from obsidian-kit `pure/theme-paper` before its first tag (it was taken out of the letterhead app
// when paperize went the same way); no obsidian import, no vault. Consumers: obsidian-kit `obsidian/note-pdf-theme` (paperize) and the letterhead app.

import { themeRoleValues, type ThemeRole, type ThemeValues, type ThemeVariant } from "./theme-roles";
import { printTheme, type PrintMode } from "./print-profile";
import { contrastRatio, mixOver, parseCssColor, rgbToHex, type Rgba } from "./css-color";

/** Theme values for a **white sheet** the consumer paints itself (a letter, a vector PDF).
 *
 *  The light side is read; when it has no pair of ground and text, the dark side, prepared for paper (`print-profile` turns the lightness round). "As on
 *  screen" (`screen`) only holds when the light side has the pair **and** its text reaches at least 4.5:1 on white; otherwise as colour print. */

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const MIN_CONTRAST = 4.5;

function onPaper(value: string | undefined): Rgba | null {
  const c = value === undefined ? null : parseCssColor(value);
  return c === null ? null : mixOver(c, WHITE);
}

/** A colour as `#rrggbb`, laid over white; `undefined` when the value is no single colour. */
export function paperHex(value: string | undefined): string | undefined {
  const c = onPaper(value);
  return c === null ? undefined : rgbToHex([c.r, c.g, c.b]);
}

const hasPair = (values: ThemeValues, side: ThemeVariant): boolean => {
  const r = themeRoleValues(values, side);
  return onPaper(r.text) !== null && onPaper(r.background) !== null;
};

/** The roles of the theme for a white sheet (see the module head); `null`: the theme gives no colours. The values are unchecked: use them only through
 *  {@link paperHex}. */
export function themeRolesForPaper(values: ThemeValues, profile: PrintMode | "screen"): Partial<Record<ThemeRole, string>> | null {
  const side: ThemeVariant | null = hasPair(values, "light") ? "light" : hasPair(values, "dark") ? "dark" : null;
  if (side === null) return null;
  const read = themeRoleValues(values, side);
  const text = onPaper(read.text) ?? WHITE;
  const asScreen = side === "light" && profile === "screen" && contrastRatio(text, WHITE) >= MIN_CONTRAST;
  return asScreen ? read : themeRoleValues(printTheme(values, profile === "screen" ? "color" : profile, side), "light");
}
