// Die Anmeldung der vendorten App am Obsidian-CLI: ohne Defekt, und jede Aktion antwortet mit einem gültigen Umschlag. Die Fachtests liegen im Kit
// (tests/apps/letterhead/cli.test.ts).
import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => import('./vendor/kit/obsidian-mock'));

import { Plugin, makeFakeApp, runCli } from './vendor/kit/obsidian-mock';
import { mountLetterhead } from '../src/vendor/kit-app/letterhead';
import { validateCliEnvelope, validateCliStatus } from '../src/vendor/kit/cli-contract';

const ACTIONS = ['export', 'export-vector', 'insert-frontmatter', 'check'];

describe('letterhead am CLI', () => {
  it('meldet Status und alle Aktionen ohne Defekt an, jede antwortet im Vertrag', async () => {
    const plugin = new Plugin(makeFakeApp(), { id: 'letterhead', name: 'Letterhead', version: '1.14.0' });
    const app = await mountLetterhead(plugin as never);
    expect(app.cli.defects).toEqual([]);
    expect(app.cli.commands).toEqual(['letterhead:status', ...ACTIONS.map((a) => `letterhead:${a}`), 'letterhead:reset-css']);
    const status: unknown = JSON.parse(await runCli(plugin, 'letterhead:status', { format: 'json' }));
    expect(validateCliStatus(status)).toEqual([]);
    for (const action of ACTIONS) {
      const answer = JSON.parse(await runCli(plugin, `letterhead:${action}`, { path: 'Gone.md', format: 'json' })) as { error?: { code: string } };
      expect(validateCliEnvelope(answer)).toEqual([]);
      expect(answer.error?.code).toBe('not-found');
    }
    // reset-css hat kein Notiz-Ziel; ohne overwrite bleibt alles unverändert.
    const reset: unknown = JSON.parse(await runCli(plugin, 'letterhead:reset-css', { format: 'json' }));
    expect(validateCliEnvelope(reset)).toEqual([]);
  });
});
