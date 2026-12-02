// Frontmatter → Briefmodell: Schlüssel-Toleranz wie in docs/reference/frontmatter.md, Rumpf ohne Frontmatter-Block.
import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => ({
  getLanguage: () => 'en', Plugin: class {}, PluginSettingTab: class {}, Setting: class {}, App: class {}, AbstractInputSuggest: class {},
  Notice: class {}, Modal: class {}, Component: class {}, MarkdownRenderer: {}, Platform: {}, normalizePath: (x: string) => x,
  TFile: class {}, TFolder: class {},
}));

import LetterheadPlugin from '../../src/obsidian/main';
import { DEFAULT_SETTINGS } from '../../src/core/model';

async function resolve(frontmatter: Record<string, unknown>, content: string) {
  const p = new (LetterheadPlugin as unknown as new () => LetterheadPlugin)();
  const file = { path: 'Brief.md', extension: 'md', basename: 'Brief', parent: { path: '' } };
  const rendered: string[] = [];
  Object.assign(p as unknown as Record<string, unknown>, {
    settings: structuredClone(DEFAULT_SETTINGS),
    app: { workspace: { getActiveFile: () => file }, metadataCache: { getFileCache: () => ({ frontmatter }) }, vault: { cachedRead: async () => content } },
    renderMarkdownToHtml: async (md: string) => { rendered.push(md); return ''; },
    loadLogo: async () => '',
  });
  return { model: await p.resolveLetter(), rendered };
}

describe('resolveLetter: Frontmatter', () => {
  it.each(['betreff', 'Be.treff', 'BE_TREFF', 'Be treff'])('liest den Betreff unter dem Schlüssel „%s“', async (key) => {
    const { model } = await resolve({ [key]: 'Kündigung' }, 'Text');
    expect(model?.betreff).toBe('Kündigung');
  });

  it('findet einen zerlegt gespeicherten Umlaut im Schlüssel', async () => {
    const { model } = await resolve({ ['Empfänger']: 'Max Muster' }, 'Text');
    expect(model?.recipient).toEqual(['Max Muster']);
  });

  it('nimmt einen leeren Frontmatter-Block aus dem Brieftext und lässt eine spätere Trennlinie stehen', async () => {
    const { rendered } = await resolve({}, '---\n---\nOben\n---\nUnten');
    expect(rendered).toEqual(['Oben\n---\nUnten']);
  });
});
