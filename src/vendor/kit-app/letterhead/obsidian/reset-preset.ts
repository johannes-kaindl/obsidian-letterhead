// vendored from obsidian-kit@0.170.0, src/apps/letterhead/obsidian/reset-preset.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* "Reset custom CSS to the preset", for the button of the settings tab and for `letterhead:reset-css`: the current CSS goes to
   `custom-css-backup.css` next to the plugin first, and nothing changes when that fails. The consent is the caller's.
   The settings come as a getter: an external change (sync) replaces the settings object, and a held one would be written past. */
import type { App, Plugin } from 'obsidian';
import { pluginDir } from '../../../kit-obsidian/plugin-dir';
import type { LetterheadSettings } from '../core/model';
import { PRESET_STYLESHEET } from './html-engine';

/** `changed`: the CSS was changed while its backup was written; nothing was replaced. */
export type PresetReset = 'unchanged' | 'done' | 'backup-failed' | 'changed';

/** Throws what `save` throws, after putting the old CSS back. */
export async function resetToPreset(app: App, plugin: Plugin, current: () => LetterheadSettings, save: () => Promise<void>): Promise<PresetReset> {
  const css = current().customCss ?? '';
  if (css === PRESET_STYLESHEET) return 'unchanged';
  // An emptied field has nothing worth saving, and writing it would replace an older backup with nothing.
  if (css.trim() !== '') {
    try {
      await app.vault.adapter.write(`${pluginDir(plugin)}/custom-css-backup.css`, css);
    } catch (e) {
      console.error('Letterhead: the backup of the custom CSS could not be written', e);
      return 'backup-failed';
    }
  }
  const settings = current();
  if ((settings.customCss ?? '') !== css) return 'changed';
  settings.customCss = PRESET_STYLESHEET;
  try {
    await save();
  } catch (e) {
    // Only take back our own value: what was typed meanwhile stays.
    if (settings.customCss === PRESET_STYLESHEET) settings.customCss = css;
    throw e;
  }
  return 'done';
}
