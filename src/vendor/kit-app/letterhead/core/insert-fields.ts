// vendored from obsidian-kit@0.124.0, src/apps/letterhead/core/insert-fields.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* ------------------------------------------------------------------ *
 *  The fields "Insert letter frontmatter into note" adds: only those the
 *  note does not carry yet under any of the spellings listed here, with
 *  the keys of the letter language. Pure: the palette command, the CLI and
 *  its dry run plan with this one function, only the writing differs.
 * ------------------------------------------------------------------ */

import { LETTER_LABELS, type LetterheadSettings } from './model';
import { normSprache } from './frontmatter';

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
  const add = (key: string, value: unknown, ...spellings: string[]): void => {
    if (!spellings.some((k) => fm[k] !== undefined)) missing.push([key, value]);
  };
  add(K.recipient, ['', '', '', ''], 'empfaenger', 'empfänger', 'recipient', 'an', 'to', 'adresse', 'anschrift');
  add(K.betreff, '', 'betreff', 'subject', 're');
  add(K.anrede, labels.salutation, 'anrede', 'salutation');
  add(K.ort, '', 'ort', 'place', 'stadt', 'city');
  add(K.datum, today, 'datum', 'date');
  add(K.anlagen, [], 'anlagen', 'anlage', 'attachments', 'enclosures');
  add(K.gruss, settings.defaultGruss || labels.closing, 'gruss', 'gruß', 'grussformel', 'closing', 'signoff');
  add(K.unterschrift, (settings.sender && settings.sender.name) || '', 'unterschrift', 'signatur', 'signature', 'gezeichnet');
  add(K.stil, '', 'stil', 'style', 'design', 'variante');
  add(K.infozeile, '', 'infozeile', 'layout');
  add(K.sprache, lang, 'sprache', 'language', 'lang', 'briefsprache');
  for (let i = 1; i <= 4; i++) add('info_' + i, '', 'info_' + i, 'info' + i, 'infoblock_' + i, 'info_block_' + i);
  return missing;
}
