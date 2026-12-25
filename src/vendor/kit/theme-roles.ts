// vendored from code-kit@0.148.1, src/ts/pure/theme-roles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// new in Welle 42 (theme source for exports, building block 4 of the design "Runde C").
// Writes theme values of unknown origin as CSS: for a style sheet or a `<style>` element, never into a `style` attribute or other HTML text.

import { splitCssList } from "./css-rules";
import type { ThemeCssFinding } from "./theme-css-check";

/** What a theme comes out as, per colour variant: variable name → value. `light` and `dark` are what a host read or computed (the full set, not only roles);
 *  `raw` is the theme text, for the one output that may carry it; `findings` is what `checkThemeCss` says about that text. */
export interface ThemeValues {
  light: ReadonlyMap<string, string>;
  dark: ReadonlyMap<string, string>;
  raw?: string;
  findings: readonly ThemeCssFinding[];
}

export type ThemeVariant = "light" | "dark";

/** The roles view: a convenience over the variables, not their limit. The variables are Obsidian's own (all of them present in the base style sheet of 1.15.1,
 *  measured 2026-12-05); a later entry of a list stands in for a missing earlier one. */
export const THEME_ROLE_VARIABLES = {
  background: ["--background-primary"],
  surface: ["--background-secondary"],
  text: ["--text-normal"],
  textMuted: ["--text-muted"],
  accent: ["--interactive-accent"],
  accentText: ["--text-accent"],
  textOnAccent: ["--text-on-accent"],
  border: ["--background-modifier-border"],
  codeBackground: ["--code-background"],
  codeText: ["--code-normal", "--text-muted"],
  info: ["--color-blue"],
  good: ["--color-green"],
  warning: ["--color-orange"],
  error: ["--color-red"],
  fontText: ["--font-text"],
  fontInterface: ["--font-interface"],
  fontMonospace: ["--font-monospace"],
} as const satisfies Record<string, readonly `--${string}`[]>;

export type ThemeRole = keyof typeof THEME_ROLE_VARIABLES;

