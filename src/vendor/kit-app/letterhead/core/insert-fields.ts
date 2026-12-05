// vendored from obsidian-kit@0.131.0, src/apps/letterhead/core/insert-fields.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  The fields "Insert letter frontmatter into note" adds: only those the
 *  note does not carry yet, with the keys of the letter language. A key
 *  counts as carried when the export would read it as that field (same
 *  index, same aliases), also when its value is empty: a second key would
 *  win over the written one. Pure: the palette command, the CLI and its dry
 *  run plan with this one function, only the writing differs.
 * ------------------------------------------------------------------ */

import { normFieldKey } from '../../../kit/frontmatter-field';
import { LETTER_LABELS, type LetterheadSettings } from './model';
import { ALIASES, letterFmIndex, normSprache } from './frontmatter';

export type LetterField = [key: string, value: unknown];

export function missingLetterFields(
  fm: Readonly<Record<string, unknown>>,
  settings: Pick<LetterheadSettings, 'briefSprache' | 'defaultGruss' | 'sender'>,
  today: string,
): LetterField[] {
  const lang = normSprache(settings.briefSprache) || 'de';
  const K = lang === 'en'
    ? { recipient: 'recipient', betreff: 'subject', anrede: 'salutation', ort: 'place',
        datum: 'date', anlagen: 'enclosures', gruss: 'closing', unterschrift: 'signature',
        stil: 'style', infozeile: 'layout', sprache: 'language' }
    : { recipient: 'empfaenger', betreff: 'betreff', anrede: 'anrede', ort: 'ort',
        datum: 'datum', anlagen: 'anlagen', gruss: 'gruss', unterschrift: 'unterschrift',
        stil: 'stil', infozeile: 'infozeile', sprache: 'sprache' };
  const labels = (LETTER_LABELS as Record<string, typeof LETTER_LABELS.de>)[lang] || LETTER_LABELS.de;
  const missing: LetterField[] = [];
  const idx = letterFmIndex(fm);
  const add = (key: string, value: unknown, spellings: readonly string[]): void => {
    if (!spellings.some((k) => idx[normFieldKey(k)] !== undefined)) missing.push([key, value]);
  };
  add(K.recipient, ['', '', '', ''], ALIASES.recipient);
  add(K.betreff, '', ALIASES.betreff);
  add(K.anrede, labels.salutation, ALIASES.anrede);
  add(K.ort, '', ALIASES.ort);
  add(K.datum, today, ALIASES.datum);
  add(K.anlagen, [], ALIASES.anlagen);
  add(K.gruss, settings.defaultGruss || labels.closing, ALIASES.gruss);
  add(K.unterschrift, (settings.sender && settings.sender.name) || '', ALIASES.unterschrift);
  add(K.stil, '', ALIASES.stil);
  add(K.infozeile, '', ALIASES.infozeile);
  add(K.sprache, lang, ALIASES.sprache);
  // `infoblock_<n>` also counts, although the export reads `info_<n>` only: a note that has it gets no second row.
  for (let i = 1; i <= 4; i++) add('info_' + i, '', ['info_' + i, 'infoblock_' + i]);
  return missing;
}
