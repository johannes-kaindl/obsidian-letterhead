// vendored from obsidian-kit@0.171.0, src/pure/pdf/code-blocks.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { listAllFences } from '../fences';

export interface ExtractedCode {
  lang?: string;
  text: string;
}

export function codePlaceholder(prefix: string, i: number): string {
  return `${prefix}${i}`;
}

/** Index of the placeholder this text is, or null. Counterpart to codePlaceholder(). */
export function parseCodePlaceholder(text: string, prefix: string): number | null {
  const re = new RegExp(`^${prefix}(\\d+)$`);
  const m = re.exec(text.trim());
  return m ? Number(m[1]) : null;
}

/** Wo ein herausgenommener Block im Text stand (Zeilen ab 0). `whole`: Steht seine erste Zeile in einem Kommentar, einer Formel oder eingerücktem Code, dann auch die letzte. */
export interface CodeSpan {
  open: number;
  close: number;
  whole: boolean;
}

/** Womit ein Kommentar, eine Formel oder ein HTML-Block aufhört. */
const REGION_END = /%%|-->|\$\$|<\/|\?>|\]\]>/;
const indentOf = (line: string): number => line.length - line.trimStart().length;

export function codeSpan(lines: readonly string[], open: number, close: number): CodeSpan {
  const indent = indentOf(lines[open] ?? '');
  return { open, close, whole: lines.slice(open + 1, close).every((l) => !REGION_END.test(l) && (l.trim() === '' || indentOf(l) >= indent)) };
}

/** Fertig, oder welche Zeilen beim nächsten Zeichnen im Text bleiben sollen. */
export type Drawn<T> = { done: T } | { leave: readonly number[] };

/**
 * Zeichnet eine Notiz, bis jeder herausgenommene Block seinen Platz gefunden hat. Ein Zaun in einem Kommentar, einer Formel oder eingerücktem Code ist für Obsidian keiner. Wird er trotzdem herausgenommen, fehlt sein Platzhalter im
 * Baum, und mit dem Block alles, was dahinter bis zum nächsten Zaun steht. Was Obsidian als Zaun liest, sagt nur der gebaute Baum; deshalb bleibt ein solcher Zaun beim nächsten Zeichnen im Text (`leave`: Zeilen ab 0).
 * `draw` gibt `leave`, wenn etwas fehlt ({@link codeLinesToLeave}); bei `last` nimmt sie, was da ist. Fast jede Notiz ist nach dem ersten Mal fertig (gemessen an 5.094 Dateien mit einem Zaun).
 */
export async function drawWithCode<T>(draw: (leave: ReadonlySet<number>, last: boolean) => Promise<Drawn<T>>, draws = 6): Promise<T> {
  const leave = new Set<number>();
  for (let n = 1; ; n++) {
    const result = await draw(leave, n >= draws);
    if ('done' in result) return result.done;
    for (const line of result.leave) leave.add(line);
  }
}

/** Die Zeilen, die im Text bleiben sollen, weil ihr Block im Baum fehlt (`found`: die Nummern der gefundenen). Vor dem ersten fehlenden steht noch der Text der Notiz, er liegt also sicher in einem Kommentar oder Ähnlichem. Endet das im
 *  Block selbst, sind die Zäune danach falsch gepaart, und erst das nächste Zeichnen sagt mehr. */
export function codeLinesToLeave(spans: readonly CodeSpan[], found: ReadonlySet<number>): number[] {
  const lines: number[] = [];
  for (const [i, span] of spans.entries()) {
    if (found.has(i)) continue;
    lines.push(span.open);
    if (!span.whole) break;
    lines.push(span.close);
  }
  return lines;
}

/** Die Nummern der Platzhalter, die im gebauten Baum allein in einem Absatz stehen: für {@link codeLinesToLeave}. Obsidian behält die Leerzeichen eines Platzhalters unter einem Listenpunkt; sie fallen hier weg, danach steht er bloß da. */
export function settlePlaceholders(root: ParentNode, prefix: string): Set<number> {
  const found = new Set<number>();
  for (const p of Array.from(root.querySelectorAll('p'))) {
    const index = parseCodePlaceholder(p.textContent ?? '', prefix);
    if (index === null) continue;
    p.textContent = codePlaceholder(prefix, index);
    found.add(index);
  }
  return found;
}

// The opening line of a fence that stands on its own: indent, fence, first word of what follows (`js title="a"` is `js`).
const OPEN_RE = /^(\s*)(?:`{3,}|~{3,})\s*(\S*)/;

/**
 * Takes the fenced blocks out. What a fence is, says the reader of code-kit, as in `pure/export-prepare`; a pattern of its own missed ```` ```js title="a" ````, took its closing line for an opening one, and the next block reached too far.
 * A fence behind a list marker or in a quote stays in the text, and so does one that is never closed: Obsidian draws them.
 * `spans[i]` ist die Stelle von `codes[i]`; die Zeilen in `leave` gelten nicht als Zaun ({@link drawWithCode}).
 */
export function extractCodeBlocks(md: string, prefix: string, leave: ReadonlySet<number> = new Set()): { markdown: string; codes: ExtractedCode[]; spans: CodeSpan[] } {
  const lines = md.split('\n');
  const out: string[] = [];
  const codes: ExtractedCode[] = [];
  const spans: CodeSpan[] = [];
  const fences = new Map(listAllFences(leave.size === 0 ? md : lines.map((l, n) => (leave.has(n) ? l.replace(/`{3,}|~{3,}/g, 'x') : l)).join('\n')).map((f) => [f.openLine, f]));
  let i = 0;
  while (i < lines.length) {
    const fence = fences.get(i);
    const open = fence?.closed ? OPEN_RE.exec(lines[i] ?? '') : null;
    // Unclosed, behind a list marker or in a quote: the lines stay as they are, so the renderer decides.
    if (!fence || !open) {
      const last = fence?.closed ? fence.closeLine : i;
      for (; i <= last; i++) out.push(lines[i] ?? '');
      continue;
    }
    const indent = open[1] ?? '';
    const close = fence.closeLine;
    codes.push({ lang: open[2] || undefined, text: lines.slice(i + 1, close).map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n') });
    spans.push(codeSpan(lines, i, close));
    // A fenced block can interrupt a paragraph in CommonMark/Obsidian, so a placeholder hugging
    // adjacent text renders as part of that paragraph (soft break) instead of a lone one — and
    // consumers resolve only a lone placeholder, so the code would be dropped silently. Pad with
    // blank lines on both sides (unless already blank) to force it into its own block; extra
    // blank lines are harmless in Markdown. Logic taken from epub-exporter.
    if (out.length > 0 && out[out.length - 1] !== '') out.push('');
    out.push(indent + codePlaceholder(prefix, codes.length - 1));
    const nextLine = lines[close + 1];
    if (nextLine !== undefined && nextLine !== '') out.push('');
    i = close + 1;
  }
  return { markdown: out.join('\n'), codes, spans };
}