const FONT_LIST = /^--(?:[\w-]*-)?font(?:-(?:text|interface|monospace|print|default))?(?:-theme|-override)?$/;
const PLACEHOLDER = /^(["']?)\?\?\1$/;

/** Nesting depth, number of references per value and length of every intermediate result: together they end cycles and the blow-up
 *  through doubled references. */
const VAR_MAX_DEPTH = 10;
const VAR_MAX_REFS = 64;
const VAR_MAX_LENGTH = 1000;

/** Replaces every `var(--name, fallback)` in `value` by the value from `side`, also inside functions (`rgb(var(--x))`). If the name is
 *  missing or its value does not resolve, the fallback counts. `null` when a reference has neither, the brackets do not close or a bound
 *  breaks. A value without `var()` comes back trimmed. It does not check that a colour comes out.
 *
 *  Origin: obsidian-kit `src/obsidian/theme-export.ts` (Welle 48), unchanged in behaviour. */
export function resolveThemeVar(side: ReadonlyMap<string, string>, value: string): string | null {
  let refs = 0;
  const resolve = (text: string, depth: number): string | null => {
    if (text.length > VAR_MAX_LENGTH) return null;
    const open = /var\(/gi;
    let out = "";
    let done = 0;
    for (let m = open.exec(text); m !== null; m = open.exec(text)) {
      // No lookbehind (iOS before 16.4): `myvar(` is not a reference.
      if (m.index > 0 && /[\w-]/.test(text[m.index - 1] ?? "")) continue;
      let level = 1;
      let end = open.lastIndex;
      for (; end < text.length && level > 0; end++) {
        if (text[end] === "(") level++;
        else if (text[end] === ")") level--;
      }
      const ref = level === 0 ? /^\s*(--[^\s,()]+)\s*(?:,([\s\S]*))?$/.exec(text.slice(open.lastIndex, end - 1)) : null;
      if (ref === null || depth >= VAR_MAX_DEPTH || ++refs > VAR_MAX_REFS) return null;
      const [, name = "", fallback] = ref;
      const target = side.get(name);
      const found = (target === undefined ? null : resolve(target, depth + 1)) ?? (fallback === undefined ? null : resolve(fallback, depth + 1));
      if (found === null) return null;
      out += text.slice(done, m.index) + found;
      if (out.length > VAR_MAX_LENGTH) return null;
      done = open.lastIndex = end;
    }
    out = (out + text.slice(done)).trim();
    return out.length > VAR_MAX_LENGTH ? null : out;
  };
  return resolve(value, 0);
}

/** A value as a consumer wants it: trimmed, line breaks as spaces, and font lists without Obsidian's placeholder `??` for unset overrides and with the generic
 *  family `system-ui` unquoted (Chromium writes `BlinkMacSystemFont` back as the quoted name `"system-ui"`, which is a font of that name, not the generic one).
 *  `null` when nothing is left. */
export function cleanThemeValue(variable: string, value: string): string | null {
  let v = value.replace(/[\t\n\r\f]+ */g, " ").trim();
  if (v.includes("??") || FONT_LIST.test(variable)) {
    const parts = splitCssList(v).filter((p) => p !== "" && !PLACEHOLDER.test(p));
    v = parts.map((p) => (/^(["'])system-ui\1$/.test(p) ? "system-ui" : p)).join(", ");
  }
  return v === "" ? null : v;
}

/** The roles of one variant that the theme has, each cleaned ({@link cleanThemeValue}). **Not checked for safety**: write CSS with {@link valuesToCss}. */
export function themeRoleValues(values: ThemeValues, variant: ThemeVariant): Partial<Record<ThemeRole, string>> {
  const out: Partial<Record<ThemeRole, string>> = {};
  for (const [role, variables] of Object.entries(THEME_ROLE_VARIABLES) as [ThemeRole, readonly string[]][]) {
    for (const name of variables) {
      const held = values[variant].get(name);
      const clean = held === undefined ? null : cleanThemeValue(name, held);
      if (clean !== null) { out[role] = clean; break; }
    }
  }
  return out;
}

const MAX_VALUE = 4000;
const FUNCTIONS: ReadonlySet<string> = new Set(
  ("calc min max clamp round abs sign mod rem pow sqrt hypot log exp sin cos tan asin acos atan atan2 " +
    "rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark contrast-color " +
    "linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient " +
    "cubic-bezier steps linear superellipse blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia").split(" "),
);
const NAME_CHAR = /[A-Za-z0-9_\u0080-￿-]/;

/** True when `value` can be written behind `--name:` in a style sheet or a `<style>` element and stays that one declaration and loads nothing: no `;`, `{`, `}`,
 *  `<`, backslash, `!`, `@`, comment mark, control character or `url(`; quotes, parentheses and brackets closed; and every function from a fixed list of colour,
 *  math, gradient, easing and filter functions (so a function that loads, today's or tomorrow's, is refused by not being listed). `var()` is not on that list: a
 *  theme value would borrow a variable the consumer defines, which may hold a `url()` (review W42-C, N2). Computed values carry no `var()` anyway; values read
 *  as declared (without a browser) often do, and are refused then, so the consumer's own default holds. Strict on purpose: a refused value costs one token, a
 *  passed one can rewrite the page. At most 4000 characters.
 *
 *  **For style sheets only, never into a `style` attribute** or other HTML text: quoted text is skipped, so a passing value may still contain `"`, `&` or `>`. */
export function isSafeThemeValue(value: string): boolean {
  if (value === "" || value.length > MAX_VALUE) return false;
  if (/[\p{Cc};{}<\\!@]/u.test(value) || value.includes("/*") || value.includes("*/") || /url\(/i.test(value)) return false;
  const open: string[] = [];
  let quote = "";
  let name = "";
  for (const ch of value) {
    if (quote !== "") { if (ch === quote) quote = ""; continue; }
    if (ch === "(") {
      if (name === "" ? open.length === 0 : !FUNCTIONS.has(name.toLowerCase())) return false;
      open.push(")");
    } else if (ch === "[") open.push("]");
    else if (ch === ")" || ch === "]") { if (open.pop() !== ch) return false; }
    else if (ch === '"' || ch === "'") quote = ch;
    name = NAME_CHAR.test(ch) ? name + ch : "";
  }
  return quote === "" && open.length === 0;
}

/** Where a token of a plugin takes its value from: a role or a variable of the theme. */
export type ThemeSource = ThemeRole | `--${string}`;

/** A plugin's token space: its custom property → one source, or several of which the first with a usable value wins. */
export type ThemeMapping = Readonly<Record<string, ThemeSource | readonly ThemeSource[]>>;

export interface MappedValues {
  /** `[token, value]` in the order of the mapping. */
  entries: [string, string][];
  /** Tokens no source had a value for. */
  missing: string[];
  /** Values that were not let through ({@link isSafeThemeValue}), and token names that are no custom property (`source` is `""` then). */
  refused: { target: string; source: string; value: string }[];
}

const TARGET = /^--[A-Za-z0-9_-]+$/;

export function mapThemeValues(values: ThemeValues, mapping: ThemeMapping, variant: ThemeVariant): MappedValues {
  const out: MappedValues = { entries: [], missing: [], refused: [] };
  const roles: Readonly<Record<string, readonly string[]>> = THEME_ROLE_VARIABLES;
  for (const [target, spec] of Object.entries(mapping)) {
    if (!TARGET.test(target)) { out.refused.push({ target, source: "", value: "" }); continue; }
    const sources: readonly ThemeSource[] = typeof spec === "string" ? [spec] : spec;
    let found: string | null = null;
    let refusedHere = false;
    for (const source of sources) {
      const variables = source.startsWith("--") ? [source] : Object.prototype.hasOwnProperty.call(roles, source) ? (roles[source] ?? []) : [];
      for (const name of variables) {
        const held = values[variant].get(name);
        const clean = held === undefined ? null : cleanThemeValue(name, held);
        if (clean === null) continue;
        if (isSafeThemeValue(clean)) { found = clean; break; }
        refusedHere = true;
        out.refused.push({ target, source: name, value: clean });
      }
      if (found !== null) break;
    }
    if (found !== null) out.entries.push([target, found]);
    else if (!refusedHere) out.missing.push(target);
  }
  return out;
}

/** The declarations of a plugin's token space from one variant, one `--token: value;` per line, to be put into a rule of the caller's choosing. Tokens without a
 *  usable value are left out (the caller's own default then holds); {@link mapThemeValues} says which and why.
 *
 *  **Into a style sheet or the text of a `<style>` element only, never into a `style` attribute**: see {@link isSafeThemeValue}. */
export function valuesToCss(values: ThemeValues, mapping: ThemeMapping, variant: ThemeVariant): string {
  return mapThemeValues(values, mapping, variant).entries.map(([target, value]) => `${target}: ${value};`).join("\n");
}
