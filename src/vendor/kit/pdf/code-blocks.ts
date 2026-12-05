// vendored from obsidian-kit@0.131.0, src/pure/pdf/code-blocks.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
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

// Opening fence: optional indent, 3+ backticks or tildes, optional language.
const OPEN_RE = /^(\s*)(`{3,}|~{3,})(\S*)\s*$/;

export function extractCodeBlocks(md: string, prefix: string): { markdown: string; codes: ExtractedCode[] } {
  const lines = md.split('\n');
  const out: string[] = [];
  const codes: ExtractedCode[] = [];
  let i = 0;
  // Shortest fence length per fence character that found no closing line. A later fence of the same character at least as long has fewer lines to look
  // at and needs a closer at least as long, so it cannot close either: skipping its scan keeps a run of unclosed fences linear instead of quadratic.
  const unclosedFrom = new Map<string, number>();

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const open = OPEN_RE.exec(line);
    if (!open) { out.push(line); i++; continue; }

    const indent = open[1] ?? '';
    const fence = open[2] ?? '';
    const lang = open[3];
    // Closing fence: same char, at least as long, nothing else on the line. This is what
    // keeps a ``` inside a ````-block from ending it early.
    const char = fence.charAt(0);
    const knownUnclosed = (unclosedFrom.get(char) ?? Infinity) <= fence.length;
    const close = new RegExp(`^\\s*${char}{${fence.length},}\\s*$`);
    let j = knownUnclosed ? lines.length : i + 1;
    while (j < lines.length && !close.test(lines[j] ?? '')) j++;
    if (j >= lines.length && !knownUnclosed) unclosedFrom.set(char, Math.min(unclosedFrom.get(char) ?? Infinity, fence.length));

    // Unclosed fence: not a code block. Leave the line as-is so the renderer decides.
    if (j >= lines.length) { out.push(line); i++; continue; }

    const body = lines.slice(i + 1, j).map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l));
    codes.push({ lang: lang || undefined, text: body.join('\n') });
    // A fenced block can interrupt a paragraph in CommonMark/Obsidian, so a placeholder hugging
    // adjacent text renders as part of that paragraph (soft break) instead of a lone one — and
    // consumers resolve only a lone placeholder, so the code would be dropped silently. Pad with
    // blank lines on both sides (unless already blank) to force it into its own block; extra
    // blank lines are harmless in Markdown. Logic taken from epub-exporter.
    if (out.length > 0 && out[out.length - 1] !== '') out.push('');
    out.push(indent + codePlaceholder(prefix, codes.length - 1));
    const nextLine = lines[j + 1];
    if (nextLine !== undefined && nextLine !== '') out.push('');
    i = j + 1;
  }

  return { markdown: out.join('\n'), codes };
}
