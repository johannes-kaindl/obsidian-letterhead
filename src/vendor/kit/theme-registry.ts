// vendored from code-kit@0.123.0, src/ts/pure/theme-registry.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// lifted from deck-core src/pure/presets/index.ts:140-165 (resolveTheme, listThemes, mergeThemes) and src/pure/theme-key.ts:3-45 (keyFromFilename, parseBaseFontPx,
// the header directives of parseThemeMeta) and from slide-deck src/theme-source.ts:7-24 (the pure half of scanThemeFiles), 2026-12-02 (Welle 40, ck40b Teil B).
import { escapeRegExp } from "./regexp-escape";

/** Themes that live as `.css` files next to the user's notes: a registry of built-in and user themes, the key of a theme from its file name, the
 *  directives a theme file says about itself in header comments. No I/O, no vault: the caller reads the files and hands over names and texts.
 *
 *  **The prefix is a parameter.** slide-deck writes `/* sd-label: … *\/` and `--sd-base`, hypertext-exporter writes `/* ht-label: … *\/` and `/* ht-sharing: … *\/`;
 *  the rules below do not care which. {@link readThemeDirectives} returns every `/* <prefix>-<name>: <value> *\/` comment as `{ name, value }`; WHICH names a
 *  host knows, which values are valid and what a name means (a mermaid theme, a label, a list) is the host's, because that differs per host.
 *
 *  Pieces:
 *  - {@link themeKeyFromFilename}, {@link themeSourcesFromFiles}: file name → key; a list of `{ name, content }` → `{ key, css }[]`. The folder scan of the
 *    host shrinks to listing the folder and reading each file (obsidian-kit: see `themeSourcesFromFiles` for the five lines).
 *  - {@link readThemeDirectives}, {@link readThemePx}: what a theme file declares.
 *  - {@link mergeThemes}, {@link resolveTheme}, {@link listThemes}: the registry rules. Generic over the entry type: an entry needs `key` and `source`.
 *
 *  Boundaries, each on purpose:
 *  - A directive is a CSS comment, read as CSS reads comments: from `/*` to the FIRST `*\/`, comments do not nest. A `/*` inside a comment is text, so
 *    `/* sd-label: a /* sd-mermaid: dark *\/` is ONE directive (`label`, value `a /* sd-mermaid: dark`), where deck-core's per-directive regexes also read a second
 *    one inside it. An unterminated comment is no directive. The scan is linear: one `indexOf` per comment, no regex over the value.
 *  - Comments are read anywhere in the text, not only in the header (as deck-core did): a `/* sd-… *\/` inside a string or `url()` counts.
 *  - A value is everything between the colon and the closing `*\/`, trimmed, line breaks inside included; the host checks the shape it wants (deck-core's label is
 *    one line, its mermaid-var list has no `*`). An empty value is no directive: `/* sd-label: *\/` gave deck-core's `label` regex (`.+?`, at least one
 *    character) the text up to the NEXT `*\/`, so an empty label swallowed the comment behind it (`label: "*\//* sd-mermaid: bogus"`); that is drift, the kit does not copy it.
 *  - Measured 2026-12-02 against deck-core 0.16.0 (1d76b57): 20 000 random compositions of 25 directive and filler pieces, `parseThemeMeta` against the
 *    host-side derivation of `tests/lib/theme-deck-meta.ts` over {@link readThemeDirectives}: the two differ only where a comment nests (`/* a /* b *\/`) or a
 *    value is empty, both named above; every other composition, malformed values included, gives the same answer. `readThemePx` equals `parseBaseFontPx` on
 *    all of them.
 *  - {@link themeSourcesFromFiles} sorts by file name (code-unit order). The adapter's listing order is the platform's; two files with one key (`a.css`, `a.CSS`)
 *    must not decide "first wins" by it. For a folder without such a pair nothing changes (the host's list sorts by key anyway). */

/** What the registry rules need to know about an entry. A host's own entry type extends it. */
export interface ThemeRef {
  key: string;
  source: "builtin" | "user";
  /** Set by {@link mergeThemes} on a user entry: true when it replaced a built-in of the same key. */
  overridesBuiltin?: boolean;
}

/** The key of a theme: the file name without `.css` (any case), trimmed, otherwise verbatim (spaces and unicode stay). It is the value of the host's
 *  frontmatter key (`theme:`). */
export function themeKeyFromFilename(filename: string): string {
  return filename.trim().replace(/\.css$/i, "");
}

/** A file of the themes folder as the host read it: `name` = the file's name without folder, `content` = its text. */
export interface ThemeFile { name: string; content: string }

