// vendored from obsidian-kit@0.171.0, src/pure/pdf/encoding.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/encoding.ts
// Pure PDF encoding helpers. No Obsidian, no DOM.
// Ported from obsidian-letterhead/main.js

/* Windows-1252 (WinAnsi) Sonderbereich 0x80–0x9F → JS-Codepoint. */
const WINANSI_HIGH: Record<number, number> = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86,
  0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C,
  0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B,
  0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F
};

/* Häufige, bedeutungstragende Nicht-WinAnsi-Symbole → ASCII-Fallback. Besser als
   Weglassen (Sinn bleibt) und besser als '?' (das las sich als Fehler). Alles
   andere Unmappbare (Emoji, CJK, Piktogramme) wird weggelassen und von `countUnencodable` gezählt —
   in Core-14 nicht darstellbar, und '?'-Wüsten sind schlechter als sauberer Text. */
const SYMBOL_ASCII: Record<number, string> = {
  0x2192: '->', 0x2190: '<-', 0x2194: '<->', 0x21D2: '=>', 0x21D0: '<=',
  0x2265: '>=', 0x2264: '<=', 0x2260: '!=', 0x2248: '~',
  // Typografie, die eine Notiz (oder ein Modell) einstreut: geschützter Bindestrich, Minus und die Sonder-Leerzeichen sehen auf Papier wie ihre ASCII-Form aus.
  0x2011: '-', 0x2212: '-',
  0x2002: ' ', 0x2003: ' ', 0x2004: ' ', 0x2005: ' ', 0x2006: ' ', 0x2007: ' ', 0x2008: ' ', 0x2009: ' ', 0x200A: ' ', 0x202F: ' ', 0x205F: ' ', 0x3000: ' '
};

export function winAnsiBytes(str: string): number[] {
  const out: number[] = [];
  const s = String(str == null ? '' : str).normalize('NFC'); // macOS legt "ü" oft als u + U+0308 ab: ohne NFC fiele der Umlautpunkt weg
  for (let i = 0; i < s.length; i++) {
    const cp = s.codePointAt(i);
    const hi = WINANSI_HIGH[cp!];
    const sym = SYMBOL_ASCII[cp!];
    if (cp! > 0xFFFF) i++; // surrogate pair → ein Codepoint (Emoji etc.)
    if (cp! <= 0x7F) out.push(cp!);
    else if (cp! >= 0xA0 && cp! <= 0xFF) out.push(cp!);     // Latin-1
    else if (hi != null) out.push(hi);
    else if (sym != null) { for (const ch of sym) out.push(ch.charCodeAt(0)); }
    // sonst: unmappbar → weglassen (kein '?')
  }
  return out;
}

/* Zeichen, deren Fehlen niemand sieht: Leerraum, Variantenwähler und Verbinder (Teil eines Emojis, das schon zählt), Hautfarben-Zusätze. */
const INVISIBLE = /^[\s\p{Default_Ignorable_Code_Point}\p{Emoji_Modifier}]$/u;

/** Wie viele sichtbare Zeichen (Codepoints) `winAnsiBytes` aus diesem Text wegließe: Emoji, CJK, Kyrillisch und alles andere außerhalb von Windows-1252 ohne ASCII-Ersatz. */
export function countUnencodable(str: string): number {
  let n = 0;
  for (const ch of String(str == null ? '' : str).normalize('NFC')) if (!INVISIBLE.test(ch) && winAnsiBytes(ch).length === 0) n++;
  return n;
}

export function pdfTextBytes(str: string): number[] {
  const out: number[] = [];
  for (const b of winAnsiBytes(str)) {
    if (b === 0x28 || b === 0x29 || b === 0x5C) out.push(0x5C);
    out.push(b);
  }
  return out;
}

/* PDF-Textstring für Lesezeichen-Titel (ISO 32000, 7.9.2.2): reines ASCII als Literal in Klammern, alles andere als UTF-16BE mit Byte-Order-Mark in einer Hex-Zeichenkette.
   Anders als der Seitentext (`pdfTextBytes`, Core-14, WinAnsi) kennt ein Titel jedes Zeichen — Umlaute, Kyrillisch, CJK, Emoji — weil der Leser ihn mit eigener Schrift setzt. Ein JS-String ist
   schon UTF-16, die Code-Einheiten gehen unverändert hinaus (ein Surrogatpaar bleibt ein Paar). Steuerzeichen (< 0x20, 0x7F) laufen ebenfalls über Hex, ein Literal müsste sie maskieren. */
export function pdfTextString(str: string): string {
  const s = String(str == null ? '' : str);
  let ascii = true;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 0x20 || c > 0x7E) { ascii = false; break; } }
  if (ascii) return '(' + s.replace(/[\\()]/g, '\\$&') + ')';
  let hex = 'FEFF';
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return '<' + hex + '>';
}
