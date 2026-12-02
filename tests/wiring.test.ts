// Verdrahtungstest: Letterhead ist ein Plugin ohne eigenen Code. main.ts ruft die vendorte App; styles.css ist die Kopie der Kit-Konstante.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const mount = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../src/vendor/kit-app/letterhead', async (orig) => ({ ...(await orig<typeof import('../src/vendor/kit-app/letterhead')>()), mountLetterhead: mount }));

import LetterheadPlugin from '../src/obsidian/main';
import { LETTERHEAD_CSS } from '../src/vendor/kit-app/letterhead/css';

describe('main.ts', () => {
  it('ruft mountLetterhead mit dem Plugin und sonst nichts', async () => {
    const p = new (LetterheadPlugin as unknown as new () => { onload(): Promise<void> })();
    await p.onload();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount).toHaveBeenCalledWith(p);
  });
});

describe('styles.css', () => {
  it('trägt LETTERHEAD_CSS des Kits wortgleich (das Kit injiziert kein CSS)', () => {
    expect(readFileSync('styles.css', 'utf8')).toContain(LETTERHEAD_CSS);
  });
  it('trägt jede CSS-Konstante der vendorten Bausteine, die die App zeichnet', async () => {
    const { PRINT_TO_PDF_CSS } = await import('../src/vendor/kit-obsidian/print-to-pdf');
    const { RENDER_NOTE_CSS } = await import('../src/vendor/kit-obsidian/render-note');
    const { SETTING_BODY_HOST_CSS } = await import('../src/vendor/kit-obsidian/setting-body-host');
    const css = readFileSync('styles.css', 'utf8');
    for (const part of [PRINT_TO_PDF_CSS, RENDER_NOTE_CSS, SETTING_BODY_HOST_CSS]) expect(css).toContain(part.trim());
  });
  it('hat keinen Selektor „webview“', () => {
    expect(readFileSync('styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/webview/);
  });
});