/** The `.css` files of a folder listing as `{ key, css }`, sorted by file name; other files are left out. The host's scan is then:
 *  ```ts
 *  const dir = normalizeFolder(folder);
 *  if (!dir || !(await adapter.exists(dir))) return [];
 *  const files: ThemeFile[] = [];
 *  for (const path of (await adapter.list(dir)).files) {
 *    try { files.push({ name: path.split("/").pop() ?? path, content: await adapter.read(path) }); } catch { /* unreadable → skip *\/ }
 *  }
 *  return themeSourcesFromFiles(files);
 *  ``` */
export function themeSourcesFromFiles(files: readonly ThemeFile[]): { key: string; css: string }[] {
  return files
    .filter((f) => /\.css$/i.test(f.name))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((f) => ({ key: themeKeyFromFilename(f.name), css: f.content }));
}

/** One `/* <prefix>-<name>: <value> *\/` comment. `name` is lower-cased (`mermaid-var`), `value` trimmed and non-empty. */
export interface ThemeDirective { name: string; value: string }

/** Every directive of `css` in order of appearance, a name more than once as often as it appears. The prefix is matched without regard to case and
 *  without its trailing dash (`"sd"`, `"ht"`). `readThemeDirectives(css, "sd").filter((d) => d.name === "label")` is deck-core's `sd-label`; "later wins"
 *  (mermaid-var) or "first wins" (label) is the host's choice over this list. */
export function readThemeDirectives(css: string, prefix: string): ThemeDirective[] {
  const head = new RegExp(`^\\s*${escapeRegExp(prefix)}-([A-Za-z][A-Za-z0-9-]*)\\s*:`, "i");
  const out: ThemeDirective[] = [];
  let at = css.indexOf("/*");
  while (at >= 0) {
    const end = css.indexOf("*/", at + 2);
    if (end < 0) break;
    const body = css.slice(at + 2, end);
    const m = head.exec(body);
    if (m) {
      const value = body.slice(m[0].length).trim();
      if (value !== "") out.push({ name: (m[1] ?? "").toLowerCase(), value });
    }
    at = css.indexOf("/*", end + 2);
  }
  return out;
}

/** The pixel value of the custom property `--<prefix>-<name>` (`readThemePx(css, "sd", "base")` reads `--sd-base: 32px`), the first one that is a positive
 *  number of `px`; `undefined` when there is none. Origin: deck-core `parseBaseFontPx`. */
export function readThemePx(css: string, prefix: string, name: string): number | undefined {
  const m = new RegExp(`--${escapeRegExp(prefix)}-${escapeRegExp(name)}\\s*:\\s*([\\d.]+)px`).exec(css);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Merge built-in entries with user entries. A user key that matches a built-in replaces it (`overridesBuiltin: true` on the user entry); two user entries
 *  with one key: the first wins and a warning names the key. The warning text is deck-core's, English, as before. The inputs are not changed. */
export function mergeThemes<T extends ThemeRef>(builtins: readonly T[], users: readonly T[]): { map: Map<string, T>; warnings: string[] } {
  const map = new Map<string, T>();
  const warnings: string[] = [];
  for (const b of builtins) map.set(b.key, b);
  for (const u of users) {
    const existing = map.get(u.key);
    if (existing && existing.source === "user") { warnings.push(`Duplicate theme "${u.key}" ignored.`); continue; }
    map.set(u.key, { ...u, overridesBuiltin: existing?.source === "builtin" });
  }
  return { map, warnings };
}

/** How {@link resolveTheme} reads a key that is not in the registry. */
export interface ResolveThemeOptions {
  /** Old or short names → the key they stand for (deck-core: `default` → `kami`). Only own properties count. */
  aliases?: Readonly<Record<string, string>>;
  /** The key that answers when neither the key nor its alias is there. */
  fallback: string;
}

/** Total as long as the fallback is in the registry: the exact key first (a user theme may shadow a legacy name), then its alias, then the fallback.
 *  `undefined` only when the registry holds not even the fallback. */
export function resolveTheme<T extends ThemeRef>(reg: ReadonlyMap<string, T>, key: string, opts: ResolveThemeOptions): T | undefined {
  const alias = opts.aliases !== undefined && Object.prototype.hasOwnProperty.call(opts.aliases, key) ? opts.aliases[key] : undefined;
  return reg.get(key) ?? (alias !== undefined ? reg.get(alias) : undefined) ?? reg.get(opts.fallback);
}

/** Built-ins first, in the order of `builtinOrder` (a built-in missing from it comes before the others), then the user themes by key (`localeCompare`).
 *  Aliases are not entries and never appear. */
export function listThemes<T extends ThemeRef>(reg: ReadonlyMap<string, T>, builtinOrder: readonly string[]): T[] {
  const all = [...reg.values()];
  const builtins = all.filter((e) => e.source === "builtin").sort((a, b) => builtinOrder.indexOf(a.key) - builtinOrder.indexOf(b.key));
  const users = all.filter((e) => e.source === "user").sort((a, b) => a.key.localeCompare(b.key));
  return [...builtins, ...users];
}
