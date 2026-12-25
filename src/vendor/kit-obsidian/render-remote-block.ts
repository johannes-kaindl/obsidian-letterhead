// vendored from obsidian-kit@0.170.0, src/obsidian/render-remote-block.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// render-remote-block.ts — eine Notiz für einen Export zeichnen, ohne dass der Browser dabei eine Netz-Adresse abruft. `withRenderedNote({ …, remote: "block" })` schaltet es ein; dieses Modul trägt die Regeln.
//
// Warum: Gezeichnet wird am Dokument, dort lädt der Browser jede Adresse, sobald das Element steht. Gemessen 2026-12-23 (Obsidian 1.16.2, lokaler Server): 21 von 21 Adressen ohne Schutz. Ein Export über viele fremde Notizen ruft damit
// lauter Seiten auf, die niemand angesehen hat (Zählpixel). Herkunft: `apps/hypertext-exporter/obsidian/render.ts` (Welle 50, Urteile 16 und 17), gehoben für epub-exporter.
//
// Zwei Schichten:
//   (1) Im TEXT wird stillgelegt, was schon beim ERZEUGEN lädt ({@link disarmCreationLoads}): jede rohe Marke mit Netz-Adresse (außer dem Ziel eines `<a>`), ein Mermaid-Block, der wirklich lädt (er wird zu `text`), Bild-Markdown auf Video-Seiten
//       (Obsidian macht daraus sofort ein `iframe`; es wird ein Link) und Formeln mit MathJax-Befehlen, die laden können. Bei `img`, `video`, `audio` und `source` wandert nur die Adresse nach `data-okit-remote-*`, das Element bleibt.
//       Ein erst aus Makros zusammengesetztes `url(` sieht nur Schicht 2.
//   (2) Was der Renderer erzeugt, nimmt ein Beobachter am Host weg ({@link watchRemote}); der Rückruf läuft als Mikroaufgabe nach dem Einfügen und kommt dem Laden zuvor (gemessen an `<img>`, `<video>`, `<audio>`, `source`, `srcset`).
//
// Der Verbraucher entscheidet, was an der Stelle eines Netzbildes steht: {@link takeParkedAddress} gibt die geparkte Adresse her. Wer es übergeht, behält ein leeres Bild ({@link BLANK_IMAGE}).
//
// Grenzen: Belegt ist die Sperre am Rechner. In WebKit (iPhone, iPad) lud ein gewöhnliches Netzbild trotz (2) in 12 von 12 Läufen (Welle 50, Urteil 49; an einem Gerät nicht gemessen).
// Außerdem gilt: (1) liest nur den Text dieser Notiz, nicht den einer eingebetteten. Steht dort `<video poster="https://…">`, ein Stil mit `url()` oder ein Bild-Markdown auf YouTube oder X, lädt es einmal, bevor (2) es wegnimmt.
// `dom-guard` taugt hier nicht: Er ist für Modelltext, und sein zweiter Durchgang nimmt auch lokale Bildquellen weg.
import { imageSourceKind } from "../kit/image-source";
import { scanHtml, type HtmlTag } from "../kit/html-scan";
import { findInlineCodeSpans } from "../kit/code-spans";
import { decodeEntities } from "../kit/decode-entities";
import { listAllFences } from "../kit/fences";
import { cssLoadsRemote, isLocalRef, LOADING_ATTRS, neutralizeRemoteResources, SRCSET_ATTRS } from "../kit/safe-markdown";
import { neutralizeRemoteResourcesInTree } from "../kit/remote-resources";

const PARKED_PREFIX = "data-okit-remote-";

