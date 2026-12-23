// vendored from obsidian-kit@0.164.0, src/apps/letterhead/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  Settings tab.
 *
 *  Declarative (`getSettingDefinitions`, minAppVersion 1.15.1): Obsidian draws
 *  the tab itself and never calls a `display()` beside it; a structural change
 *  redraws with `this.update()`.
 *
 *  Plain rows bind by key ↔ get/setControlValue; those two methods are
 *  OVERRIDDEN with an explicit switch, so the framework default is never
 *  relied upon. That is why the nested `sender` block is a non-issue: the
 *  control `key` (e.g. "sender.name") is a lookup token in our own code, not
 *  a storage path — whether the default resolves dotted paths is irrelevant.
 *  Rows that need bespoke UI (intro paragraphs, the frontmatter reference
 *  table, the insert/preset buttons, the CSS textarea) use `render`.
 *
 *  NOTE: a "Mobile export" dropdown used to sit under the DIN-form row,
 *  offering 'pdf' and the reference's 'print' (HTML/Quick-Look fallback).
 *  1.4.0 dropped the fallback in favour of the Degradation model, which left
 *  a dropdown with a single option that no code path reads. It stays gone;
 *  the settings KEY `mobileExport` is gone from DEFAULT_SETTINGS; loadSettings
 *  deletes a stored value (including 'print') on load.
 *
 *  This file lives in src/obsidian/, so importing 'obsidian' is allowed
 *  (check:pure only restricts src/core and src/vendor).
 * ------------------------------------------------------------------ */

import { App, Notice, Plugin, PluginSettingTab, Setting, type SettingDefinitionItem, type SettingDefinitionRender } from 'obsidian';
import { t, getLang } from '../strings';
import {
  STILE, LETTER_LABELS,
  type LetterheadSettings, type SenderSettings,
} from '../core/model';
import { PLACEHOLDERS, DEFAULT_FILENAME_TEMPLATE, FILENAME_OPTIONS } from '../core/filename';
import { normStil, normSprache } from '../core/frontmatter';
import { PRESET_STYLESHEET } from './html-engine';
import { resetToPreset, type PresetReset } from './reset-preset';
import { confirmAction } from '../../../kit-obsidian/confirm';
import { filenameTemplateSettingDefinition } from '../../../kit-obsidian/filename-template-setting';
import { outputDestinationSettingDefinitions } from '../../../kit-obsidian/output-destination-setting';
import { settingsOverviewDefinitions, installSettingsOverviewRefresh, type SettingsArea } from '../../../kit-obsidian/settings-overview';
import { refreshSettingsTab } from '../../../kit-obsidian/settings_walker';
import { exportThemeSettingStrings } from '../../../kit-obsidian/theme-export';
import { normalizePrintProfile, printSizeSettingDefinition, resolveThemeSettingStrings, themeSettingDefinitions } from '../../../kit-obsidian/theme-settings';
import type { ThemeSourceStore } from '../../../kit-obsidian/theme-source-store';
import { LETTER_THEME_FRONTMATTER, letterThemeStore } from './theme';
import { settingBodyHost } from '../../../kit-obsidian/setting-body-host';

/** What the settings tab needs from the app (`LetterheadApp`); the local interface keeps the import one-way. */
export interface LetterheadSettingTabHost {
  /** The real plugin: Obsidian builds the tab around it. */
  plugin: Plugin;
  settings: LetterheadSettings;
  saveSettings(): Promise<void>;
  insertFrontmatterTemplate(): void | Promise<void>;
}

/** Example values of the filename row: the preview of the scheme shows what an export would be called. Keys are the placeholders, values are short already (the export caps the free-text fields the same way). */
const FILENAME_SAMPLE: Readonly<Record<(typeof PLACEHOLDERS)[number], string>> = {
  note: 'First letter', date: '2026-03-05', date_long: '5.3.2026', recipient: 'Sample Company', subject: 'Offer 2026-0042', reference: 'JK-2026-07',
};

export class LetterheadSettingTab extends PluginSettingTab {
  host: LetterheadSettingTabHost;

  constructor(app: App, host: LetterheadSettingTabHost) {
    super(app, host.plugin);
    this.host = host;
    installSettingsOverviewRefresh(this, () => this.areas(), host.plugin);
  }

  /** The theme list of the tab; it is read when the tab draws and at each export, never at start. */
  private themes: ThemeSourceStore | null = null;

  private get lang(): 'en' | 'de' { return getLang() === 'de' ? 'de' : 'en'; }

