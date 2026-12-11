// vendored from obsidian-kit@0.149.0, src/apps/letterhead/core/letter-theme.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { themeRoleValues, isSafeThemeValue, type ThemeValues } from "../../../kit/theme-roles";
import type { PrintMode } from "../../../kit/print-profile";
import { paperHex, themeRolesForPaper } from "../../../kit/theme-paper";

/** Was ein Brief aus einem Theme nimmt (Theme-Quelle, Runde C): Farben als `#rrggbb`, damit auch das Vektor-PDF sie zeichnen kann, und die Textschrift (nur HTML:
 *  das Vektor-PDF schreibt die Standardschriften). Das Papier ist weiß: gelesen wird die helle Seite (liefert sie keine Farben, die dunkle, für Papier aufbereitet). Rohes Theme-CSS gelangt nicht in den Brief. */
export interface LetterThemeTokens {
  fontFamily?: string;
  colorText?: string;
  colorMuted?: string;
  colorRule?: string;
  colorHairline?: string;
  colorLink?: string;
}

export function letterThemeTokens(values: ThemeValues | null, profile: PrintMode | "screen"): LetterThemeTokens {
  if (values === null) return {};
  const out: LetterThemeTokens = {};
  const font = themeRoleValues(values, "light").fontText ?? values.light.get("--font-text-theme")?.trim() ?? values.dark.get("--font-text-theme")?.trim();
  if (font !== undefined && isSafeThemeValue(font)) out.fontFamily = font;

  const roles = themeRolesForPaper(values, profile);
  if (roles === null) return out;
  const colors: LetterThemeTokens = {
    colorText: paperHex(roles.text),
    colorMuted: paperHex(roles.textMuted),
    colorHairline: paperHex(roles.accent ?? roles.accentText),
    colorRule: paperHex(roles.text),
    colorLink: paperHex(roles.accentText ?? roles.accent),
  };
  for (const [key, value] of Object.entries(colors) as [keyof LetterThemeTokens, string | undefined][]) if (value !== undefined) out[key] = value;
  return out;
}
