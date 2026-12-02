// vendored from obsidian-kit@0.116.0, src/pure/pdf/callout-kinds.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/callout-kinds.ts
// Callout-Typen für den PDF-Vektorweg: Alias-Tabelle und Standardfarben. Rein, kein DOM.
// Herkunft: die dreizehn Grundtypen und ihre Aliase der Obsidian-Dokumentation (Callouts) und die Standardfarben von Obsidians `app.css`
// (gemessen im Pilot callout-dom, Obsidian 1.15.1, 2026-12-02: der Wert in `data-callout` ist der geschriebene Typ in Kleinschreibung, der Alias bleibt also erhalten,
// `[!hint]` kommt als `hint` an, nicht als `tip`). Ein unbekannter Typ (`[!meinTyp]` → `meintyp`) bekommt in Obsidian die Farbe von `note`; hier ebenso.
// Die Farben sind die Hellmodus-Werte, weil ein PDF ein Papierdokument ist; ein Träger setzt eigene über `LayoutOptions.callout.colors`.

/** Alias → Grundtyp. Ein Grundtyp steht nicht als Schlüssel (er ist sein eigener). */
export const CALLOUT_ALIASES: Readonly<Record<string, string>> = {
  summary: 'abstract', tldr: 'abstract',
  hint: 'tip', important: 'tip',
  check: 'success', done: 'success',
  help: 'question', faq: 'question',
  caution: 'warning', attention: 'warning',
  fail: 'failure', missing: 'failure',
  error: 'danger',
  cite: 'quote',
};

/** Grundtyp → Farbe (`#rrggbb`). */
export const CALLOUT_COLORS: Readonly<Record<string, string>> = {
  note: '#086ddd', info: '#086ddd', todo: '#086ddd',
  abstract: '#00bfbc', tip: '#00bfbc',
  success: '#08b94e',
  question: '#ec7500', warning: '#ec7500',
  failure: '#e93147', danger: '#e93147', bug: '#e93147',
  example: '#7852ee',
  quote: '#9e9e9e',
};

/** Der Grundtyp zu einem geschriebenen Typ; ein unbekannter bleibt, wie er ist (Kleinschreibung, ohne Rand). */
export function calloutBaseKind(kind: string): string {
  const k = (kind || '').trim().toLowerCase();
  return CALLOUT_ALIASES[k] ?? k;
}

/** Die Farbe eines Typs: erst der Träger-Eintrag für den geschriebenen Typ, dann für den Grundtyp, dann die Standardfarbe, zuletzt die von `note`. */
export function calloutColor(kind: string, overrides?: Readonly<Record<string, string>>): string {
  const k = (kind || '').trim().toLowerCase();
  const base = calloutBaseKind(k);
  return overrides?.[k] ?? overrides?.[base] ?? CALLOUT_COLORS[base] ?? CALLOUT_COLORS['note'] ?? '#086ddd';
}