  /** Theme, themes folder, print profile and custom CSS: the rows of the kit, the same in every export plugin. The CSS check of the kit warns under the field. */
  private themeRows(): SettingDefinitionRender[] {
    this.themes ??= letterThemeStore(this.app, () => this.host.settings);
    const field = (key: 'letterTheme' | 'themesFolder' | 'customCss') => ({
      value: () => this.host.settings[key],
      onChange: async (value: string) => { this.host.settings[key] = key === 'customCss' ? value : value.trim(); await this.host.saveSettings(); },
    });
    const kit = exportThemeSettingStrings(this.lang);
    return themeSettingDefinitions({
      app: this.app, store: this.themes, ownKey: LETTER_THEME_FRONTMATTER,
      theme: field('letterTheme'), folder: field('themesFolder'), customCss: field('customCss'),
      print: {
        value: () => normalizePrintProfile(this.host.settings.printProfile),
        onChange: async (value) => { this.host.settings.printProfile = value; await this.host.saveSettings(); },
      },
      strings: {
        ...kit,
        themeDesc: `${resolveThemeSettingStrings({ lang: this.lang }).themeDesc} ${t('set_theme_letter')}`,
        cssDesc: `${kit.cssDesc ?? ''} ${t('set_css_desc')}`.trim(),
      },
    });
  }

  /** The rows of the output target: the kit's two rows (target, custom folder) and the filename scheme with its preview. */
  private storageRows(): SettingDefinitionRender[] {
    const s = this.host.settings;
    return [
      ...outputDestinationSettingDefinitions({
        app: this.app, lang: this.lang, fallback: 'besideNote', desc: t('set_output_desc'),
        destination: { value: () => s.outputMode, onChange: async (value) => { s.outputMode = value; await this.host.saveSettings(); } },
        folder: { value: () => s.outputFolder || '', onChange: async (value) => { s.outputFolder = value.trim(); await this.host.saveSettings(); } },
        refresh: () => { refreshSettingsTab(this); },
      }),
      // Preview and export take the same options (FILENAME_OPTIONS), the stored scheme is never rewritten.
      filenameTemplateSettingDefinition({
        value: () => s.filenameTemplate,
        onChange: async (value) => { s.filenameTemplate = value; await this.host.saveSettings(); },
        sample: () => FILENAME_SAMPLE,
        filename: FILENAME_OPTIONS, extension: '.pdf', placeholder: DEFAULT_FILENAME_TEMPLATE,
        desc: t('set_filename_desc') + PLACEHOLDERS.map((p) => `{${p}}`).join(' '),
        lang: this.lang,
      }),
    ];
  }

