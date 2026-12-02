// onload setzt die Sprache (Kit plugin-language) vor dem ersten Befehl: ohne den Aufruf blieben die Befehlsnamen Englisch.
import { describe, expect, it, vi } from 'vitest';

const names = vi.hoisted(() => [] as string[]);
vi.mock('obsidian', () => ({
  getLanguage: () => 'de-DE',
  Plugin: class {
    app = {};
    loadData = async () => ({});
    saveData = async () => {};
    addSettingTab() {}
    addRibbonIcon() {}
    addCommand(c: { name: string }) { names.push(c.name); }
  },
  PluginSettingTab: class { constructor(public app: unknown, public plugin: unknown) {} },
  Setting: class {}, App: class {}, AbstractInputSuggest: class {}, Notice: class {}, Modal: class {}, Component: class {},
  MarkdownRenderer: {}, Platform: {}, normalizePath: (x: string) => x, TFile: class {},
}));

import LetterheadPlugin from '../../src/obsidian/main';

describe('Sprache beim Laden', () => {
  it('benennt die Befehle in der Sprache der App', async () => {
    await new (LetterheadPlugin as unknown as new () => { onload(): Promise<void> })().onload();
    expect(names).toContain('Brief als PDF exportieren');
    expect(names).not.toContain('Export letter as PDF');
  });
});
