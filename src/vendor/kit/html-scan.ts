// vendored from obsidian-kit@0.171.0, src/pure/html-scan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** A small HTML tokenizer for checks and rewrites that must see the text as written: tags with the positions of their attribute
 *  values, comments, the raw text of `<script>`, `<style>` and the like. It repairs nothing (a `DOMParser` would, and then nobody
 *  sees what is broken) and it is no sanitiser. Linear. Pure. */

export interface HtmlAttribute {
  /** Lower case. */
  name: string;
  /** As written, without quotes, not entity decoded. */
  value: string;
  /** The span of the value in the text, quotes included; `from === to` without a value. */
  from: number;
  to: number;
}

export interface HtmlTag {
  /** Lower case. */
  name: string;
  closing: boolean;
  selfClosing: boolean;
  from: number;
  to: number;
  /** `false`: the text ends inside the tag. */
  closed: boolean;
  attributes: HtmlAttribute[];
}

/** A comment (`<!-- … -->`) or CDATA section, delimiters included. */
export interface HtmlComment { from: number; to: number; closed: boolean }

/** The content of a raw text element, without its tags. */
export interface HtmlRawText { name: string; from: number; to: number; closed: boolean }

export interface HtmlScan { tags: HtmlTag[]; comments: HtmlComment[]; rawTexts: HtmlRawText[] }

export type HtmlProblemCode = "unclosed-comment" | "unclosed-tag" | "unclosed-rawtext" | "unclosed-element" | "stray-close";
export interface HtmlProblem { code: HtmlProblemCode; name: string }

const RAW_TEXT: ReadonlySet<string> = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes"]);
/** Elements whose end tag may not be left out (the common ones). */
const NEEDS_END: ReadonlySet<string> = new Set(
  ("div span ul ol dl table a section article header footer nav main aside h1 h2 h3 h4 h5 h6 button form select label figure figcaption blockquote pre code " +
    "em strong b i u s small sup sub svg g details summary dialog template canvas video audio fieldset legend math map object picture").split(" "),
);

const isSpace = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
const isLetter = (c: string): boolean => /^[A-Za-z]$/.test(c);
const endsName = (c: string): boolean => c === "" || isSpace(c) || c === "/" || c === ">";

function readTag(html: string, from: number): HtmlTag {
  let i = from + 1;
  const closing = html[i] === "/";
  if (closing) i++;
  const nameFrom = i;
  while (!endsName(html.charAt(i))) i++;
  const tag: HtmlTag = { name: html.slice(nameFrom, i).toLowerCase(), closing, selfClosing: false, from, to: html.length, closed: false, attributes: [] };
  while (i < html.length) {
    const c = html.charAt(i);
    if (c === ">") return { ...tag, to: i + 1, closed: true, selfClosing: html[i - 1] === "/" };
    if (isSpace(c) || c === "/") { i++; continue; }
    const attrFrom = i;
    i++; // the first character belongs to the name, also a `=`
    while (!endsName(html.charAt(i)) && html.charAt(i) !== "=") i++;
    const name = html.slice(attrFrom, i).toLowerCase();
    while (isSpace(html.charAt(i))) i++;
    if (html.charAt(i) !== "=") { tag.attributes.push({ name, value: "", from: i, to: i }); continue; }
    i++;
    while (isSpace(html.charAt(i))) i++;
    const q = html.charAt(i);
    const valueFrom = i;
    if (q === '"' || q === "'") {
      const end = html.indexOf(q, i + 1);
      if (end < 0) return tag;
      tag.attributes.push({ name, value: html.slice(i + 1, end), from: valueFrom, to: end + 1 });
      i = end + 1;
    } else {
      while (i < html.length && !isSpace(html.charAt(i)) && html.charAt(i) !== ">") i++;
      tag.attributes.push({ name, value: html.slice(valueFrom, i), from: valueFrom, to: i });
    }
  }
  return tag;
}

