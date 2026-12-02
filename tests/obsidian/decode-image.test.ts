// Bilder im Brieftext: der src geht über den Kit-Auflöser (Prozent-Kodierung, "./"), nicht roh an getFirstLinkpathDest.
import { describe, expect, it, vi } from 'vitest';

const loaded = vi.hoisted(() => [] as string[]);
vi.mock('obsidian', () => ({
  getLanguage: () => 'en', Plugin: class {}, PluginSettingTab: class {}, Setting: class {}, App: class {}, AbstractInputSuggest: class {},
  Notice: class {}, Modal: class {}, Component: class {}, MarkdownRenderer: {}, Platform: {}, normalizePath: (x: string) => x,
  TFile: class {}, TFolder: class {},
}));
vi.mock('../../src/vendor/kit/pdf/image', () => ({ imageToJpeg: async (src: string) => { loaded.push(src); return { data: new Uint8Array(), wPx: 1, hPx: 1 }; } }));

import LetterheadPlugin from '../../src/obsidian/main';
import { TFile } from 'obsidian';

function plugin() {
  const file = Object.assign(new (TFile as unknown as new () => object)(), { path: 'Anhänge/Mein Bild.png', extension: 'png' });
  const app = {
    metadataCache: { getFirstLinkpathDest: (p: string) => (p === 'Anhänge/Mein Bild.png' ? file : null) },
    vault: { getResourcePath: (f: { path: string }) => `app://x/${f.path}`, getAbstractFileByPath: () => null },
  };
  const p = new (LetterheadPlugin as unknown as new () => LetterheadPlugin)();
  (p as unknown as { app: unknown }).app = app;
  return p;
}

describe('decodeImage: Bild-Links', () => {
  it.each([
    ['Anh%C3%A4nge/Mein%20Bild.png'],
    ['./Anhänge/Mein Bild.png'],
  ])('löst %s auf', async (src) => {
    loaded.length = 0;
    expect(await plugin().decodeImage(src, null)).not.toBeNull();
    expect(loaded).toEqual(['app://x/Anhänge/Mein Bild.png']);
  });

  it('liefert null für ein fehlendes Bild', async () => {
    loaded.length = 0;
    expect(await plugin().decodeImage('fehlt.png', null)).toBeNull();
    expect(loaded).toEqual([]);
  });
});