  /** The areas of the page (kit `settingsOverviewDefinitions`): the letter's own areas first, then Storage, Appearance, Connection (none here) and Advanced. Called fresh on every draw, so the
   *  dynamic placeholders and descriptions (style-dependent font defaults, the language-dependent closing, the auto return address) are recomputed. */
  private areas(): SettingsArea[] {
    const s = this.host.settings;

    const stilTokens = (STILE[(normStil(s.stil) || 'sachlich') as keyof typeof STILE] || STILE.sachlich).tokens;
    const letterLabels = LETTER_LABELS[(normSprache(s.briefSprache) || 'de') as keyof typeof LETTER_LABELS] || LETTER_LABELS.de;
    const autoRuecksende = [s.sender.name, s.sender.strasse, s.sender.plzOrt].filter(Boolean).join(' · ');

    const senderFields: Array<[string, keyof SenderSettings, string]> = [
      [t('f_name'), 'name', 'Max Mustermann'],
      [t('f_company'), 'zusatz', 'Muster GmbH'],
      [t('f_street'), 'strasse', 'Musterstraße 1'],
      [t('f_city'), 'plzOrt', '12345 Musterstadt'],
      [t('f_phone'), 'telefon', '+49 30 1234567'],
      [t('f_email'), 'email', 'kontakt@example.com'],
      [t('f_web'), 'web', 'www.example.com'],
    ];

    return [
      {
        kind: 'fach', name: t('area_letter'), desc: t('area_letter_desc'),
        items: [
          { name: t('set_layout'), desc: t('set_layout_desc'),
            control: { type: 'dropdown', key: 'layout', options: { din5008: t('opt_layout_din'), modern: t('opt_layout_modern') } } },
          { name: t('set_style'), desc: t('set_style_desc'),
            control: { type: 'dropdown', key: 'stil', options: { sachlich: t('opt_style_a'), klassisch: t('opt_style_b'), technisch: t('opt_style_c') } } },
          { name: t('set_infoline'), desc: t('set_infoline_desc'),
            control: { type: 'dropdown', key: 'infozeile', options: { vollstaendig: t('opt_info_full'), nurdatum: t('opt_info_date') } } },
          { name: t('set_dinform'), desc: t('set_dinform_desc'),
            control: { type: 'dropdown', key: 'dinForm', options: { A: t('opt_dinform_a'), B: t('opt_dinform_b') } } },
          { name: t('set_letterlang'), desc: t('set_letterlang_desc'),
            control: { type: 'dropdown', key: 'briefSprache', options: { de: t('opt_lang_de'), en: t('opt_lang_en') } } },
          { name: t('set_closing'), desc: t('set_closing_desc'), control: { type: 'text', key: 'defaultGruss', placeholder: letterLabels.closing } },
        ],
      },
      {
        kind: 'fach', name: t('head_sender'), desc: t('area_sender_desc'),
        displayValue: () => s.sender.name,
        items: [
          ...senderFields.map(([name, key, ph]): SettingDefinitionItem => ({
            name, control: { type: 'text' as const, key: `sender.${key}`, placeholder: ph },
          })),
          { name: t('set_return'), desc: t('set_return_desc'),
            control: { type: 'text', key: 'returnAddressLine', placeholder: autoRuecksende || t('ph_automatic') } },
        ],
      },
      {
        kind: 'fach', name: t('head_elements'), desc: t('area_elements_desc'),
        items: [
          { name: t('set_fold'), desc: t('set_fold_desc'), control: { type: 'toggle', key: 'showFoldMarks' } },
          { name: t('set_hole'), desc: t('set_hole_desc'), control: { type: 'toggle', key: 'showHoleMark' } },
          { name: t('set_offset'), desc: t('set_offset_desc'), control: { type: 'text', key: 'printOffsetTopMm', placeholder: '0' } },
          { name: t('set_logo'), desc: t('set_logo_desc'), control: { type: 'toggle', key: 'showLogo' } },
          { name: t('set_logopath'), desc: t('set_logopath_desc'), control: { type: 'text', key: 'logoPath', placeholder: 'assets/logo.png' } },
          { name: t('set_name_with_logo'), desc: t('set_name_with_logo_desc'), control: { type: 'toggle', key: 'showNameWithLogo' } },
        ],
      },
      {
        kind: 'fach', name: t('head_fm'), desc: t('area_fm_desc'),
        items: [
          { name: t('set_insertfm'), desc: t('set_insertfm_desc'),
            render: (setting) => { setting.addButton((b) => b.setButtonText(t('btn_insertfm')).setCta().onClick(() => this.host.insertFrontmatterTemplate())); } },
          { name: '', render: (setting) => this.renderFmTable(setting) },
        ],
      },
      { kind: 'storage', items: this.storageRows() },
      {
        kind: 'appearance',
        items: [
          ...this.themeRows(),
          { name: t('set_css_reset'), desc: t('set_css_reset_desc'),
            render: (setting) => { setting.addButton((b) => b.setButtonText(t('btn_preset')).onClick(async () => { await this.resetPreset(); })); } },
          { name: t('set_font'), desc: t('set_font_desc'), control: { type: 'text', key: 'fontFamily', placeholder: stilTokens.fontFamily } },
          // Without an own size the style's size applies (the letter has no theme size); the slider shows it and resets to it.
          printSizeSettingDefinition({
            value: () => this.host.settings.fontSizePt,
            onChange: async (value) => { this.host.settings.fontSizePt = value ?? ''; await this.host.saveSettings(); },
            themeSize: () => stilTokens.fontSizePt,
            lang: this.lang,
            desc: t('set_fontsize_desc'),
            texts: { themeValue: t('set_fontsize_style'), reset: t('set_fontsize_reset') },
          }),
        ],
      },
      {
        kind: 'advanced',
        items: [
          { name: t('set_locale'), desc: t('set_locale_desc'), control: { type: 'text', key: 'locale' } },
        ],
      },
    ];
  }

  /** Single source of truth for the page: the help row and the areas (kit overview). Called fresh on every render/update. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return settingsOverviewDefinitions({ help: { repo: 'obsidian-letterhead' }, areas: this.areas(), lang: this.lang, layout: {
      tab: this,
      value: () => this.host.settings.settingsLayout,
      onChange: async (value) => {
        const before = this.host.settings.settingsLayout;
        this.host.settings.settingsLayout = value;
        try { await this.host.saveSettings(); } catch (e) { this.host.settings.settingsLayout = before; throw e; }
      },
    } });
  }

  /** Reset the custom CSS to the commented preset — after a confirm, and only after the
   *  current CSS is safe in `custom-css-backup.css` next to the plugin (Schnappschuss). */
  private async resetPreset(): Promise<void> {
    if (this.host.settings.customCss === PRESET_STYLESHEET) return;
    const ok = await confirmAction(this.app, {
      title: t('confirm_preset_title'), message: t('confirm_preset'),
      confirmLabel: t('btn_preset'), cancelLabel: t('btn_cancel'),
    });
    if (!ok) return;
    let result: PresetReset;
    try {
      result = await resetToPreset(this.app, this.host.plugin, () => this.host.settings, () => this.host.saveSettings());
    } catch (e) {
      console.error('Letterhead: the reset of the custom CSS could not be saved', e);
      new Notice(t('notice_preset_save_failed'));
      return;
    }
    if (result === 'backup-failed' || result === 'changed') {
      new Notice(t(result === 'changed' ? 'notice_preset_changed' : 'notice_preset_backup_failed'));
      return;
    }
    this.update();
    new Notice(t('notice_preset_done'));
  }