export function scanHtml(html: string): HtmlScan {
  const scan: HtmlScan = { tags: [], comments: [], rawTexts: [] };
  const until = (open: number, mark: string, search: number): number => {
    const end = html.indexOf(mark, search);
    scan.comments.push({ from: open, to: end < 0 ? html.length : end + mark.length, closed: end >= 0 });
    return end < 0 ? html.length : end + mark.length;
  };
  let i = 0;
  while (i < html.length) {
    const at = html.indexOf("<", i);
    if (at < 0) break;
    const next = html.charAt(at + 1);
    if (html.startsWith("<!--", at)) i = until(at, "-->", at + 2); // `<!-->` is a whole comment
    else if (html.startsWith("<![CDATA[", at)) i = until(at, "]]>", at + 9);
    else if (next === "!" || next === "?") {
      const end = html.indexOf(">", at);
      i = end < 0 ? html.length : end + 1;
    } else if (isLetter(next) || (next === "/" && isLetter(html.charAt(at + 2)))) {
      const tag = readTag(html, at);
      scan.tags.push(tag);
      i = tag.to;
      if (tag.closed && !tag.closing && !tag.selfClosing && RAW_TEXT.has(tag.name)) {
        const end = new RegExp(`</${tag.name}(?=[\\s/>])`, "ig");
        end.lastIndex = i;
        const m = end.exec(html);
        scan.rawTexts.push({ name: tag.name, from: i, to: m?.index ?? html.length, closed: m !== null });
        i = m?.index ?? html.length;
      }
    } else i = at + 1;
  }
  return scan;
}

/** What makes a document swallow or lose parts of itself. Empty for well-formed input; optional end tags are not asked for. */
export function htmlProblems(html: string): HtmlProblem[] {
  const scan = scanHtml(html);
  const out: HtmlProblem[] = [];
  for (const c of scan.comments) if (!c.closed) out.push({ code: "unclosed-comment", name: "" });
  for (const r of scan.rawTexts) if (!r.closed) out.push({ code: "unclosed-rawtext", name: r.name });
  const open = new Map<string, number>();
  let foreign = 0; // inside svg or math, `<x/>` closes itself
  for (const t of scan.tags) {
    if (!t.closed) { out.push({ code: "unclosed-tag", name: t.name }); continue; }
    if (t.name === "svg" || t.name === "math") {
      if (t.closing) foreign = Math.max(0, foreign - 1);
      else if (!t.selfClosing) foreign++;
      else continue;
    }
    if (!NEEDS_END.has(t.name) || (t.selfClosing && foreign > 0)) continue;
    const n = open.get(t.name) ?? 0;
    if (!t.closing) open.set(t.name, n + 1);
    else if (n === 0) out.push({ code: "stray-close", name: t.name });
    else open.set(t.name, n - 1);
  }
  for (const [name, n] of open) for (let k = 0; k < n; k++) out.push({ code: "unclosed-element", name });
  return out;
}

/** The spans (UTF-16 offsets) that only make sense as a whole: the content of the given elements, and every comment. */
export function htmlOpaqueRanges(html: string, elements: readonly string[]): { from: number; to: number }[] {
  const scan = scanHtml(html);
  const wanted = new Set(elements);
  const out = [
    ...scan.comments.map((c) => ({ from: c.from, to: c.to })),
    ...scan.rawTexts.filter((r) => wanted.has(r.name)).map((r) => ({ from: r.from, to: r.to })),
  ];
  // `<pre>` is no raw text element: from its start tag to the next end tag.
  let from = -1;
  for (const t of scan.tags) {
    if (!wanted.has(t.name) || RAW_TEXT.has(t.name) || !t.closed) continue;
    if (!t.closing && from < 0) from = t.to;
    else if (t.closing && from >= 0) { out.push({ from, to: t.from }); from = -1; }
  }
  if (from >= 0) out.push({ from, to: html.length });
  return out.filter((r) => r.to > r.from).sort((a, b) => a.from - b.from);
}

/** The findings of `text` that `before` did not already have (counted per code and element). */
export function addedHtmlProblems(text: string, before: string): HtmlProblem[] {
  const had = new Map<string, number>();
  const key = (p: HtmlProblem): string => `${p.code} ${p.name}`;
  for (const p of htmlProblems(before)) had.set(key(p), (had.get(key(p)) ?? 0) + 1);
  return htmlProblems(text).filter((p) => {
    const n = had.get(key(p)) ?? 0;
    had.set(key(p), n - 1);
    return n <= 0;
  });
}
