import { defineConfig } from 'vitest/config';
import path from 'path';
export default defineConfig({
  test: { environment: 'node', include: ['tests/**/*.test.ts', 'scripts/**/*.test.ts'] },
  resolve: { alias: { obsidian: path.resolve(__dirname, './tests/vendor/kit/obsidian-mock.ts') } },
});
