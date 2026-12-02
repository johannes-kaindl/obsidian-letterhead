// writePdf über den Kit-Schreiber (export-output): Ziele, Nummerieren statt Überschreiben, Meldungen.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notices: string[] = [];
const shareFile = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('obsidian', () => ({
  Notice: class { constructor(m: string) { notices.push(m); } },
  Modal: class {}, Plugin: class {}, getLanguage: () => 'en',
}));
vi.mock('../../src/vendor/kit-obsidian/share-export', async (orig) => ({ ...(await orig<object>()), shareFile }));

import { shouldShareAfterSave, writePdf, type OutputMode } from '../../src/obsidian/output';

function fakeApp(initial: string[] = []) {
  const files = new Map<string, ArrayBuffer>(initial.map((p) => [p, new Uint8Array([9]).buffer]));
  const folders: string[] = [];
  const adapter = {
    exists: async (p: string) => files.has(p) || folders.includes(p),
    mkdir: async (p: string) => { folders.push(p); },
    readBinary: async (p: string) => files.get(p)!,
    writeBinary: async (p: string, data: ArrayBuffer) => { files.set(p, data); },
    remove: async (p: string) => { files.delete(p); },
    rename: async (a: string, b: string) => { files.set(b, files.get(a)!); files.delete(a); },
  };
  return { files, folders, adapter, app: { vault: { adapter } } as never };
}

const base = { baseName: 'Muster GmbH', noteDir: 'Briefe/2026', customFolder: 'Export/PDF', attachmentPath: 'Anhänge/Muster GmbH.pdf' };
const run = (app: never, mode: OutputMode, extra: Partial<typeof base> & { isMobile?: boolean } = {}) =>
  writePdf(app, new Uint8Array([1, 2, 3]), mode, { ...base, ...extra });

beforeEach(() => { notices.length = 0; shareFile.mockClear(); });

describe('writePdf: Ziele', () => {
  it('legt neben der Notiz ab und nennt den Pfad', async () => {
    const { files, app } = fakeApp();
    await run(app, 'nextToNote');
    expect([...files.keys()]).toEqual(['Briefe/2026/Muster GmbH.pdf']);
    expect(notices).toEqual(['Letterhead: saved as Briefe/2026/Muster GmbH.pdf']);
  });

  it('überschreibt nie: der zweite Export bekommt die nächste Nummer', async () => {
    const { files, app } = fakeApp(['Briefe/2026/Muster GmbH.pdf']);
    await run(app, 'nextToNote');
    expect(new Uint8Array(files.get('Briefe/2026/Muster GmbH.pdf')!)).toEqual(new Uint8Array([9]));
    expect(files.has('Briefe/2026/Muster GmbH 2.pdf')).toBe(true);
    expect(notices).toEqual(['Letterhead: saved as Briefe/2026/Muster GmbH 2.pdf']);
  });

  it('legt den eigenen Ordner samt Eltern an', async () => {
    const { files, folders, app } = fakeApp();
    await run(app, 'customFolder');
    expect(folders).toEqual(['Export', 'Export/PDF']);
    expect(files.has('Export/PDF/Muster GmbH.pdf')).toBe(true);
  });

  it('legt im Vault-Root keinen Geisterordner an', async () => {
    const { files, folders, app } = fakeApp();
    await run(app, 'customFolder', { customFolder: '/' });
    expect(folders).toEqual([]);
    expect([...files.keys()]).toEqual(['Muster GmbH.pdf']);
  });

  it('nimmt den Anhang-Pfad von Obsidian unverändert', async () => {
    const { files, app } = fakeApp();
    await run(app, 'attachmentFolder');
    expect([...files.keys()]).toEqual(['Anhänge/Muster GmbH.pdf']);
  });

  it('teilt nach dem Speichern nur am Telefon', async () => {
    const desktop = fakeApp();
    await run(desktop.app, 'nextToNote');
    expect(shareFile).not.toHaveBeenCalled();
    const phone = fakeApp();
    await run(phone.app, 'nextToNote', { isMobile: true });
    expect(shareFile).toHaveBeenCalledTimes(1);
    expect(shareFile.mock.calls[0]).toEqual([phone.app, new Uint8Array([1, 2, 3]), 'Muster GmbH.pdf', 'application/pdf', 'Briefe/2026/Muster GmbH.pdf']);
  });

  it('meldet einen Schreibfehler und behauptet kein Speichern', async () => {
    const { adapter, app } = fakeApp();
    adapter.writeBinary = async () => { throw new Error('disk'); };
    await run(app, 'nextToNote');
    expect(notices).toEqual(['Letterhead: Could not hand the file to the system.']);
  });
});

describe('shouldShareAfterSave', () => {
  it('bietet am Telefon das Teilen an, außer im Modus share', () => {
    expect(shouldShareAfterSave('nextToNote', true)).toBe(true);
    expect(shouldShareAfterSave('attachmentFolder', true)).toBe(true);
    expect(shouldShareAfterSave('share', true)).toBe(false);
    expect(shouldShareAfterSave('nextToNote', false)).toBe(false);
  });
});
