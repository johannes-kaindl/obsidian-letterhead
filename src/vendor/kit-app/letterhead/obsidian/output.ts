// vendored from obsidian-kit@0.145.0, src/apps/letterhead/obsidian/output.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  PDF output — hand the finished PDF bytes to the configured target.
 *
 *  Where and how a file is written is the kit's `writeExportOutput` (four
 *  targets, folder creation, safe replace, numbering of a taken name,
 *  hidden share folder). What stays here: letterhead's stored setting
 *  values, its notices, and the share sheet after saving on mobile.
 *
 *  This file lives in src/obsidian/, so importing 'obsidian' is allowed
 *  (check:pure only restricts src/core and src/vendor).
 * ------------------------------------------------------------------ */

import { Notice, type App } from 'obsidian';
import { t, getLang } from '../strings';
import type { OutputDestination } from '../../../kit/output-target';
import { resolveExportPath, writeExportOutput, type ExportOutputOptions } from '../../../kit-obsidian/export-output';
import {
  shareFile, SHARE_EXPORT_STRINGS_DE, SHARE_EXPORT_STRINGS_EN, type ShareExportStrings,
} from '../../../kit-obsidian/share-export';

/* Hidden scratch dir for the transient share export. */
const EXPORT_DIR = '.letterhead-export';
const PDF_MIME = 'application/pdf';
const EXTENSION = '.pdf';
/* A name that sanitizing leaves empty still gets a file. */
const FALLBACK_NAME = 'Brief';

/** Kit strings per UI language, with letterhead's own failure notice. */
function shareStrings(): ShareExportStrings {
  const kit = getLang() === 'de' ? SHARE_EXPORT_STRINGS_DE : SHARE_EXPORT_STRINGS_EN;
  return { ...kit, failed: t('notice_share_failed') };
}

/** Where an exported letter goes, as stored in the settings (spec A2). */
export type OutputMode = 'nextToNote' | 'attachmentFolder' | 'customFolder' | 'share';

const DESTINATION: Record<OutputMode, OutputDestination> = {
  nextToNote: 'besideNote', attachmentFolder: 'attachmentFolder', customFolder: 'customFolder', share: 'share',
};

/** The other way: the shared output target (kit `readOutputTarget`) speaks `OutputDestination`, the export of the app still speaks `OutputMode`. */
export function modeOfDestination(destination: OutputDestination): OutputMode {
  return (Object.keys(DESTINATION) as OutputMode[]).find((mode) => DESTINATION[mode] === destination) ?? 'nextToNote';
}

/** After saving to the vault, mobile still needs the share sheet to get the PDF
 *  out of Obsidian; on desktop the file is simply there. 'share' mode shares by
 *  itself, so it must not be offered twice. */
export function shouldShareAfterSave(mode: OutputMode, isMobile: boolean): boolean {
  return isMobile && mode !== 'share';
}

export interface WritePdfOptions {
  /** File name without extension. */
  baseName: string;
  /** Folder of the note, '' for the vault root. */
  noteDir: string;
  /** Folder from the settings (customFolder mode). */
  customFolder: string;
  /** Path from `getAvailablePathForAttachment` (attachmentFolder mode only). */
  attachmentPath: string;
  isMobile?: boolean;
}

/** `path: null` for the share sheet. */
export type WritePdfResult = { ok: true; path: string | null } | { ok: false; message: string };

function exportOptions(mode: OutputMode, opts: WritePdfOptions): ExportOutputOptions {
  return {
    destination: DESTINATION[mode], baseName: opts.baseName, extension: EXTENSION, mime: PDF_MIME,
    noteDir: opts.noteDir, customFolder: opts.customFolder, attachmentPath: opts.attachmentPath,
    fallbackName: FALLBACK_NAME, ifExists: 'number', share: { dir: EXPORT_DIR, strings: shareStrings() },
  };
}

/** The path `writePdf` would take with the same options, without writing anything; `null` for the share sheet. */
export async function planPdfPath(app: App, mode: OutputMode, opts: WritePdfOptions): Promise<string | null> {
  return (await resolveExportPath(app, exportOptions(mode, opts))).path;
}

/** Writes `bytes` as a PDF and hands it to the user. A letter PDF is never overwritten silently:
 *  a taken name gets the next free number. For 'share' the PDF goes into the hidden export dir
 *  and is offered via the share sheet. */
export async function writePdf(app: App, bytes: Uint8Array, mode: OutputMode, opts: WritePdfOptions): Promise<WritePdfResult> {
  const result = await writeExportOutput(app, bytes, exportOptions(mode, opts));
  if (!result.ok) {
    console.error('Letterhead: PDF export failed', result.message);
    // In share mode the share helper has already shown the failure notice.
    if (mode !== 'share') new Notice(t('notice_share_failed'));
    return { ok: false, message: result.message };
  }
  // The share helper shows its own notices.
  if (result.destination === 'share') return { ok: true, path: null };
  new Notice(t('notice_saved') + result.path);
  // Mobile has no file manager to reveal it in — offer the share sheet.
  if (shouldShareAfterSave(mode, opts.isMobile === true)) {
    try {
      await shareFile(app, bytes, `${result.baseName}${EXTENSION}`, PDF_MIME, result.path);
    } catch (e) {
      console.error('Letterhead: share failed', e);
      new Notice(t('notice_share_failed'));
    }
  }
  return { ok: true, path: result.path };
}