const TAG_WINDOW = 256;
const LINE_PREFIX = /^(?:[ \t]*>)*/;
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
const HTML_LINE = /^(?:[ \t]*>)*[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?<[a-zA-Z/!?]/;
const RAW_BLOCK = /<(\/?)(?:pre|script|style|textarea)(?=[\s/>]|$)/gi;
const VIDEO_HOST = String.raw`\s*<?\s*(?:https?:)?\/\/(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be|twitter\.com|x\.com)(?=[\/?#)>\s]|$)`;

const indentOf = (text: string): number => (/^[ \t]*/.exec(text)?.[0] ?? '').replace(/\t/g, '    ').length;
const firstUrl = (text: string): string => /(?:https?:)?\/\/[^\s"'()<>,]+/i.exec(text)?.[0] ?? text.slice(0, 200);
/** `getUrl(` oder `curl(` sind andere Namen und laden nichts; ein Bindestrich davor zählt als Grenze (`-webkit-image-set(`). */
const cssRemote = (value: string): boolean => cssLoadsRemote(decodeEntities(value, 'html').replace(/([a-z0-9_])(?:url|src|image-set)\(/gi, '$1('), false);

/** Die Marke, die bei `at` beginnt; `null`, wenn dort keine steht. Das Fenster wächst mit der Marke; ist das Budget für lange Marken verbraucht, `'over'`. */
function tagAt(text: string, at: number, budget: { left: number }): { tag: HtmlTag; source: string } | 'over' | null {
  for (let width = TAG_WINDOW; ; width *= 4) {
    if (width > TAG_WINDOW * 16 && (budget.left -= width) < 0) return 'over';
    const part = text.slice(at, at + width);
    const tag = scanHtml(part).tags[0];
    if (tag !== undefined && !tag.closed && at + width < text.length) continue;
    return tag === undefined || tag.from !== 0 ? null : { tag, source: part.slice(0, tag.to) };
  }
}

/** Lädt die Marke etwas aus dem Netz? Beim `<a>` zählt sein Ziel nicht (es braucht einen Klick), ein `style` daran schon. */
function tagLoads(tag: HtmlTag, source: string): boolean {
  if (tag.closing) return false;
  const link = tag.name === 'a' || tag.name === 'area';
  if (tag.attributes.some((a) => cssRemote(a.value))) return true;
  if (link) return false;
  if (tag.name === 'style') return true;
  const remote = (value: string): boolean => !isLocalRef(decodeEntities(value, 'html'), false);
  return tag.attributes.some((a) =>
    (LOADING_ATTRS.has(a.name) && remote(a.value)) ||
    (SRCSET_ATTRS.has(a.name) && a.value.split(/[\s,]+/).some((t) => t !== '' && remote(t))) ||
    ((a.name === 'href' || a.name === 'xlink:href') && remote(a.value))) || neutralizeRemoteResources(source) !== source;
}

/** Elemente, deren Adresse der Verbraucher zu einem Hinweis mit Link machen kann ({@link takeParkedAddress}). */
const PARKABLE = new Set(['img', 'video', 'audio', 'source']);

/** Die Marke mit geparkter Netz-Adresse (`data-okit-remote-src` bzw. `-poster`); `null`, wenn sie danach noch etwas lädt oder nicht so eindeutig ist, dass man sie umschreiben darf. */
function parked(tag: HtmlTag, source: string): string | null {
  if (!tag.closed || !PARKABLE.has(tag.name) || source.indexOf('<', 1) !== -1) return null;
  const remote = (value: string): boolean => imageSourceKind(decodeEntities(value, 'html')) === 'remote';
  let out = `<${tag.name}`;
  let src = '';
  let ownSrc = false;
  for (const a of tag.attributes) {
    const raw = a.from === a.to ? '' : `=${source.slice(a.from, a.to)}`;
    if (a.name === 'srcset') {
      src ||= a.value.split(/[\s,]+/).find(remote) ?? '';
      if (src === '') out += ` ${a.name}${raw}`;
    } else if ((a.name === 'src' || a.name === 'poster') && remote(a.value)) out += ` ${PARKED_PREFIX}${a.name}${raw}`;
    else {
      ownSrc ||= a.name === 'src';
      out += ` ${a.name}${raw}`;
    }
  }
  if (src !== '' && !out.includes(` ${PARKED_PREFIX}src=`)) out += ` ${PARKED_PREFIX}src="${src.replace(/"/g, '&quot;')}"`;
  // Ohne Quelle meldet ein Bild nie `load` (siehe `BLANK_IMAGE`).
  if (tag.name === 'img' && !ownSrc) out += ` src="${BLANK_IMAGE}"`;
  out += tag.selfClosing ? ' />' : '>';
  const after = scanHtml(out).tags[0];
  return after === undefined || tagLoads(after, out) ? null : out;
}

/** Die Stellen aller ladenden Marken in `text`, jedes `<` für sich gelesen (eine nie geschlossene Quote verschluckt so keine folgende Marke). Was zu teuer zu lesen ist, gilt als ladend. */
function loadingTags(text: string): { at: number; source: string; tag?: HtmlTag }[] {
  const out: { at: number; source: string; tag?: HtmlTag }[] = [];
  const budget = { left: 4 * text.length + 1_000_000 };
  for (const m of text.matchAll(/<(?=[a-zA-Z])/g)) {
    const hit = tagAt(text, m.index, budget);
    if (hit === 'over') out.push({ at: m.index, source: text.slice(m.index, m.index + 200) });
    else if (hit !== null && tagLoads(hit.tag, hit.source)) out.push({ at: m.index, source: hit.source, tag: hit.tag });
  }
  return out;
}

/** Lädt der Mermaid-Block wirklich? Bildform `img:`, Bild-Markdown, HTML-Marke, `url()` oder `@import`; eine Adresse in Knotentext, Kommentar, `click` oder Titel lädt nicht. */
export function mermaidLoadsRemote(body: string): boolean {
  for (const m of body.matchAll(/\bimg["']?\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s,}]+))/gi)) {
    if (!isLocalRef(m[1] ?? m[2] ?? m[3] ?? '', false)) return true;
  }
  return /!\[[^\]\n]*\]\(\s*<?\s*(?:https?:)?\/\//i.test(body) || cssRemote(body) || loadingTags(body).length > 0;
}

/** Zeilen, die Code sind und wörtlich bleiben: Zäune (auch in Liste und Zitat) und eingerückte Blöcke. In einem HTML-Block ist nichts davon Code. Mermaid-Zäune, die laden, werden hier zu `text`. */
function codeLines(lines: string[], markdown: string, onRemoved: (ref: string) => void): { code: Set<number>; html: Set<number> } {
  const code = new Set<number>();
  const html = new Set<number>();
  const fences = new Map(listAllFences(markdown).map((f) => [f.openLine, f]));
  let inHtml = false;
  let raw = 0;
  let afterBlank = true;
  let inIndented = false;
  let listColumn = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const rest = line.replace(LINE_PREFIX, '').replace(/\r$/, '');
    if (rest.trim() === '') {
      inHtml = false;
      afterBlank = true;
      if (raw > 0) html.add(i);
      continue;
    }
    const fence = fences.get(i);
    // Ein ladender Mermaid-Block wird auch dann still gelegt, wenn er scheinbar in einem HTML-Block steht: die Absatzregeln hier sind gröber als die von Obsidian.
    if (fence !== undefined && /^mermaid(?![\w-])/.test(fence.lang) && mermaidLoadsRemote(fence.body)) {
      lines[i] = line.replace(/mermaid/i, 'text');
      onRemoved(firstUrl(fence.body));
    }
    if (fence !== undefined && !inHtml && raw === 0) {
      for (let k = i; k <= fence.closeLine; k++) code.add(k);
      i = fence.closeLine;
      afterBlank = true; // nach Zaun und Überschrift darf ein eingerückter Block ohne Leerzeile folgen
      continue;
    }
    const indent = indentOf(/^[ \t]*>/.test(line) ? rest.replace(/^ /, '') : rest); // hinter `>` gehört ein Leerzeichen zum Zitat
    if (!inHtml && raw === 0 && (afterBlank || inIndented) && indent >= listColumn + 4) {
      code.add(i);
      inIndented = true;
      afterBlank = false;
      continue;
    }
    inIndented = false;
    const marker = LIST_MARKER.exec(rest)?.[0] ?? (/^\[\^[^\]]+\]:/.test(rest) ? '    ' : undefined); // eine Fußnote rückt ihre Absätze wie ein Listenpunkt ein
    if (marker !== undefined) listColumn = Math.max(listColumn, marker.length);
    else if (indent === 0 && afterBlank) listColumn = 0;
    afterBlank = /^#{1,6}[ \t]/.test(rest);
    if (HTML_LINE.test(line)) inHtml = true;
    if (inHtml || raw > 0) html.add(i);
    for (const m of line.matchAll(RAW_BLOCK)) raw = m[1] === '/' ? Math.max(0, raw - 1) : raw + 1;
  }
  return { code, html };
}

/** Zahl der `$`-Läufe ohne `\\` davor (ohne Lookbehind, iOS vor 16.4 kennt keinen). */
const dollarRuns = (text: string): number => text.replace(/\\\$/g, ' ').match(/\$+/g)?.length ?? 0;

/** Die Code-Spannen einer Textzeile. Je Zeile gelesen: eine Spanne über Zeilen gilt als Text. */
function spansOf(line: string): { start: number; end: number }[] {
  const table = /^(?:[ \t]*>)*[ \t]*\|/.test(line);
  return findInlineCodeSpans(line).filter((s) => !table || !line.slice(s.start, s.end).replace(/\\\|/g, '').includes('|'));
}

const normalizedLabel = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** Ein Stück Text ohne Code-Zeilen: ladende Marken werden geparkt oder verlieren ihr `<`, Bild-Markdown auf Video-Seiten sein `!`. */
function disarmProse(lines: string[], htmlLines: ReadonlySet<number>, offset: number, labels: ReadonlySet<string>, onRemoved: (ref: string) => void): string[] {
  const text = lines.join('\n');
  // Nur zum Lesen: das `>` am Zeilenanfang schließt im Zitat keine Marke. Gleiche Länge, also gleiche Stellen.
  const seen = lines.map((l) => l.replace(LINE_PREFIX, (p) => p.replace(/>/g, ' '))).join('\n');
  // Ein Backtick in einer Marke (`title="`"`) öffnet keine Code-Spanne; dann zählt im ganzen Stück keine.
  const budget = { left: 4 * text.length + 1_000_000 };
  const tagHoldsBacktick = text.includes('`') && Array.from(seen.matchAll(/<(?=[a-zA-Z])/g)).some((m) => {
    const hit = tagAt(seen, m.index, budget);
    return hit === 'over' || (hit !== null && hit.tag.closed && hit.source.includes('`'));
  });
  const spans: { start: number; end: number }[] = [];
  let at = 0;
  lines.forEach((line, i) => {
    if (!tagHoldsBacktick && !htmlLines.has(offset + i)) for (const s of spansOf(line)) spans.push({ start: at + s.start, end: at + s.end });
    at += line.length + 1;
  });
  const inCode = (pos: number): boolean => {
    let low = 0; // Spannen sind geordnet und überlappen nicht
    for (let high = spans.length; low < high;) {
      const mid = (low + high) >> 1;
      if ((spans[mid]?.end ?? 0) <= pos) low = mid + 1;
      else high = mid;
    }
    return pos >= (spans[low]?.start ?? Infinity);
  };
  const edits: { at: number; remove: number; insert: string }[] = [];
  const parkedRanges: { from: number; to: number }[] = [];
  for (const hit of loadingTags(seen)) {
    if (inCode(hit.at)) continue;
    const rewritten = hit.tag === undefined || text.slice(hit.at, hit.at + hit.source.length) !== hit.source ? null : parked(hit.tag, hit.source);
    if (rewritten !== null) {
      // Keine Meldung hier: die Adresse steht noch im Baum, der Verbraucher nennt sie.
      edits.push({ at: hit.at, remove: hit.source.length, insert: rewritten });
      parkedRanges.push({ from: hit.at, to: hit.at + hit.source.length });
      continue;
    }
    edits.push({ at: hit.at, remove: 1, insert: '&lt;' });
    onRemoved(firstUrl(hit.source));
  }
  let range = 0;
  const strip = (at: number): void => {
    while ((parkedRanges[range]?.to ?? Infinity) <= at) range++;
    if (inCode(at) || at >= (parkedRanges[range]?.from ?? Infinity)) return;
    edits.push({ at, remove: 1, insert: '' });
    onRemoved(firstUrl(text.slice(at, at + TAG_WINDOW * 16)));
  };
  for (const m of text.matchAll(new RegExp(String.raw`!(?=\[(?:[^\[\]\n]|\[[^\[\]\n]*\])*\]\(${VIDEO_HOST})`, 'gi'))) strip(m.index);
  if (labels.size > 0) {
    range = 0;
    for (const m of text.matchAll(/!(?=\[([^[\]\n]*)\](?:\[([^[\]\n]*)\]|(?![([])))/g)) {
      if (labels.has(normalizedLabel(m[2] || (m[1] ?? '')))) strip(m.index);
    }
  }
  let out = '';
  let done = 0;
  for (const e of edits.sort((a, b) => a.at - b.at)) {
    out += text.slice(done, e.at) + e.insert;
    done = e.at + e.remove;
  }
  return (out + text.slice(done)).split('\n');
}

/** Legt im Text still, was beim Zeichnen lädt (Schicht 1, siehe Kopf). `onRemoved` bekommt jede Adresse, die danach nirgends mehr steht; `onFormulas` läuft, wenn die Formeln der Notiz als Quelltext stehen bleiben. */
export function disarmCreationLoads(markdown: string, onRemoved: (ref: string) => void, onFormulas: () => void): string {
  const lines = markdown.split('\n');
  const { code, html } = codeLines(lines, markdown, onRemoved);
  // Referenz-Definitionen, die auf eine Video-Seite zeigen.
  const definition = new RegExp(String.raw`^(?:[ \t]*>)*[ \t]*\[([^\]\n]+)\]:${VIDEO_HOST}`, 'i');
  const labels = new Set<string>();
  for (const line of lines) {
    const label = definition.exec(line)?.[1];
    if (label !== undefined) labels.add(normalizedLabel(label));
  }
  // Neue Liste statt `splice(…, ...rows)`: die Argumentliste eines Aufrufs ist begrenzt (ab etwa 125.000 Zeilen ein Wurf).
  const out: string[] = [];
  for (let i = 0; i < lines.length;) {
    if (code.has(i)) {
      out.push(lines[i] ?? '');
      i++;
      continue;
    }
    let end = i;
    while (end < lines.length && !code.has(end)) end++;
    for (const row of disarmProse(lines.slice(i, end), html, i, labels, onRemoved)) out.push(row);
    i = end;
  }
  return disarmFormulas(out, onFormulas);
}

/**
 * MathJax lädt aus der Formel selbst. Alles oder nichts, wie `safe-markdown`: gibt es einen Auslöser (dessen Urteil, an `$x$` abgelesen) und dazu `url()` oder `mmlToken`, wird jedes `$` zu `＄` (nur `\newcommand` & Co. kostet keine Formeln).
 * Code zählt nicht. Eine Code-Spanne hinter einer offenen Formel (ungerade Zahl von `$`- oder `$$`-Läufen im Absatz davor) ist keine.
 */
function disarmFormulas(lines: string[], onDisarmed: () => void): string {
  const { code } = codeLines([...lines], lines.join('\n'), () => {});
  let open = false;
  const parts = lines.map((line, i) => {
    if (code.has(i) || line.trim() === '') {
      open = false;
      return [{ text: line, code: code.has(i) }];
    }
    const out: { text: string; code: boolean }[] = [];
    let done = 0;
    for (const span of spansOf(line)) {
      const before = line.slice(done, span.start);
      for (let n = dollarRuns(before); n > 0; n--) open = !open;
      out.push({ text: before, code: false }, { text: line.slice(span.start, span.end), code: !open });
      done = span.end;
    }
    const tail = line.slice(done);
    for (let n = dollarRuns(tail); n > 0; n--) open = !open;
    out.push({ text: tail, code: false });
    return out;
  });
  const prose = parts.map((p) => p.filter((x) => !x.code).map((x) => x.text).join(' ')).join('\n').split('\u0000').join('');
  const loads = (/mmlToken/.test(prose) || cssRemote(prose)) && !neutralizeRemoteResources(`$x$\n\n${prose}`).startsWith('$');
  if (!loads || !prose.includes('$')) return lines.join('\n');
  onDisarmed();
  return parts.map((p) => p.map((x) => (x.code ? x.text : x.text.replace(/\$/g, '\uFF04'))).join('')).join('\n');
}

const PARKED_SLOTS: ReadonlyArray<readonly [selector: string, attr: 'src' | 'poster']> = [['img, video, audio, video source, audio source', 'src'], ['video', 'poster']];

/** Ein Pixel als Ersatzquelle eines Bildes: ohne Quelle meldet es nie `load`, und Obsidians Zeichner wartet bis zur Frist (gemessen 2026-12-23: `render.timeout` 10 s). */
export const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Ein Bild ohne eigene Quelle in einem `<picture>`, dessen Quellen alle aus dem Netz kommen: Die Adresse wandert an das Bild, es bekommt den Platzhalter. Sonst wartet Obsidian in einer eingebetteten Notiz auf das `load`
 *  eines Bildes, dem gerade die Quelle genommen wurde (gemessen 2026-12-24, Obsidian 1.16.2: 10 s bis zur Frist, ohne die Sperre nicht). */
function parkPictures(root: Element): void {
  const around = root.closest('picture');
  for (const picture of [...(around === null ? [] : [around]), ...Array.from(root.querySelectorAll('picture'))]) {
    const img = picture.querySelector('img');
    if (img === null || img.hasAttribute('src') || img.hasAttribute('srcset')) continue;
    const sources = Array.from(picture.querySelectorAll('source'));
    const sets = sources.map((s) => s.getAttribute('srcset') ?? s.getAttribute(`${PARKED_PREFIX}src`) ?? '').filter((set) => set.trim() !== '');
    const remotes = sets.map((set) => set.split(/[\s,]+/).find((t) => imageSourceKind(t) === 'remote'));
    const address = remotes[0];
    if (address === undefined || remotes.includes(undefined)) continue;
    for (const s of sources) { s.removeAttribute('srcset'); s.removeAttribute(`${PARKED_PREFIX}src`); }
    img.setAttribute(`${PARKED_PREFIX}src`, address);
    img.setAttribute('src', BLANK_IMAGE);
  }
}

/** Netz-Adressen der Medien unter `root` nach `data-okit-remote-*` legen, den Rest der Fernquellen entfernt das Kit. */
function blockRemote(root: Element, onRemoved: (ref: string) => void): void {
  for (const [selector, attr] of PARKED_SLOTS) {
    for (const el of [root, ...Array.from(root.querySelectorAll(selector))]) {
      if (!el.matches(selector)) continue;
      const image = el.tagName === 'IMG';
      const set = image ? (el.getAttribute('srcset') ?? '') : '';
      const own = el.getAttribute(attr) ?? '';
      const value = imageSourceKind(own) === 'remote' ? own : (set.split(/[\s,]+/).find((t) => imageSourceKind(t) === 'remote') ?? '');
      if (value === '') continue;
      el.setAttribute(`${PARKED_PREFIX}${attr}`, value);
      if (image) {
        el.removeAttribute('srcset');
        el.setAttribute('src', BLANK_IMAGE);
      } else el.removeAttribute(attr);
    }
  }
  parkPictures(root);
  for (const r of neutralizeRemoteResourcesInTree(root).removed) onRemoved(r.ref);
}

/** Die geparkte Netz-Adresse eines Mediums (`null` ohne); das Merk-Attribut ist danach weg. */
export function takeParkedAddress(el: Element, attr: "src" | "poster" = "src"): string | null {
  const parked = el.getAttribute(`${PARKED_PREFIX}${attr}`);
  el.removeAttribute(`${PARKED_PREFIX}${attr}`);
  return parked;
}

/** Schicht 2: nimmt unter `host` jede Netz-Adresse weg, sobald sie dort steht, auch eine später gesetzte. Die Rückgabe meldet den Beobachter ab. */
export function watchRemote(host: HTMLElement, onRemoved: (ref: string) => void): () => void {
  const clean = (el: Element): void => {
    try {
      blockRemote(el, onRemoved);
    } catch {
      // Lieber ein fehlender Block als eine Anfrage; der Host selbst bleibt, leer.
      if (el === host) host.replaceChildren();
      else el.remove();
    }
  };
  const Observer = (host.ownerDocument.defaultView as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver;
  const obs = new Observer((records) => {
    const targets = new Set<Element>();
    for (const r of records) {
      const el = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
      if (el !== null) targets.add(el);
    }
    for (const el of targets) clean(el);
  });
  obs.observe(host, { childList: true, subtree: true, attributes: true, characterData: true });
  return () => { obs.disconnect(); };
}
