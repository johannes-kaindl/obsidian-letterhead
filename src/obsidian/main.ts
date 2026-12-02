// Letterhead — Einstieg. Das Plugin trägt nur Manifest, diese Verdrahtung und `styles.css`; alles andere ist die App `letterhead` im obsidian-kit (`src/apps/letterhead`), hier vendort nach `src/vendor/kit-app/letterhead/`.
import { Plugin } from 'obsidian';
import { mountLetterhead } from '../vendor/kit-app/letterhead';

export default class LetterheadPlugin extends Plugin {
  async onload(): Promise<void> {
    await mountLetterhead(this);
  }
}
