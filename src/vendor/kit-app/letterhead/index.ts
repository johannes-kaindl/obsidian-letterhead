// vendored from obsidian-kit@0.174.0, src/apps/letterhead/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Letterhead als App im Kit (Welle 41, Umzug obsidian-letterhead): der Einstieg `mountLetterhead(plugin)`. Das Plugin trägt nur noch Manifest, `main.ts` (`extends Plugin`, ruft `mountLetterhead`), `styles.css` (Kopie von
// `LETTERHEAD_CSS`) und Doku; alles andere liegt hier und wird per `tools/kit-sync` nach `src/vendor/kit-app/letterhead/` vendort. Kein Export über das Haupt-Barrel (eine App gehört einem Plugin).
//
// `mountLetterhead` registriert die Texte und die Sprache, lädt die Einstellungen, legt Settings-Tab, Ribbon-Knopf und Befehle an und meldet die Aktionen am Obsidian-CLI an (`obsidian/cli.ts`, Ergebnis an `app.cli`). Die Naht für Treiber (GUI-Smoke, Aufnahmen) bleibt, wie sie am Plugin war:
// `plugin.settings`, `plugin.desktopPrint` (setzbar), `plugin.saveSettings()`.
import { Platform, type Plugin } from "obsidian";
import { t } from "../../kit/i18n";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { watchOutputTarget } from "../../kit-obsidian/output-destination-setting";
import { refreshSettingsTab } from "../../kit-obsidian/settings_walker";
import { LETTERHEAD_STRINGS_DE, LETTERHEAD_STRINGS_EN, START_OVER } from "./strings";
import { LetterheadApp } from "./obsidian/app";
import { LetterheadSettingTab } from "./obsidian/settings-tab";
import { registerLetterheadCli } from "./obsidian/cli";
import type { LetterheadSettings } from "./core/model";
import type { printHtmlToPdf } from "../../kit-obsidian/print-to-pdf";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";

/** Was `mountLetterhead` am Plugin-Objekt bereitstellt (die Naht für Treiber und Tests). */
export interface LetterheadSeam {
  settings: LetterheadSettings;
  desktopPrint: typeof printHtmlToPdf;
  saveSettings(): Promise<void>;
}

export async function mountLetterhead(plugin: Plugin): Promise<LetterheadApp> {
  const app = new LetterheadApp(plugin);
  // Die Sprache vor jedem sichtbaren Text: Obsidian liest Befehlsnamen nur beim Registrieren.
  initPluginLanguage({ strings: { en: LETTERHEAD_STRINGS_EN, de: LETTERHEAD_STRINGS_DE } });
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => app.settings, (data) => { app.reloadSettings(data); }, { startOver: START_OVER });
  await external.start(async () => {
    await app.loadSettings();
    Object.defineProperties(plugin, {
      settings: { get: () => app.settings, set: (v: LetterheadSettings) => { app.settings = v; }, configurable: true },
      desktopPrint: { get: () => app.desktopPrint, set: (v: typeof printHtmlToPdf) => { app.desktopPrint = v; }, configurable: true },
      saveSettings: { value: () => app.saveSettings(), configurable: true },
    });
    const tab = new LetterheadSettingTab(plugin.app, app);
    plugin.addSettingTab(tab);
    app.settingTab = tab;
    // The shared output target (Settings Assistant) can change while the tab is open: the rows show the value that applies.
    watchOutputTarget(plugin.app, plugin, () => { refreshSettingsTab(tab); });

    plugin.addRibbonIcon("mail", t("cmd_export"), () => { void app.exportLetter(); });
    plugin.addCommand({ id: "export-letter", name: t("cmd_export"), callback: () => { void app.exportLetter(); } });
    plugin.addCommand({ id: "export-letter-pdf", name: t("cmd_export_pdf"), callback: () => { void app.exportLetterPdf(); } });
    /* Paper printing needs the OS dialog, which only the desktop app has: no command on mobile. */
    plugin.addCommand({
      id: "print-letter", name: t("cmd_print"),
      checkCallback: (checking: boolean) => {
        if (!Platform.isDesktopApp) return false;
        if (!checking) void app.printLetter();
        return true;
      },
    });
    plugin.addCommand({ id: "open-preview", name: t("cmd_preview"), callback: () => { void app.previewLetter(); } });
    plugin.addCommand({ id: "insert-frontmatter", name: t("cmd_insert_fm"), callback: () => { void app.insertFrontmatterTemplate(); } });
    app.cli = registerLetterheadCli(plugin, app);
  });
  return app;
}

export { LETTERHEAD_STRINGS_EN, LETTERHEAD_STRINGS_DE } from "./strings";
export { DEFAULT_SETTINGS, type LetterheadSettings, type SenderSettings } from "./core/model";
