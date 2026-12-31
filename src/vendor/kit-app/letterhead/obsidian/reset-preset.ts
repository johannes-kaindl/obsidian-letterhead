// vendored from obsidian-kit@0.174.0, src/apps/letterhead/obsidian/reset-preset.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/* "Reset custom CSS to the preset", for the button of the settings tab and for `letterhead:reset-css`: the current CSS goes to
   `custom-css-backup.css` next to the plugin first, and nothing changes when that fails. The consent is the caller's.
   The settings come as a getter: an external change (sync) replaces the settings object, and a held one would be written past. */
import type { App, Plugin } from 'obsidian';
import { pluginDir } from '../../../kit-obsidian/plugin-dir';
import { saveDataOrThrow } from '../../../kit-obsidian/save-checked';
import type { LetterheadSettings } from '../core/model';
import { PRESET_STYLESHEET } from './html-engine';

/** `changed`: the CSS was changed while its backup was written; nothing was replaced. */
export type PresetReset = 'unchanged' | 'done' | 'backup-failed' | 'changed';

/** Throws when the settings are not in the file afterwards (a write that fails raises no error in Obsidian), after putting the old CSS back. */
export async function resetToPreset(app: App, plugin: Plugin, current: () => LetterheadSettings): Promise<PresetReset> {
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
  await saveDataOrThrow(plugin, current, {
    kept: (found) => (found as { customCss?: unknown } | null)?.customCss === PRESET_STYLESHEET,
    // Only take back our own value: what was typed meanwhile stays.
    undo: () => { if (settings.customCss === PRESET_STYLESHEET) settings.customCss = css; },
  });
  return 'done';
}