  /* --- bespoke render rows ---------------------------------------- */

  /** Frontmatter field reference — the live list of recognised `key: desc` rows. */
  private renderFmTable(setting: Setting): void {
    const el = settingBodyHost(setting);
    el.addClass('bk-settings-host');
    const table = el.createDiv({ cls: 'briefkopf-fm-table' });
    const row = (key: string, desc: string) => {
      const r = table.createDiv({ cls: 'briefkopf-fm-row' });
      r.createEl('code', { text: key });
      r.createSpan({ text: desc });
    };
    row('empfaenger', t('fm_empfaenger'));
    row('absender', t('fm_absender'));
    row('betreff', t('fm_betreff'));
    row('anrede', t('fm_anrede'));
    row('ort', t('fm_ort'));
    row('datum', t('fm_datum'));
    row('anlagen', t('fm_anlagen'));
    row('gruss', t('fm_gruss'));
    row('unterschrift', t('fm_unterschrift'));
    row('stil', t('fm_stil'));
    row('infozeile', t('fm_infozeile'));
    row('sprache', t('fm_sprache'));
    row('steuernummer, ihr_zeichen, ihr_schreiben, unser_zeichen, telefon_bezug', t('fm_refs'));
    row('info', t('fm_info'));
  }

  /* --- value binding (overrides; framework default never used) ---- */

  getControlValue(key: string): unknown {
    const s = this.host.settings;
    if (key.startsWith('sender.')) return s.sender[key.slice(7) as keyof SenderSettings] || '';
    switch (key) {
      case 'layout': return s.layout;
      case 'stil': return s.stil;
      case 'infozeile': return s.infozeile;
      case 'dinForm': return s.dinForm;
      case 'returnAddressLine': return s.returnAddressLine;
      case 'showFoldMarks': return s.showFoldMarks;
      case 'showHoleMark': return s.showHoleMark;
      // Display string: empty means "0" (no offset), same as the old text field.
      case 'printOffsetTopMm': return s.printOffsetTopMm ? String(s.printOffsetTopMm) : '';
      case 'showLogo': return s.showLogo;
      case 'logoPath': return s.logoPath;
      case 'showNameWithLogo': return s.showNameWithLogo;
      case 'fontFamily': return s.fontFamily || '';
      case 'locale': return s.locale;
      // Coerce to a valid dropdown option, like the old normSprache() call.
      case 'briefSprache': return normSprache(s.briefSprache) || 'de';
      case 'defaultGruss': return s.defaultGruss;
      default: return undefined;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const s = this.host.settings;
    if (key.startsWith('sender.')) {
      s.sender[key.slice(7) as keyof SenderSettings] = String(value);
      await this.host.saveSettings();
      return;
    }
    switch (key) {
      case 'layout': s.layout = String(value); break;
      case 'infozeile': s.infozeile = String(value); break;
      case 'dinForm': s.dinForm = String(value); break;
      case 'returnAddressLine': s.returnAddressLine = String(value); break;
      case 'showFoldMarks': s.showFoldMarks = Boolean(value); break;
      case 'showHoleMark': s.showHoleMark = Boolean(value); break;
      case 'printOffsetTopMm': {
        const n = Number(String(value).replace(',', '.'));
        s.printOffsetTopMm = isFinite(n) && n > 0 ? Math.min(n, 25) : 0;
        break;
      }
      case 'showLogo': s.showLogo = Boolean(value); break;
      case 'logoPath': s.logoPath = String(value); break;
      case 'showNameWithLogo': s.showNameWithLogo = Boolean(value); break;
      case 'fontFamily': s.fontFamily = String(value).trim(); break;
      case 'locale': s.locale = String(value) || 'de-DE'; break;
      case 'defaultGruss': s.defaultGruss = String(value); break;
      // These change other rows' placeholders or a row's visibility, so the
      // tab must re-render after saving (old code called this.display()).
      case 'stil': s.stil = String(value); await this.host.saveSettings(); this.update(); return;
      case 'briefSprache': s.briefSprache = String(value); await this.host.saveSettings(); this.update(); return;
      default: return;
    }
    await this.host.saveSettings();
  }
}
