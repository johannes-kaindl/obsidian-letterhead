// vendored from code-kit@0.123.0, src/ts/pure/theme-css-check.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { decodeCssEscapes, parseCssRules, readCssUrls, type CssRule } from "./css-rules";
import { trimUrlLikeBrowser } from "./safe-markdown";

// new in Welle 40 (ck40b, Teil B2), order of hypertext-exporter 19 ("a theme with an @import or a foreign url( is reported as an error"). Reads through
// `css-rules` (`parseCssRules`, `readCssUrls`, `decodeCssEscapes`), builds no second CSS reader.

/** Which CSS of a theme file asks for something outside the file, as a value to show or to refuse: a theme that comes from a folder of the user's vault
 *  (typed by hand, copied from the web) is injected into a page, and an `@import` or a `url(` in it makes the browser fetch at load, with no word to the user.
 *  The caller decides what a finding costs (an error line in the settings, a refused theme); this module only reads. No DOM, no I/O, never throws, linear.
 *
 *  **What is a finding** ({@link ThemeCssFinding.kind}):
 *  - `import`: every `@import`, local or not (a theme is one file; what an `@import` fetches is not that file). `target` is the first URL or string of its prelude.
 *  - `url`: a `url()` whose target is not local (see {@link isLocalCssTarget}), in any declaration of any rule, nested rules and `@font-face`, custom properties
 *    (`--x: url(…)`) included.
 *  - `image-set`: a quoted string that stands as a URL in `image-set(…)`, `-webkit-image-set(…)`, `src(…)`, `image(…)` or `cross-fade(…)` (also vendor-prefixed),
 *    where no `url(` is written, and whose target is not local.
 *  - `obscured`: a backslash outside every string in a declaration, or in the name of an at-rule, so that a function or keyword may be spelled with an escape
 *    (`u\72l(`, `@\69mport`) that a browser reads and a scan does not. Refused as `css-rules` documents it; a selector with an escape (`.a\:b`) is not looked at.
 *  - `too-deep`: the nesting passed the limit of `parseCssRules`, what follows was not read.
 *
 *  **What is not**: `data:` targets, and relative ones (see below); a `url()` inside a comment or a string (`content: "url(x)"` is a string to the parser: the value is read
 *  through the comment-and-string aware splitter of `css-rules`, which does report `url(` inside a string in a VALUE on purpose — a false alarm costs a declaration, a miss
 *  costs a load; a comment is no value). `@namespace` and `@font-face` `local()` load nothing.
 *
 *  **Where** a finding stands: `at` is the offset and `line` the 1-based line of the START of the rule that holds it (not of the declaration).
 *
 *  Measured: the cases of `tests/theme-css-check.test.ts` (comments, escapes, case, unquoted `url()`, `image-set`, nesting, `\r`, NBSP, tab inside the scheme); the
 *  loose coarse scan `readCssUrls` over the whole text finds no foreign `url(` that this one misses on the corpus without comments and strings. */

export type ThemeCssFindingKind = "import" | "url" | "image-set" | "obscured" | "too-deep";

export interface ThemeCssFinding {
  kind: ThemeCssFindingKind;
  /** The URL or string as the browser reads it (CSS escapes decoded, trimmed like the URL parser); `""` for `obscured` and `too-deep`. */
  target: string;
  /** Offset of the start of the rule that holds the finding. */
  at: number;
  /** 1-based line of `at`. */
  line: number;
}

/** A target that stays inside the file's own reach and loads nothing from outside: empty, a fragment (`#a`), a `data:` URL, or a relative reference that has no
 *  scheme, does not start with a slash or a backslash (root-relative and protocol-relative `//host` are other places; for the URL parser `\` is `/`) and has no
 *  `..` segment (it leaves the folder; `%2e%2e` counts: the parser reads it as `..`). Tab and line breaks inside are dropped first (`trimUrlLikeBrowser`), as the URL parser drops them
 *  (`ht\ntps://…`, `jav\tascript:`). */
