// vendored from obsidian-kit@0.145.0, src/apps/letterhead/obsidian/theme.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App } from "obsidian";
import { readExportTheme, type ExportTheme, type ExportThemeProblem } from "../../../kit-obsidian/theme-export";
import { ThemeSourceStore } from "../../../kit-obsidian/theme-source-store";
import { t } from "../strings";
import { letterThemeTokens } from "../core/letter-theme";
import type { LetterheadSettings } from "../core/model";

/** Die Theme-Quelle des Briefs (Runde C): eingebaut ist der gewählte Briefstil, dazu Themen-Ordner und Obsidian-Themes. Eine Notiz wählt mit `letter-theme`, sonst
 *  `theme`. Das Feld `settings.layout` ist das LAYOUT des Briefs, das Theme steht in `settings.letterTheme`. Das eigene CSS bleibt die Einstellung des Briefs; die Wache des Kits (`checkThemeCss`) prüft es beim Export und in den Einstellungen, `ExportTheme.custom` ist, was durchgeht.
 *  Gelesen wird nur beim Export und in den Einstellungen, nie beim Start. */

export const LETTER_THEME_KEY = "letter";
export const LETTER_THEME_FRONTMATTER = "letter-theme";

export function letterThemeStore(app: App, settings: () => LetterheadSettings): ThemeSourceStore {
  return new ThemeSourceStore({
    app,
    builtins: [{ key: LETTER_THEME_KEY, label: t("opt_theme_builtin") }],
    defaultKey: LETTER_THEME_KEY,
    aliases: { default: LETTER_THEME_KEY },
    folder: () => settings().themesFolder,
    customCss: () => settings().customCss,
    labelPrefix: "bk",
  });
}

/** Das Theme eines Briefs; `frontmatter` ist das der Notiz. „Keine Farben“ wird nur gemeldet, wenn keine Seite welche gibt: ein Brief liest eine Seite. */
export async function readLetterTheme(app: App, settings: LetterheadSettings, frontmatter: Record<string, unknown>): Promise<ExportTheme> {
  const theme = await readExportTheme(letterThemeStore(app, () => settings), { frontmatter, ownKey: LETTER_THEME_FRONTMATTER, setting: settings.letterTheme });
  const colored = letterThemeTokens(theme.values, "screen").colorText !== undefined;
  theme.problems = theme.problems.flatMap((p): ExportThemeProblem[] => (p.kind !== "no-colors" ? [p] : colored ? [] : [{ ...p, variants: ["light" as const] }]));
  return theme;
}
