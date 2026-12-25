// vendored from obsidian-kit@0.170.0, src/apps/letterhead/obsidian/app.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  `LetterheadApp`: settings, rendering helpers, the resolve step from a
 *  note to a letter model, and the export, print and preview flows.
 *
 *  Ported from main.js.reference:727-1268 (`BriefkopfPlugin`) and moved
 *  from the plugin into the kit (wave 41); command registration lives in
 *  `../index.ts`.
 *
 *  The vector-PDF path is built for the shared kit engine:
 *    - the head is laid out by `layoutHead` (core/head-layout) as absolute
 *      ops on page 0 + a content-top hand-off;
 *    - the Markdown body is rendered by Obsidian's MarkdownRenderer into a
 *      detached DOM, converted to IR (`domToIrSync` + `resolveImages`) and
 *      laid out by `layoutBody` (core/body-ir) starting at the head's
 *      content top;
 *    - both op streams are merged into one PdfWriter (`buildPdfBytes`).
 *
 *  There is no HTML/print fallback for mobile: the kit engine degrades
 *  unsupported blocks to visible notices itself. A count of degraded blocks
 *  surfaces as a Notice.
 * ------------------------------------------------------------------ */

import { Notice, Component, MarkdownRenderer, Platform, getFrontMatterInfo, normalizePath, parseYaml, type App, type Plugin, type TFile } from 'obsidian';

import { layoutHead } from '../core/head-layout';
import { drawNoteMermaid } from '../../../kit-obsidian/note-pdf-export';
import { countDroppedChars } from '../../../kit/pdf/dropped-chars';
import { layoutBody } from '../core/body-ir';
import { domToIrSync, resolveImages } from '../../../kit/pdf/dom-to-ir';
import { extractCodeBlocks, parseCodePlaceholder } from '../../../kit/pdf/code-blocks';
import { imageToJpeg } from '../../../kit/pdf/image';
import { bytesToBase64, mimeForExtension } from '../../../kit/data-url';
import { localDate } from '../../../kit/local-stamp';
import { buildFilename, migrateFilenameTemplate, isoDate, type FilenameValues } from '../core/filename';
import { resetToPreset, type PresetReset } from './reset-preset';
import { dinGeometry, DEFAULT_SETTINGS, LETTER_LABELS, type LetterheadSettings } from '../core/model';
import { missingLetterFields } from '../core/insert-fields';
import { ALIASES, letterFmIndex, parseAbsenderLines, toLines, normStil, normInfozeile, normSprache, asText } from '../core/frontmatter';
import { getField } from '../../../kit/frontmatter-field';
import { splitFrontmatter } from '../../../kit/frontmatter';
import { withRenderedNote, RENDER_NOTE_TIMEOUT_MS, type RenderNoteFinding } from '../../../kit-obsidian/render-note';
import { realClock } from '../../../kit-obsidian/clock';
import { withTimeout } from '../../../kit/timeout';

import { PdfWriter, type PdfPage } from '../../../kit/pdf/writer';
import { mmToPt, yTopMmToPt, pageSizePt } from '../../../kit/pdf/geometry';
import type { Block, DrawOp } from '../../../kit/pdf';

