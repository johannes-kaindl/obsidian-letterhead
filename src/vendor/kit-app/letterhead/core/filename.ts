// vendored from obsidian-kit@0.145.0, src/apps/letterhead/core/filename.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  Configurable filename scheme for exported / printed letters.
 *  Pure: no obsidian import (check:pure).
 *
 *  Spec: Vault-Cockpit _SDD/2026-07-16-letterhead-output-target-design.md
 *  (§ Dateinamen-Schema). Pulled forward from 1.5.0 into 1.4.2 because the
 *  desktop print dialog proposes Obsidian's window title as the filename —
 *  see doPrint() in obsidian/html-engine.ts.
 *
 *  Modelled on obsidian-paperize's filename.ts (which names a PDF, like we
 *  do) rather than yijing-oracle's (which names a note) — spec decision A1b.
 *
 *  Since 2026-08-20 the substitution engine itself lives in the kit
 *  (`src/vendor/kit/filename-template.ts`, obsidian-kit 0.27.0): the invalid-char
 *  class, the sanitizing, the `Object.hasOwn` guard and the fallback chain are
 *  shared with yijing-oracle and paperize. What stays here is what the kit
 *  deliberately leaves to the caller (kit module header, § "Nicht im Kit"):
 *  letterhead's placeholder set, the two template constants, the migration and the
 *  per-field cap (its value is letterhead's; it acts BEFORE substitution). The cut
 *  itself (`clipText`) and the overall cap (`maxLength`) come from the kit since
 *  code-kit 0.23.0, bit-identical to the inline `clip` they replaced.
 * ------------------------------------------------------------------ */

import { buildFilename as fillTemplate, clipText, sanitizeFilename, type FilenameOptions } from '../../../kit/filename-template';
import { localDate } from '../../../kit/local-stamp';

/** Kit-side sanitizer, re-exported so callers and tests keep one import. Its
 *  `INVALID` class is byte-identical to the one that used to live here, and the
 *  kit default `onInvalid: 'replace'` is letterhead's behavior. */
export { sanitizeFilename };

/** Per-field cap for free-text placeholders. */
const FIELD_MAX = 48;
/** Overall cap; the folder path still has to fit under the 255-byte limit. */
const TOTAL_MAX = 120;

export const DEFAULT_FILENAME_TEMPLATE = '{date} {recipient}';
/** What existing installs keep, so their filenames stay bit-identical (spec A3). */
export const LEGACY_FILENAME_TEMPLATE = '{note}';

/** The list the settings UI renders. Exported so the help text is generated
 *  from the same source that substitutes — yijing's hand-maintained list had
 *  drifted from its map. */
export const PLACEHOLDERS = ['note', 'date', 'date_long', 'recipient', 'subject', 'reference'] as const;

/** The German names the placeholders had up to 1.14.x (Welle 43, settings alignment: one set of names for the filename scheme in every plugin). A stored scheme like `{datum} {empfaenger}`
 *  keeps rendering exactly as before; nothing is rewritten when it loads. */
export const PLACEHOLDER_ALIASES: Readonly<Record<string, string>> = {
  notiz: 'note', datum: 'date', datum_lang: 'date_long', empfaenger: 'recipient', betreff: 'subject', unserzeichen: 'reference',
};

/** Raw frontmatter date → `YYYY-MM-DD`, or '' if it is not a date.
 *
 *  Filenames sort lexically, so the letter's display date ("9.6.2026") sorts
 *  terribly while ISO sorts by date in any file manager. The spec originally
 *  ruled out a second date path to avoid drifting against the display date —
 *  this does not format a date, it NORMALISES the frontmatter value. The
 *  display date stays reachable as {datum_lang}. */
export function isoDate(raw: unknown): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const fromDate = (d: Date): string => (isNaN(d.getTime()) ? '' : localDate(d));

  if (raw instanceof Date) return fromDate(raw);
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s) return '';

  // Already ISO (with or without a time part) — take it verbatim, no Date round
  // trip, which would shift the day for timezones behind UTC.
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]|$)/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // German day-first form, as a hand-typed frontmatter date may carry it.
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (de) return `${de[3]}-${pad(Number(de[2]))}-${pad(Number(de[1]))}`;

  return '';
}

export interface FilenameValues {
  /** Note name without extension. */
  notiz: string;
  /** ISO date (YYYY-MM-DD) — sorts correctly in a file listing. */
  datum: string;
  /** The date as printed in the letter (locale-formatted). */
  datum_lang: string;
  /** First recipient line. */
  empfaenger: string;
  betreff: string;
  unserzeichen: string;
}

/** Which template an install starts with (spec A3). A fresh install gets the
 *  new default; an existing one keeps naming files after the note, because a
 *  silent default switch would rename files for people who never touched the
 *  setting — letterhead has been in the community directory since 2026-06-13. */
export function migrateFilenameTemplate(stored: unknown, isFreshInstall: boolean): string {
  if (typeof stored === 'string' && stored !== '') return stored;
  return isFreshInstall ? DEFAULT_FILENAME_TEMPLATE : LEGACY_FILENAME_TEMPLATE;
}

export function buildFilename(template: string, v: FilenameValues): string {
  /* A plain object literal is safe here: the kit resolves placeholders through
     Object.hasOwn, so `{toString}` & co. stay literal instead of writing the
     function source into the filename. The local Object.create(null) map that
     used to guard this is gone — the guard sits in the kit module now, one
     layer down, for all three plugins that share it. */
  const subs: Record<string, string> = {
    note: v.notiz,
    date: v.datum,
    date_long: v.datum_lang,
    // Field cap acts BEFORE substitution, which is why it cannot live in the kit.
    recipient: clipText(v.empfaenger, FIELD_MAX),
    subject: clipText(v.betreff, FIELD_MAX),
    reference: v.unserzeichen,
  };
  return fillTemplate(template, subs, FILENAME_OPTIONS);
}

/** The options of the export AND of the preview in the settings row: one object, or the preview shows something else than is written. Fallback chain: never a nameless export, `lastResort` keeps the kit from returning ''. */
export const FILENAME_OPTIONS: FilenameOptions = {
  aliases: PLACEHOLDER_ALIASES,
  fallbacks: [LEGACY_FILENAME_TEMPLATE],
  lastResort: 'Brief',
  maxLength: TOTAL_MAX,
};
