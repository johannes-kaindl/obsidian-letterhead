// vendored from code-kit@0.148.1, src/ts/pure/print-document.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Build the self-contained HTML document that a PDF print run takes, and the `@page` block that
 *  sets its paper.
 *
 *  Origin: written for `obsidian-paperize` (desktop PDF export, plan 2026-11-08, Task 2): the plugin
 *  renders a note in the live window, collects the CSS (`web/collect-css`) and prints the result in
 *  a blank `<webview>` via `printToPDF`. Everything here is a string function; no DOM, no I/O.
 *
 *  Safety contract (the strings come from a theme, a note title and a settings field):
 *  - Attribute values are escaped by `escapeHtmlAttr` (`&`, `"`, `'`, `<`, `>`); the apostrophe was added in Welle 36 (h1c) when the
 *    private copy gave way to `html-escape`: a CSP value such as `default-src 'none'` or `script-src 'sha256-…'` is safe in an attribute
 *    quoted with either quote, and the browser decodes it back to the same policy.
 *  - Inside `<style>` the end tag is defused (`</style` → `<\/style`, `safeStyle`), so nothing can close the element; every other `<` stays
 *    (range queries such as `@media (width < 600px)`). A NUL becomes U+FFFD.
 *  - Footer text is a CSS string: `\`, `"`, `<` and line breaks are escaped. Colour values are
 *    literals; `{ } ; < > " ' \` and line breaks are stripped from them so a value cannot leave
 *    its declaration. `@page` takes literal colours only, never `var()`: the page context does not
 *    inherit custom properties.
 *  - `contentHtml` is trusted markup (the rendered note); the caller owns it, `csp` is the net.
 */

import { escapeHtmlAttr } from "./html-escape";

export interface PrintDocumentInput {
  /** The collected document CSS. */
  css: string;
  /** CSS that must win over `css` (profile, pagination, `@page`). */
  extraCss?: string;
  htmlClass: string;
  bodyClass: string;
  bodyStyle: string;
  lang: string;
  contentHtml: string;
  /** Content-Security-Policy value, put in a `<meta>` before the first `<style>`. */
  csp: string;
}

/** CSS for a `<style>` element: only the end tag is defused (`</style` → `<\/style`), every other `<` stays (`@media (width < 600px)` must
 *  keep working). NUL becomes U+FFFD as the HTML parser would make it, so a digest of this text matches what the browser hashes. */
export function safeStyle(css: string): string {
  return css.replace(/\0/g, "\ufffd").replace(/<\/(?=style)/gi, "<\\/");
}

export function buildPrintDocument(input: PrintDocumentInput): string {
  const styles = [input.css, input.extraCss ?? ""]
    .filter((c) => c !== "")
    .map((c) => `<style>${safeStyle(c)}</style>`)
    .join("\n");
  return (
    "<!doctype html>\n" +
    `<html class="${escapeHtmlAttr(input.htmlClass)}" lang="${escapeHtmlAttr(input.lang)}">\n` +
    "<head>\n<meta charset=\"utf-8\">\n" +
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtmlAttr(input.csp)}">\n` +
    (styles === "" ? "" : styles + "\n") +
    "</head>\n" +
    `<body class="${escapeHtmlAttr(input.bodyClass)}" style="${escapeHtmlAttr(input.bodyStyle)}">${input.contentHtml}</body>\n</html>\n`
  );
}

export interface PageCssInput {
  size: "A4" | "Letter";
  marginMm: number;
  /** False when the shell is too old for `@page` margin boxes: no background, no numbers, no footer. */
  marginBoxes: boolean;
  /** Literal colour for the page background (never `var()`). */
  background?: string;
  pageNumbers?: boolean;
  numberColor?: string;
  footer?: { left?: string; right?: string };
}

function literal(value: string): string {
  return value.replace(/[{};<>"'\\\r\n]/g, "").trim();
}

function cssString(text: string): string {
  const body = text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\3C ").replace(/[\r\n]+/g, " ");
  return `"${body}"`;
}

export function pageCss(input: PageCssInput): string {
  const parts: string[] = [`size: ${input.size};`, `margin: ${input.marginMm}mm;`];
  if (input.marginBoxes) {
    const bg = input.background === undefined ? "" : literal(input.background);
    if (bg !== "") parts.push(`background: ${bg};`);
    const color = input.numberColor === undefined ? "" : literal(input.numberColor);
    const box = (name: string, content: string): string =>
      `@${name} { content: ${content};${color !== "" ? ` color: ${color};` : ""} font-size: 9pt; }`;
    if (input.pageNumbers) parts.push(box("bottom-center", 'counter(page) " / " counter(pages)'));
    if (input.footer?.left) parts.push(box("bottom-left", cssString(input.footer.left)));
    if (input.footer?.right) parts.push(box("bottom-right", cssString(input.footer.right)));
  }
  return `@page { ${parts.join(" ")} }`;
}

/** Major version of the Chromium named in a user agent, `null` when there is none. */
export function chromiumMajor(userAgent: string): number | null {
  const m = /Chrome\/(\d+)/.exec(userAgent);
  return m && m[1] !== undefined ? Number(m[1]) : null;
}

/** `@page` margin boxes (page numbers, footers) and the page background need Chromium 131. */
export function supportsPageMarginBoxes(userAgent: string): boolean {
  const major = chromiumMajor(userAgent);
  return major !== null && major >= 131;
}