import { buildLetterHtml, buildCss, buildChromiumDoc, buildStandaloneDoc, doPrint, fitLetter, LetterheadPreviewModal, PRESET_STYLESHEET } from './html-engine';
import { readLetterTheme } from './theme';
import { letterThemeTokens, type LetterThemeTokens } from '../core/letter-theme';
import { normalizePrintProfile } from '../../../kit-obsidian/theme-settings';
import { EXPORT_THEME_STRINGS_DE, EXPORT_THEME_STRINGS_EN, exportThemeProblemText, type ExportThemeProblem } from '../../../kit-obsidian/theme-export';
import { renderPdfBytes } from './pdf-route';
import { isDesktopPrintAvailable, printHtmlToPdf } from '../../../kit-obsidian/print-to-pdf';
import { inlineImages } from '../../../kit-obsidian/inline-images';
import { resolveLinkTarget } from '../../../kit-obsidian/resolve-link';
import { modeOfDestination, planPdfPath, writePdf, type OutputMode, type WritePdfOptions, type WritePdfResult } from './output';
import { readOutputTarget, type OutputTarget } from '../../../kit-obsidian/output-destination-setting';
import { peekAttachmentPath } from '../../../kit-obsidian/attachment-path';
import { errorMessage } from '../../../kit/error-message';
import type { CliRegistration } from '../../../kit-obsidian/cli-actions';
import { t, getLang } from '../strings';
import { refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import type { PluginSettingTab } from "obsidian";

/* Width of the letter body (210 mm minus the 25 mm and 20 mm margins), in CSS pixels: diagrams are sized as they print. */
const BODY_WIDTH_PX = 624;

/** What the kit renderer could not do goes to the console; the export goes on with the tree it has. */
function warnFindings(findings: readonly RenderNoteFinding[]): void {
  for (const f of findings) if (f.kind !== 'window-hidden') console.warn('Letterhead: note not fully drawn', f);
}

// DIN letters are always A4 (matches the reference PAGE_W_PT/PAGE_H_PT).
const { wPt: PAGE_W_PT, hPt: PAGE_H_PT } = pageSizePt('A4');

/** The resolved letter model — everything the HTML engine, the head/body
 *  layout passes, and the export flow need. A superset of the individual
 *  consumer shapes (LetterHtmlModel / LetterHeadModel). */
type LetterModelResolved = {
  recipient: string[];
  betreff: string;
  anrede: string;
  gruss: string;
  unterschrift: string;
  ort: string;
  datum: string;
  /** Raw frontmatter date normalised to YYYY-MM-DD, for the filename scheme. */
  datumIso: string;
  anlagen: string[];
  stil: string;
  infozeile: string;
  sprache: string;
  labels: (typeof LETTER_LABELS)['de'];
  steuernummer: string;
  ihrZeichen: string;
  ihrSchreiben: string;
  unserZeichen: string;
  telefonBezug: string;
  infoExtra: Array<[string, string]>;
  senderName: string;
  senderZusatz: string;
  senderStrasse: string;
  senderPlzOrt: string;
  senderTelefon: string;
  senderEmail: string;
  senderWeb: string;
  ruecksende: string;
  logo: string;
  // export-only extras (not part of LetterHtmlModel)
  bodyMarkdown: string;
  bodyHtml: string;
  sourcePath: string;
  sourceFile: TFile | null;
  baseName: string;
  /** What the theme of this letter gives it, its name (`null`: the letter style as it is) and what it could not give. */
  themeTokens: LetterThemeTokens;
  themeName: string | null;
  themeProblems: ExportThemeProblem[];
  /** The custom CSS of the settings as it applies to this letter: `''` when the CSS check found something it would load (the export leaves the whole sheet out, `themeProblems` says so). */
  customCss: string;
};

/** What the frontmatter of a note and the settings say about its letter, before anything is read from the text or drawn. */
export type LetterFields = Omit<LetterModelResolved, 'bodyMarkdown' | 'bodyHtml' | 'logo' | 'themeTokens' | 'themeName' | 'themeProblems' | 'customCss'>;

/** `auto`: the way of the main export command (browser PDF where there is one, else the vector PDF); `vector`: the vector PDF. */
export type ExportWay = 'auto' | 'vector';
export type PdfEngine = 'browser' | 'vector';

/** What one export did. The notices of the app are shown by the steps themselves. */
export interface LetterExport {
  saved: WritePdfResult;
  /** The engine whose bytes were saved. */
  engine: PdfEngine;
  /** Why the browser PDF failed before the vector PDF took over; `null` when it did not fail. */
  browserFailure: string | null;
  recipientMissing: boolean;
  /** A logo is switched on and could not be read; the letter has none. */
  logoMissing: boolean;
  /** Blocks of the text the vector engine could only simplify. */
  simplified: number;
  /** Zeichen, die der Standardschrift fehlen und nirgends im PDF stehen (nur Vektor-Engine). */
  droppedChars: number;
  /** The theme the letter took values from; `null`: the letter style as it is. */
  themeName: string | null;
  themeProblems: ExportThemeProblem[];
}

/** A text that is one date and nothing else: ISO with an optional time, or D.M.YYYY. */
const WHOLE_DATE = /^\s*(?:\d{4}-\d{2}-\d{2}(?:[T ]\d{1,2}:\d{2}[\d:.+Zz-]*)?|\d{1,2}\.\d{1,2}\.\d{4})\s*$/;

/** Das Plugin ohne `main.ts`: Einstellungen, Rendern, Export-Wege. Die Befehle registriert `mountLetterhead` (`../index.ts`). */
export class LetterheadApp {
  app: App;
  declare settings: LetterheadSettings;
  /** Die Einstellungsseite, gesetzt von `mountLetterhead`. */
  settingTab: PluginSettingTab | null = null;
  /** The Kit print module; replaceable so a test or the smoke driver can stand in for the <webview>. */
  desktopPrint: typeof printHtmlToPdf = printHtmlToPdf;
  fitLetter: typeof fitLetter = fitLetter;
  /** Zählt die Aufrufe des Druckdialogs: misst ein Brief noch, während der nächste schon druckt, darf er dessen Druck nicht wegräumen. */
  private printRun = 0;
  /** What the registration at the Obsidian CLI came to (`mountLetterhead`). */
  declare cli: CliRegistration;

  constructor(readonly plugin: Plugin) {
    this.app = plugin.app;
  }

  get manifest(): { dir?: string } { return this.plugin.manifest; }

  /** The active Markdown note, or `null` after saying that there is none. */
  private activeNote(): TFile | null {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== 'md') { new Notice(t('notice_open_note')); return null; }
    return file;
  }

  /* Adds the most important letter fields to the active note's frontmatter
     without touching existing values (uses Obsidian's processFrontMatter). */
  async insertFrontmatterTemplate(): Promise<void> {
    const file = this.activeNote();
    if (!file) return;
    try {
      await this.addLetterFields(file);
      new Notice(t('notice_fm_added'));
    } catch (e) {
      console.error('Letterhead: frontmatter insert failed', e);
      new Notice(t('notice_fm_failed'));
    }
  }

  /** Adds the letter fields the note lacks and names them. */
  async addLetterFields(file: TFile): Promise<string[]> {
    const today = localDate(new Date());
    let added: string[] = [];
    await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      const missing = missingLetterFields(fm, this.settings, today);
      for (const [key, value] of missing) fm[key] = value;
      added = missing.map(([key]) => key);
    });
    return added;
  }

  /** The letter fields {@link addLetterFields} would add, read from the file. Writes nothing. Throws when the frontmatter block is no
   *  list of keys and values. */
  async plannedLetterFields(file: TFile): Promise<string[]> {
    const info = getFrontMatterInfo(await this.app.vault.read(file));
    const parsed: unknown = info.exists ? (parseYaml(info.frontmatter) ?? {}) : {};
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('the frontmatter block is no list of keys and values');
    return missingLetterFields(parsed as Record<string, unknown>, this.settings, localDate(new Date())).map(([key]) => key);
  }

  async loadSettings(): Promise<void> {
    if (this.readSettings(((await this.plugin.loadData()) || {}) as Partial<LetterheadSettings> & Record<string, unknown>)) await this.plugin.saveData(this.settings);
  }

  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start, ohne zu speichern. */
  reloadSettings(stored: Record<string, unknown>): void {
    this.readSettings(stored);
    if (this.settingTab) refreshSettingsTab(this.settingTab);
  }

  /** Vorgaben und Migrationen auf das Gespeicherte; `true`, wenn eine Migration etwas umgeschrieben hat. */
  // Bewusst `mergeSettings` statt `validateSettings`: unbekannte Schlüssel (aus einer neueren Version, per Sync) bleiben erhalten, und die Migrationen lesen die Altschlüssel.
  private readSettings(data: Partial<LetterheadSettings> & Record<string, unknown>): boolean {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
    this.settings.sender = Object.assign({}, DEFAULT_SETTINGS.sender, (data.sender as object) || {});
    /* Migration <= 1.0.0: the "Bezugszeichenzeile" toggle became the
       Infozeile dropdown; font settings were always-on and now mean
       "override the style default" (old defaults => unset). */
    let migrated = false;
    /* `theme` (the layout, 'din5008' | 'modern') is called `layout` since the settings were aligned (Welle 43): the colour theme has its own key, `letterTheme`. The old value is carried over once and the old key removed. */
    const legacy = this.settings as unknown as Record<string, unknown>;
    if ('theme' in legacy) {
      if (data.layout === undefined && typeof legacy.theme === 'string' && legacy.theme !== '') this.settings.layout = legacy.theme;
      delete legacy.theme;
      migrated = true;
    }
    /* `mobileExport` (bis 1.4.0 ein Dropdown, seitdem ohne Leser) fällt weg; alte Werte werden beim Laden abgeräumt. */
    if ('mobileExport' in this.settings) { delete (this.settings as unknown as Record<string, unknown>).mobileExport; migrated = true; }
    /* Filename scheme (1.4.2, spec A3): only FRESH installs get the new
       '{datum} {empfaenger}' default. An existing install keeps naming files
       after the note — letterhead has been in the community directory since
       2026-06-13, and a silent default switch would rename files for people
       who never touched the setting. */
    const freshInstall = Object.keys(data).length === 0;
    const tpl = migrateFilenameTemplate(data.filenameTemplate, freshInstall);
    if (tpl !== this.settings.filenameTemplate) { this.settings.filenameTemplate = tpl; migrated = true; }
    /* Output target (1.5.0), same reasoning: until now every export went through
       the share/open-externally path. An existing install keeps exactly that;
       only fresh installs start with 'nextToNote'. */
    if (data.outputMode === undefined && !freshInstall) { this.settings.outputMode = 'share'; migrated = true; }
    if (data.infozeile === undefined && (data as { showBezugszeichen?: boolean }).showBezugszeichen === false) {
      this.settings.infozeile = 'nurdatum';
      migrated = true;
    }
    if (data.fontFamily === 'Helvetica, Arial, sans-serif') { this.settings.fontFamily = ''; migrated = true; }
    /* The old default 11 pt is cleared once. Since the print-size slider (Welle 43) 11 is an ordinary own
       value, so the flag keeps the clean-up from eating it on the next start. */
    if (!data.fontSizeDefaultCleared) {
      if (data.fontSizePt === 11) this.settings.fontSizePt = '';
      this.settings.fontSizeDefaultCleared = true;
      migrated = true;
    }
    if (data.defaultGruss === 'Mit freundlichen Grüßen') { this.settings.defaultGruss = ''; migrated = true; }
    /* If a design-variant file was pasted into "Eigenes CSS", adopt it as the
       built-in Stil/Infozeile and clear the field — the variants ship built in. */
    const cc = typeof this.settings.customCss === 'string' ? this.settings.customCss : '';
    if (/Briefkopf · (VARIANTE [ABC]|LAYOUT-ADD-ON)/.test(cc)) {
      const v = cc.match(/VARIANTE ([ABC])/);
      if (v && data.stil === undefined) {
        this.settings.stil = ({ A: 'sachlich', B: 'klassisch', C: 'technisch' } as const)[v[1] as 'A' | 'B' | 'C'];
      }
      if (/LAYOUT-ADD-ON/.test(cc) && data.infozeile === undefined) this.settings.infozeile = 'nurdatum';
      this.settings.customCss = '';
      migrated = true;
    }
    /* Custom CSS field: pre-fill with the inert commented preset; also
       replaces the old ACTIVE preset and the cleared field after migration. */
    if (this.settings.customCss === undefined || this.settings.customCss === '' ||
        (typeof this.settings.customCss === 'string' && this.settings.customCss.includes('Briefkopf – CSS-Preset'))) {
      if (this.settings.customCss !== PRESET_STYLESHEET) { this.settings.customCss = PRESET_STYLESHEET; migrated = true; }
    }
    return migrated;
  }

  async saveSettings(): Promise<void> { await this.plugin.saveData(this.settings); }

  /* ---- rendering helpers ---- */

  /** The note body as the browser letter draws it: Obsidian's renderer in a host in the document (kit `withRenderedNote`:
   *  Mermaid, embeds and plugin blocks are waited for). With `inline` the images travel inside the HTML, because the Kit
   *  print module draws the letter in a hidden <webview> without an app:// origin (https ones too, loaded in the main
   *  process; a failure leaves the image as it was: a broken image in the PDF, not a failed export; `onMissingImages` gets their number). A hidden window cannot
   *  draw; the browser PDF then throws, so the caller falls back to the vector PDF. */
  async renderMarkdownToHtml(markdown: string, sourcePath: string, inline = false, onMissingImages?: (count: number) => void): Promise<string> {
    return withRenderedNote(
      { app: this.app, markdown, sourcePath, widthPx: BODY_WIDTH_PX, drawWhenHidden: !inline },
      async ({ root, findings }) => {
        if (findings.some((f) => f.kind === 'window-hidden')) throw new Error('Obsidian window is hidden; the note cannot be drawn');
        warnFindings(findings);
        if (inline) {
          const images = await inlineImages(root, { onFail: (src, e) => console.warn('Letterhead: image not inlined', src, e) });
          if (images.failed.length > 0) onMissingImages?.(images.failed.length);
        }
        return root.innerHTML;
      },
    );
  }

  /** The date as the letter prints it. Only a text that says one day and nothing else is written anew, and read as the file name reads it (`isoDate`):
   *  ISO (with or without a time) and D.M.YYYY. Everything else stays as it is: `new Date()` takes the German `9.6.2026` for 6 September, rolls
   *  `31.2.` over and reads a number as a time stamp. */
  formatDate(value: unknown): string {
    let d: Date;
    if (value == null || value === '') d = new Date();
    else if (value instanceof Date) d = value;
    else {
      const day = typeof value === 'string' && WHOLE_DATE.test(value) ? isoDate(value) : '';
      if (day === '') return asText(value);
      d = new Date(`${day}T00:00:00`);
    }
    if (isNaN(d.getTime())) return asText(value);
    try { return d.toLocaleDateString(this.settings.locale || 'de-DE'); }
    catch { return d.toLocaleDateString('de-DE'); }
  }

  /** Where the date of the letter comes from: the note, today (the note names none) or the note again, but as a text that is no day of the calendar. */
  letterDateSource(file: TFile): 'note' | 'today' | 'unreadable' {
    const raw = getField(letterFmIndex(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}), ALIASES.datum);
    if (raw === undefined || raw === null || raw === '') return 'today';
    return isoDate(raw) === '' ? 'unreadable' : 'note';
  }

  /** A logo is switched on and named, but there is no file at its path (a folder is none). */
  async logoFileMissing(): Promise<boolean> {
    const p = (this.settings.logoPath || '').trim();
    return this.settings.showLogo && p !== '' && (await this.app.vault.adapter.stat(normalizePath(p)))?.type !== 'file';
  }

  /** The custom CSS back to the preset, the old one saved first (see `resetToPreset`). The caller has the consent already. */
  async resetCustomCss(): Promise<PresetReset> {
    const result = await resetToPreset(this.app, this.plugin, () => this.settings, () => this.saveSettings());
    if (result === 'done' && this.settingTab) refreshSettingsTab(this.settingTab);
    return result;
  }

  async loadLogo(): Promise<string> {
    const p = (this.settings.logoPath || '').trim();
    if (!this.settings.showLogo || !p) return '';
    try {
      const ab = await this.app.vault.adapter.readBinary(normalizePath(p));
      const ext = (p.split('.').pop() || '').toLowerCase();
      /* logoPath is free text: an extension the kit table does not know keeps the old JPEG guess. */
      const mime = mimeForExtension(ext) ?? 'image/jpeg';
      return `data:${mime};base64,${bytesToBase64(new Uint8Array(ab))}`;
    } catch {
      new Notice(t('notice_logo_failed') + p);
      return '';
    }
  }

  /* ---- resolve a note into a letter model ---- */

  async resolveLetter(): Promise<LetterModelResolved | null> {
    const file = this.activeNote();
    return file ? this.resolveNote(file) : null;
  }

  /** The complete letter of one note: its fields, its text (also drawn as HTML) and the logo. */
  async resolveNote(file: TFile): Promise<LetterModelResolved> {
    const { body } = splitFrontmatter(await this.app.vault.cachedRead(file));
    const bodyHtml = await this.renderMarkdownToHtml(body, file.path);
    const model: LetterModelResolved = { ...this.letterFields(file), logo: await this.loadLogo(), bodyMarkdown: body, bodyHtml, ...(await this.letterTheme(file)) };
    if (model.recipient.length === 0) new Notice(t('notice_no_recipient'));
    return model;
  }

  /** The theme of the letter of one note, read fresh; what it cannot give is said, one notice each. */
  private async letterTheme(file: TFile): Promise<Pick<LetterModelResolved, 'themeTokens' | 'themeName' | 'themeProblems' | 'customCss'>> {
    const theme = await readLetterTheme(this.app, this.settings, this.app.metadataCache.getFileCache(file)?.frontmatter ?? {});
    const strings = getLang() === 'de' ? EXPORT_THEME_STRINGS_DE : EXPORT_THEME_STRINGS_EN;
    for (const problem of theme.problems) new Notice(`Letterhead: ${exportThemeProblemText(strings, problem)}`);
    return {
      themeTokens: letterThemeTokens(theme.values, normalizePrintProfile(this.settings.printProfile)),
      themeName: theme.values === null ? null : theme.label,
      themeProblems: theme.problems,
      customCss: theme.custom,
    };
  }

  /** The settings as they apply to the letter of `model`: the custom CSS is what the CSS check let through (same as the theme store of the settings page reads). */
  settingsFor(model: Pick<LetterModelResolved, 'customCss'>): LetterheadSettings {
    return { ...this.settings, customCss: model.customCss };
  }

  /** The fields of the letter of one note, from Obsidian's metadata and the settings. Reads nothing else and draws nothing: the
   *  file name of an export needs no more. */
  letterFields(file: TFile): LetterFields {
    const cache = this.app.metadataCache.getFileCache(file);
    const idx = letterFmIndex(cache?.frontmatter ?? {});
    const s = this.settings;

    /* sender precedence: specific field > `absender:` list > settings profile */
    const abs = parseAbsenderLines(toLines(getField(idx, ALIASES.absender)));
    const senderName    = (getField(idx, ALIASES.sName)    as string) || abs.name    || s.sender.name;
    const senderZusatz  = (getField(idx, ALIASES.sZusatz)  as string) || abs.zusatz  || s.sender.zusatz;
    const senderStrasse = (getField(idx, ALIASES.sStrasse) as string) || abs.strasse || s.sender.strasse;
    const senderPlzOrt  = (getField(idx, ALIASES.sPlzOrt)  as string) || abs.plzOrt  || s.sender.plzOrt;
    const senderTelefon = (getField(idx, ALIASES.sTelefon) as string) || abs.telefon || s.sender.telefon;
    const senderEmail   = (getField(idx, ALIASES.sEmail)   as string) || abs.email   || s.sender.email;
    const senderWeb     = (getField(idx, ALIASES.sWeb)     as string) || abs.web     || s.sender.web;

    let ruecksende = (s.returnAddressLine || '').trim();
    if (!ruecksende) ruecksende = [senderName, senderStrasse, senderPlzOrt].filter(Boolean).join(' · ');

    const sprache = normSprache(getField(idx, ALIASES.sprache)) || normSprache(s.briefSprache) || 'de';
    const labels = (LETTER_LABELS as Record<string, typeof LETTER_LABELS.de>)[sprache] || LETTER_LABELS.de;

    /* free-form info-block rows: flat info_1..info_4 ("Label: Wert", also
       spelled infoblock_<n>, as the insert command counts them), then the
       `info:` map of label -> value. */
    const infoExtra: Array<[string, string]> = [];
    for (let i = 1; i <= 4; i++) {
      // The first spelling with a value wins: an empty `info_1` must not hide `infoblock_1`.
      const raw = ['info_' + i, 'infoblock_' + i].map((k) => getField(idx, [k])).find((v) => v !== undefined && v !== null && v !== '');
      if (raw === undefined) continue;
      const sv = raw instanceof Date ? this.formatDate(raw) : asText(raw);
      const ci = sv.indexOf(':');
      if (ci > 0) infoExtra.push([sv.slice(0, ci).trim(), sv.slice(ci + 1).trim()]);
      else infoExtra.push([labels.infoFallback, sv.trim()]);
    }
    const infoRaw = getField(idx, ALIASES.info);
    if (infoRaw && typeof infoRaw === 'object' && !Array.isArray(infoRaw)) {
      for (const k of Object.keys(infoRaw)) {
        const v = (infoRaw as Record<string, unknown>)[k];
        if (v === undefined || v === null || v === '') continue;
        infoExtra.push([k, v instanceof Date ? this.formatDate(v) : asText(v)]);
      }
    }

    const ihrSchreibenRaw = getField(idx, ALIASES.ihrSchreiben);

    return {
      recipient: toLines(getField(idx, ALIASES.recipient)),
      betreff: (getField(idx, ALIASES.betreff) as string) || '',
      anrede: (getField(idx, ALIASES.anrede) as string) || '',
      gruss: (getField(idx, ALIASES.gruss) as string) || s.defaultGruss || labels.closing,
      unterschrift: (getField(idx, ALIASES.unterschrift) as string) || senderName || '',
      ort: (getField(idx, ALIASES.ort) as string) || '',
      datum: this.formatDate(getField(idx, ALIASES.datum)),
      // Same source as `datum`; '' (no date in frontmatter) means today, matching formatDate.
      datumIso: isoDate(getField(idx, ALIASES.datum)) || isoDate(new Date()),
      anlagen: toLines(getField(idx, ALIASES.anlagen)),
      stil: normStil(getField(idx, ALIASES.stil)) || normStil(s.stil) || 'sachlich',
      infozeile: normInfozeile(getField(idx, ALIASES.infozeile)) || normInfozeile(s.infozeile) || 'vollstaendig',
      sprache,
      labels,
      steuernummer: (getField(idx, ALIASES.steuernummer) as string) || '',
      ihrZeichen: (getField(idx, ALIASES.ihrZeichen) as string) || '',
      ihrSchreiben: ihrSchreibenRaw ? this.formatDate(ihrSchreibenRaw) : '',
      unserZeichen: (getField(idx, ALIASES.unserZeichen) as string) || '',
      telefonBezug: (getField(idx, ALIASES.telefonBezug) as string) || '',
      infoExtra,
      senderName, senderZusatz, senderStrasse, senderPlzOrt,
      senderTelefon, senderEmail, senderWeb,
      ruecksende,
      sourcePath: file.path,
      sourceFile: file,
      baseName: file.basename || 'Brief',
    };
  }

  /* ---- image decode for body <img> (data: / app: / vault-relative) ---- */

  async decodeImage(src: string, sourceFile: TFile | null): Promise<{ data: Uint8Array; wPx: number; hPx: number } | null> {
    if (!src) return null;
    try {
      // Already a loadable URL — hand straight to the rasterizer. `capacitor:`
      // is iOS/Capacitor's scheme for resolved local-file image srcs (the
      // mobile counterpart to desktop's `app:`) — without it, embedded images
      // fell through to the vault-link branch below and failed to resolve on
      // iPhone (confirmed via on-device diagnosis, 2026-07-25).
      if (/^(data:|app:|capacitor:|blob:|https?:)/i.test(src)) return await imageToJpeg(src, () => createEl('canvas'), 1600);
      // Vault link or path (alias, anchor, percent encoding, "./") → resource URL.
      const found = resolveLinkTarget(this.app, src, sourceFile ? sourceFile.path : '');
      if (found.ok) return await imageToJpeg(this.app.vault.getResourcePath(found.file), () => createEl('canvas'), 1600);
      return null;
    } catch (e) {
      console.error('Letterhead: image decode failed', e);
      return null;
    }
  }

  /* ---- vector PDF: merge head pass + body pass into one writer ---- */

  async buildPdfBytes(model: LetterModelResolved, report?: { simplified: number; droppedChars: number }): Promise<Uint8Array> {
    const settings = this.settingsFor(model);

    // 1. Logo first: its drawn size places the sender name next to it (showNameWithLogo).
    //    Scaling VERBATIM from main.js.reference:1119-1130 (logoToJpeg is now imageToJpeg).
    const jp = model.logo ? await imageToJpeg(model.logo, () => createEl('canvas'), 1200) : null;
    const g = dinGeometry(settings.dinForm);
    let logoWmm = 0;
    let logoHmm = 0;
    if (jp) {
      const maxHmm = Math.max(8, g.addrTopMm - g.headTopMm - 8);
      const ratio = jp.wPx / jp.hPx;
      // Mit dem Namen daneben (showNameWithLogo) bleibt das Logo auf 14 mm Höhe, damit der Name Platz hat.
      logoHmm = Math.min(maxHmm, settings.showNameWithLogo && model.senderName ? 14 : 22);
      logoWmm = logoHmm * ratio;
      if (logoWmm > 90) { logoWmm = 90; logoHmm = logoWmm / ratio; }
    }

    // 2. Head pass — absolute ops on page 0 + the content-top hand-off.
    const head = layoutHead({ ...model, logoWidthMm: logoWmm, logoHeightMm: logoHmm }, settings);
    const headOps: DrawOp[] = head.ops.slice();

    // 3. Logo image op (page 0).
    if (model.logo) {
      if (jp) {
        const off = Number(settings.printOffsetTopMm) || 0;
        const hmm = logoHmm;
        const wmm = logoWmm;
        headOps.push({
          page: 0, kind: 'image', data: jp.data, wPx: jp.wPx, hPx: jp.hPx,
          x: mmToPt(g.marginLeftMm), y: yTopMmToPt(g.headTopMm + off + hmm, PAGE_H_PT),
          w: mmToPt(wmm), h: mmToPt(hmm),
        });
      }
    }

    // 4. Body: Markdown → detached DOM → IR → resolved images.
    // Pull fenced code out of the Markdown BEFORE rendering. MarkdownRenderer runs every
    // registered post-processor, including other plugins' — a code-block processor (e.g.
    // json-editor on ```json) replaces the <pre> with its own widget DOM, and the original
    // code would be unrecoverable from it. The HTML/print path (renderMarkdownToHtml) is
    // unaffected and must keep the widget: a browser renders it correctly.
    const { markdown, codes } = extractCodeBlocks(model.bodyMarkdown || '', 'LETTERHEADCODE');
    // Die Platzhalter fuer degradierte Formeln/Grafiken folgen der BRIEFsprache
    // (model.labels), nicht der Oberflaechensprache: sie werden gedruckt und stehen
    // neben "Anlagen"/"Enclosures". Vor Kit 0.30.0 waren sie in der puren Schicht
    // deutsch festgeschrieben; das Kit reicht sie jetzt durch, statt i18n zu
    // importieren — ein Import haette genau die Kopplung hereingeholt, gegen die
    // `check:pure` laeuft.
    const placeholders = {
      math: model.labels.phFormula, mathSource: model.labels.phFormulaSource, graphic: model.labels.phGraphic,
      image: model.labels.phImage, imageFailed: model.labels.phImageFailed,
    };
    // Detached on purpose, as in the kit's own vector way (`note-pdf-export`): in a host in the document Obsidian draws
    // Mermaid inside callouts and quotes, and the engine can only print `[graphic]` for a drawing, not the source text.
    const holder = createDiv();
    const comp = new Component();
    let bodyBlocks: Block[];
    let simplified: number;
    try {
      // `render` returns only when every embed is done: a remote image on a host that never answers must not hold the export.
      await withTimeout(MarkdownRenderer.render(this.app, markdown, holder, model.sourcePath || '', comp), RENDER_NOTE_TIMEOUT_MS, realClock);
      const ex = domToIrSync(holder, { codes, resolvePlaceholder: (t) => parseCodePlaceholder(t, 'LETTERHEADCODE'), placeholders });
      const res = await resolveImages(ex.blocks, ex.imageEls, (src) => this.decodeImage(src, model.sourceFile), placeholders);
      // Mermaid als Bild wie im Vektor-Weg des Kits; was nicht gelingt, bleibt Codekasten.
      bodyBlocks = await drawNoteMermaid(res.blocks, () => Promise.resolve());
      simplified = ex.unsupportedCount + res.unsupportedAdded;
    } finally {
      comp.unload();
    }

    // 5. Body pass — cursor hand-off starting at the head's content top.
    const body = layoutBody(model, settings, bodyBlocks, head.contentTopMm);

    // Degradation surfaces as a Notice (replaces the old HTML/print fallback).
    if (simplified > 0) new Notice(t('notice_simplified', { n: simplified }));
    if (report) report.simplified = simplified;
    const droppedChars = countDroppedChars(bodyBlocks, [...headOps.flatMap((o) => (o.kind === 'text' ? [o.str] : [])), ...body.frameTexts]);
    if (droppedChars > 0) new Notice(t('notice_dropped_chars', { n: droppedChars }));
    if (report) report.droppedChars = droppedChars;

    // 6. Merge head + body ops into one writer.
    const pageCount = Math.max(1, body.pageCount);
    const writer = new PdfWriter(PAGE_W_PT, PAGE_H_PT);
    const pages: PdfPage[] = [];
    for (let i = 0; i < pageCount; i++) pages.push(writer.addPage());
    const imgNames = new Map<Uint8Array, string>();
    for (const op of [...headOps, ...body.ops]) {
      const pg = pages[op.page] ?? pages[pages.length - 1];
      if (!pg) continue;
      if (op.kind === 'text') pg.text(op.x, op.y, op.str, op.fontKey, op.sizePt, op.rgb);
      else if (op.kind === 'line') pg.line(op.x1, op.y1, op.x2, op.y2, op.wPt, op.rgb);
      else if (op.kind === 'rect') pg.rect(op.x, op.y, op.w, op.h, op.rgb);
      else if (op.kind === 'image') {
        let n = imgNames.get(op.data);
        if (!n) { n = writer.addJpeg(op.data, op.wPx, op.hPx); imgNames.set(op.data, n); }
        pg.image(n, op.x, op.y, op.w, op.h);
      }
    }
    return writer.build();
  }

  /** Letter fields → the values the filename template can substitute. */
  filenameValues(model: LetterFields): FilenameValues {
    return {
      notiz: model.baseName || '',
      datum: model.datumIso || '',
      datum_lang: model.datum || '',
      empfaenger: (model.recipient && model.recipient[0]) || '',
      betreff: model.betreff || '',
      unserzeichen: model.unserZeichen || '',
    };
  }

  /** Filename for this letter, per the configured scheme. */
  letterFilename(model: LetterFields): string {
    return buildFilename(this.settings.filenameTemplate, this.filenameValues(model));
  }

  /** The output target that applies: the shared value of the Settings Assistant before the own one (kit `readOutputTarget`); the stored `outputMode` may still carry an old name (`nextToNote`). */
  outputTarget(): OutputTarget {
    return readOutputTarget(this.app, { destination: this.settings.outputMode, folder: this.settings.outputFolder || '' }, 'besideNote');
  }

  /** The configured output target. */
  outputMode(): OutputMode {
    return modeOfDestination(this.outputTarget().destination);
  }

  private outputOptions(model: LetterFields, attachmentPath: string): WritePdfOptions {
    return {
      baseName: this.letterFilename(model),
      noteDir: model.sourceFile && model.sourceFile.parent ? model.sourceFile.parent.path : '',
      customFolder: normalizePath(this.outputTarget().folder), attachmentPath, isMobile: Platform.isMobile,
    };
  }

  /** The path an export of this letter would write, without writing and without creating a folder. `null` when it cannot be said:
   *  the target is the share sheet, or the attachment path is not to be had without Obsidian creating the folder. */
  async plannedPdfPath(model: LetterFields): Promise<string | null> {
    const mode = this.outputMode();
    let attachmentPath = '';
    if (mode === 'attachmentFolder') {
      const peeked = await peekAttachmentPath(this.app, `${this.letterFilename(model)}.pdf`, model.sourcePath);
      if (peeked === null) return null;
      attachmentPath = peeked;
    }
    return planPdfPath(this.app, mode, this.outputOptions(model, attachmentPath));
  }

  /** Hands finished PDF bytes to the configured output target (and, on mobile, to the share sheet). */
  async savePdf(model: LetterFields, bytes: Uint8Array): Promise<WritePdfResult> {
    const mode = this.outputMode();
    const attachmentPath = mode === 'attachmentFolder'
      ? await this.app.fileManager.getAvailablePathForAttachment(`${this.letterFilename(model)}.pdf`, model.sourcePath)
      : '';
    return writePdf(this.app, bytes, mode, this.outputOptions(model, attachmentPath));
  }

  /** Is there a browser PDF on this device (the way "Export letter as PDF" takes first)? */
  browserPdfAvailable(): boolean {
    return Platform.isDesktopApp && isDesktopPrintAvailable();
  }

  /** Resolves, draws and saves the letter of one note: what both export commands and both export actions at the CLI run. */
  async exportNote(file: TFile, way: ExportWay): Promise<LetterExport> {
    const m = await this.resolveNote(file);
    const report = { simplified: 0, droppedChars: 0 };
    let engine: PdfEngine = 'vector';
    let browserFailure: string | null = null;
    const vector = (): Promise<Uint8Array> => this.buildPdfBytes(m, report);
    const chromium = async (): Promise<Uint8Array> => {
      try {
        let missingImages = 0;
        let tooWide = false;
        const bytes = await this.buildChromiumPdfBytes(m, (count) => { missingImages = count; }, () => { tooWide = true; });
        engine = 'browser';
        if (tooWide) new Notice(t('notice_too_wide'));
        if (missingImages > 0) new Notice(t('notice_missing_images', { n: missingImages }));
        return bytes;
      } catch (e) {
        browserFailure = errorMessage(e);
        throw e;
      }
    };
    const bytes = way === 'vector' ? await vector() : await renderPdfBytes({ chromium: this.browserPdfAvailable() ? chromium : null, vector });
    const saved = await this.savePdf(m, bytes);
    return {
      saved, engine, browserFailure,
      recipientMissing: m.recipient.length === 0,
      logoMissing: this.settings.showLogo && (this.settings.logoPath || '').trim() !== '' && m.logo === '',
      simplified: report.simplified,
      droppedChars: report.droppedChars,
      themeName: m.themeName,
      themeProblems: m.themeProblems,
    };
  }

  /** The letter as the print dialog would draw it, printed to PDF by the Kit print module (desktop only). */
  async buildChromiumPdfBytes(model: LetterModelResolved, onMissingImages?: (count: number) => void, onTooWide?: () => void): Promise<Uint8Array> {
    const bodyHtml = await this.renderMarkdownToHtml(model.bodyMarkdown, model.sourcePath, true, onMissingImages);
    const settings = this.settingsFor(model);
    const css = buildCss(settings, model.stil, model.themeTokens);
    const letter = await this.fitLetter(buildLetterHtml(model, settings, bodyHtml), css, buildChromiumDoc);
    if (letter.tooWide) onTooWide?.();
    return this.desktopPrint(activeDocument, buildChromiumDoc(letter.html, css), { pageSize: 'A4', printBackground: true });
  }

  /* ---- export commands ---- */

  /* Main command: picks the way itself. Desktop prints the HTML letter to a PDF file through the
     Kit print module (no dialog, Custom CSS applies), mobile builds the vector PDF; if the print
     module fails the vector PDF takes over with a notice. */
  async exportLetter(): Promise<void> {
    const file = this.activeNote();
    if (file) await this.exportNote(file, 'auto');
  }

  /* Explicit vector PDF — both platforms, fixed DIN layout (Custom CSS only as --bk-* values). */
  async exportLetterPdf(): Promise<void> {
    const file = this.activeNote();
    if (file) await this.exportNote(file, 'vector');
  }

  /* Paper printing: the OS print dialog (desktop only; guarded in the command's checkCallback). */
  async printLetter(): Promise<void> {
    if (!Platform.isDesktopApp) return;
    const m = await this.resolveLetter();
    if (!m) return;
    const run = ++this.printRun;
    /* The third argument is the filename the OS print dialog proposes: it
       takes the TOP-LEVEL window title, not the printed document's <title>
       (verified on macOS 26.5 / Electron with 1.4.1, which offered
       "<note> - <vault> - Obsidian <version>.pdf"). doPrint swaps it in and
       restores it on cleanup. */
    const settings = this.settingsFor(m);
    const css = buildCss(settings, m.stil, m.themeTokens);
    const letter = await this.fitLetter(buildLetterHtml(m, settings, m.bodyHtml), css, buildStandaloneDoc);
    if (run !== this.printRun) return;
    if (letter.tooWide) new Notice(t('notice_too_wide'));
    doPrint(letter.html, css, this.letterFilename(m));
  }

  /* ---- on-screen preview ---- */

  async previewLetter(): Promise<void> {
    const m = await this.resolveLetter();
    if (!m) return;
    const settings = this.settingsFor(m);
    const css = buildCss(settings, m.stil, m.themeTokens);
    const letter = await this.fitLetter(buildLetterHtml(m, settings, m.bodyHtml), css, buildStandaloneDoc);
    if (letter.tooWide) new Notice(t('notice_too_wide'));
    new LetterheadPreviewModal(this.app, this, letter.html, css).open();
  }
}