export function isLocalCssTarget(target: string): boolean {
  const t = trimUrlLikeBrowser(target);
  if (t === "") return true;
  if (/^data:/i.test(t)) return true;
  if (/^[\\/]/.test(t)) return false;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(t)) return false;
  const path = t.replace(/[?#].*$/s, "").replace(/\\/g, "/").replace(/%2e/gi, ".");
  return !/(?:^|\/)\.\.(?:\/|$)/.test(path);
}

const STRING_FUNCTION = /(?:-webkit-|-moz-|-o-|-ms-)?(?:image-set|cross-fade|image|src)\(/iy;
const IDENT_CHAR = /[A-Za-z0-9_\-\\\u0080-\uffff]/;

/** The quoted strings that stand as URLs inside `image-set(`, `src(` and the like (not those inside a nested `url(`: `readCssUrls` has them). One pass. */
function functionStrings(value: string, urlRanges: readonly { start: number; end: number }[]): string[] {
  const out: string[] = [];
  let k = 0; // index into urlRanges, ascending
  let i = 0;
  let depth = 0; // > 0 while inside one of STRING_FUNCTION's parentheses
  while (i < value.length) {
    const ch = value[i] ?? "";
    while (k < urlRanges.length && (urlRanges[k]?.end ?? 0) <= i) k++;
    const range = urlRanges[k];
    if (range !== undefined && i >= range.start && i < range.end) { i = range.end; continue; }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < value.length && value[j] !== ch && value[j] !== "\n") j += value[j] === "\\" ? 2 : 1;
      if (depth > 0) out.push(decodeCssEscapes(value.slice(i + 1, Math.min(j, value.length))));
      i = j + 1;
      continue;
    }
    if (depth > 0) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      i++;
      continue;
    }
    if (!IDENT_CHAR.test(value[i - 1] ?? " ")) {
      STRING_FUNCTION.lastIndex = i;
      const m = STRING_FUNCTION.exec(value);
      if (m) { depth = 1; i += m[0].length; continue; }
    }
    i++;
  }
  return out;
}

/** A backslash outside every string and outside every `url(…)` call of `text`: the one place where it can hide a function name or keyword (`u\72l(`). Inside
 *  an unquoted `url(` an escape is just a character of the target (`css-rules` decodes it), inside a string it is a character of the string. One pass. */
function backslashHidesName(text: string, calls: readonly { start: number; end: number }[]): boolean {
  let k = 0;
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    while (k < calls.length && (calls[k]?.end ?? 0) <= i) k++;
    const range = calls[k];
    if (range !== undefined && i >= range.start && i < range.end) { i = range.end - 1; continue; }
    const ch = text[i] ?? "";
    if (quote !== "") { if (ch === "\\") i++; else if (ch === quote || ch === "\n") quote = ""; continue; }
    if (ch === "\\") return true;
    if (ch === '"' || ch === "'") quote = ch;
  }
  return false;
}

/** The URL or string a statement's prelude names (`@import url(x) screen`, `@import "x"`), `""` when it names none. */
function importTarget(prelude: string): string {
  const call = readCssUrls(prelude).calls[0];
  const quote = /["']/.exec(prelude);
  if (call !== undefined && (quote === null || call.start < quote.index)) return call.value;
  if (quote === null) return "";
  const q = quote[0];
  let j = quote.index + 1;
  while (j < prelude.length && prelude[j] !== q && prelude[j] !== "\n") j += prelude[j] === "\\" ? 2 : 1;
  return trimUrlLikeBrowser(decodeCssEscapes(prelude.slice(quote.index + 1, Math.min(j, prelude.length))));
}

/** Everything in `css` that asks for a resource, as a list; empty means the file loads nothing outside itself. See the module head for the kinds. */
export function checkThemeCss(css: string): ThemeCssFinding[] {
  const sheet = parseCssRules(css);
  const lineStarts: number[] = [0];
  for (let i = 0; i < css.length; i++) {
    const c = css.charCodeAt(i);
    if (c === 0x0a || (c === 0x0d && css.charCodeAt(i + 1) !== 0x0a)) lineStarts.push(i + 1);
  }
  const lineOf = (at: number): number => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if ((lineStarts[mid] ?? 0) <= at) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
  const out: ThemeCssFinding[] = [];
  const add = (kind: ThemeCssFindingKind, target: string, at: number): void => { out.push({ kind, target, at, line: lineOf(at) }); };

  const walk = (rules: readonly CssRule[]): void => {
    for (const r of rules) {
      if (r.kind === "statement" && r.name === "import") add("import", importTarget(r.prelude), r.start);
      else if (r.kind !== "style" && r.kind !== "keyframe" && (r.name === "" || /^@[^\s]*\\/.test(r.prelude))) add("obscured", "", r.start);
      for (const d of r.declarations) {
        const text = `${d.rawName}:${d.value}`;
        const urls = readCssUrls(text);
        if (urls.obscured && backslashHidesName(text, urls.calls)) add("obscured", "", r.start);
        for (const c of urls.calls) if (!isLocalCssTarget(c.value)) add("url", c.value, r.start);
        for (const s of functionStrings(text, urls.calls)) if (!isLocalCssTarget(s)) add("image-set", s, r.start);
      }
      walk(r.rules);
    }
  };
  walk(sheet.rules);
  if (sheet.truncated) add("too-deep", "", css.length);
  return out;
}
