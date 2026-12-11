// vendored from code-kit@0.123.0, src/ts/pure/theme-vars.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// new in Welle 42 (theme source for exports, building block 1 of the design "Runde C"): reads through `css-rules` and `theme-css-check`, builds no second CSS reader.

import { parseCssRules, type CssRule } from "./css-rules";
import { checkThemeCss, type ThemeCssFinding } from "./theme-css-check";

/** The custom properties a theme file declares for the whole document, per colour variant, as written (a `var()` stays a `var()`).
 *
 *  This is the part of a theme that can be read without a browser. What a value comes out as is another question: it needs the base style sheet of the host and a
 *  document to compute it in. A host that has both evaluates there; this module is what remains without them.
 *
 *  **Selectors that count**: those that match the `html` or the `body` element of a document whose body carries exactly `theme-light` or `theme-dark`:
 *  `body`, `:root`, `html`, `.theme-light`, `.theme-dark` and their combinations (`body.theme-dark`, `:root body`, `html > body.theme-light`), each part of a
 *  selector list on its own. **A rule behind any other class is left out** (`.theme-light.minimal-nord-light`, `body.is-mobile`): the result is the base state of
 *  the theme, without the palettes and platform classes a running host would add.
 *
 *  **Cascade**: a declaration on `body` beats one inherited from `html`; on the same element `!important`, then specificity, then source order decide. Declarations
 *  inside `@layer` lose against unlayered ones (the other way round with `!important`); the order of the layers among themselves is taken as source order.
 *
 *  **Not read**: `@media`, `@supports`, `@container`, `@scope` and `@starting-style` (their condition cannot be told here; {@link ThemeVars.conditional} counts the
 *  declarations that would have matched), rules nested inside a style rule, keyframes and `@font-face`. `@import` is not followed.
 *
 *  Values come from a file of unknown origin and are **not safe to write into another style sheet**: {@link ThemeVars.findings} names what asks for a resource, and
 *  `theme-roles` (`valuesToCss`) is the way out. No I/O, never throws, linear in the text. */
export interface ThemeVars {
  light: Map<string, string>;
  dark: Map<string, string>;
  /** `checkThemeCss` over the same text. */
  findings: ThemeCssFinding[];
  /** Custom property declarations with a counting selector that stand under a condition (`@media` and the like) and were not taken. */
  conditional: number;
}

type Variant = "light" | "dark";

interface Target { element: "html" | "body"; variants: readonly Variant[]; classes: number; elements: number }

const BOTH: readonly Variant[] = ["light", "dark"];
const PART = /^(?:(html|body)(?![-\w]))?((?::root(?![-\w])|\.theme-light(?![-\w])|\.theme-dark(?![-\w]))*)$/;

interface Compound { element: "html" | "body"; light: boolean; dark: boolean; classes: number; elements: number }

function compound(text: string): Compound | null {
  // element names and pseudo-classes are case-insensitive, class names are not
  const normal = text.replace(/^[A-Za-z]+/, (n) => n.toLowerCase()).replace(/:root/gi, ":root");
  const m = PART.exec(normal);
  if (m === null || normal === "") return null;
  const tag = m[1], rest = m[2] ?? "";
  const root = rest.includes(":root"), light = rest.includes(".theme-light"), dark = rest.includes(".theme-dark");
  const isHtml = tag === "html" || root;
  if (isHtml && (tag === "body" || light || dark)) return null; // the theme classes live on the body
  const pseudoAndClasses = (rest.match(/[.:]/g) ?? []).length;
  return { element: isHtml ? "html" : "body", light, dark, classes: pseudoAndClasses, elements: tag === undefined ? 0 : 1 };
}

/** What a selector hits in `html > body.theme-<variant>`, or `null` when it hits neither element there. */
function targetOf(selector: string): Target | null {
  const parts = selector.split(/\s*>\s*|\s+/).filter((p) => p !== "");
  if (parts.length < 1 || parts.length > 2) return null;
  const compounds = parts.map(compound);
  const last = compounds.at(-1);
  if (!last) return null;
  let classes = last.classes, elements = last.elements;
  if (compounds.length === 2) {
    const first = compounds[0];
    if (!first || first.element !== "html" || last.element !== "body") return null;
    classes += first.classes;
    elements += first.elements;
  }
  if (last.light && last.dark) return null;
  const variants: readonly Variant[] = last.light ? ["light"] : last.dark ? ["dark"] : BOTH;
  return { element: last.element, variants, classes, elements };
}

/** The weight of one declaration; compared left to right, a later one with an equal weight wins. */
type Weight = readonly [onBody: number, layerAndImportance: number, classes: number, elements: number];

const beats = (a: Weight, b: Weight): boolean => {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
};

const CONDITIONAL: ReadonlySet<string> = new Set(["media", "supports", "container", "scope", "starting-style", "document", "-moz-document"]);

export function readThemeVars(css: string): ThemeVars {
  const out: ThemeVars = { light: new Map(), dark: new Map(), findings: checkThemeCss(css), conditional: 0 };
  const weights: Record<Variant, Map<string, Weight>> = { light: new Map(), dark: new Map() };

  const take = (rule: CssRule, layered: boolean, conditional: boolean): void => {
    const targets = rule.selectors.map(targetOf).filter((t): t is Target => t !== null);
    if (targets.length === 0) return;
    for (const d of rule.declarations) {
      if (!d.rawName.startsWith("--")) continue;
      if (conditional) { out.conditional++; continue; }
      const rank = d.important ? (layered ? 3 : 2) : (layered ? 0 : 1);
      for (const t of targets) {
        const weight: Weight = [t.element === "body" ? 1 : 0, rank, t.classes, t.elements];
        for (const v of t.variants) {
          const held = weights[v].get(d.rawName);
          if (held !== undefined && !beats(weight, held)) continue;
          weights[v].set(d.rawName, weight);
          out[v].set(d.rawName, d.value);
        }
      }
    }
  };

  const walk = (rules: readonly CssRule[], layered: boolean, conditional: boolean): void => {
    for (const r of rules) {
      if (r.kind === "style") take(r, layered, conditional);
      else if (r.kind === "group") walk(r.rules, layered || r.name === "layer", conditional || CONDITIONAL.has(r.name));
    }
  };
  walk(parseCssRules(css).rules, false, false);
  return out;
}
