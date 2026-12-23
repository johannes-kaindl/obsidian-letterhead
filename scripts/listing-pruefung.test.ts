import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { absenderImPdf, BETREFF, clipPx, EMPFAENGER, findeZeile, leseSchriften, PDF, pdfBefunde, STUFEN, TITEL } from './listing-pruefung';

const KOPF = 'name type encoding emb sub uni object ID\n---- ---- -------- --- --- --- ---------\n';
const DRUCK = `${KOPF}AAAAAA+Helvetica  CID TrueType  Identity-H  yes yes yes  7  0\n`;
const VEKTOR = `${KOPF}Helvetica-Bold  Type 1  WinAnsi  no  no  no  5  0\n`;
const COURIER = `${VEKTOR}Courier-Bold  Type 1  WinAnsi  no  no  no  6  0\n`;
const TEXT = `Example Co\n${EMPFAENGER.join('\n')}\n${BETREFF}`;

describe('PDF-Prüfung der Store-Aufnahmen', () => {
  it('nimmt jeden Weg nur mit seinem PDF an', () => {
    expect(pdfBefunde('browser', 'sachlich', TEXT, leseSchriften(DRUCK))).toEqual([]);
    expect(pdfBefunde('vektor', 'sachlich', TEXT, leseSchriften(VEKTOR))).toEqual([]);
    expect(pdfBefunde('browser', 'sachlich', TEXT, leseSchriften(VEKTOR)).length).toBeGreaterThan(0);
    expect(pdfBefunde('vektor', 'sachlich', TEXT, leseSchriften(DRUCK)).length).toBeGreaterThan(0);
  });

  it('verlangt je Stil die Schrift des Namens und erkennt den Namen in Großbuchstaben', () => {
    const gross = TEXT.replace('Example Co', 'EXAMPLE CO');
    expect(pdfBefunde('vektor', 'technisch', gross, leseSchriften(COURIER))).toEqual([]);
    expect(pdfBefunde('vektor', 'klassisch', TEXT, leseSchriften(VEKTOR))).toEqual(['Stil klassisch: keine passende Schrift für den Namen']);
    expect(absenderImPdf(gross)).toBe('EXAMPLE CO');
  });

  it('nimmt den Betreff in Großbuchstaben nur beim Stil C an', () => {
    const gross = TEXT.replace(BETREFF, BETREFF.toUpperCase());
    expect(pdfBefunde('vektor', 'technisch', gross, leseSchriften(COURIER))).toEqual([]);
    expect(pdfBefunde('vektor', 'sachlich', gross, leseSchriften(VEKTOR))).toEqual([`Text ohne "${BETREFF}"`]);
    const sicht = { x: 0, y: 0, width: 600, height: 600 };
    expect(findeZeile([{ x: 40, y: 100, width: 90, height: 13, text: BETREFF.toUpperCase() }], BETREFF, sicht)).not.toBeNull();
  });

  it('meldet fehlenden Text und fehlende Schrift', () => {
    expect(pdfBefunde('browser', 'sachlich', '', []).length).toBe(EMPFAENGER.length + 3);
  });

  it('prüft gegen dieselben Zeilen, die in der Beispielnotiz stehen', () => {
    const notiz = readFileSync(join(__dirname, `../docs/images/fixture/listing/${TITEL}.md`), 'utf-8');
    for (const teil of [...EMPFAENGER, BETREFF]) expect(notiz).toContain(teil);
  });

  it('nennt im Dateinamen das Datum der Notiz, mit gleichem Tag und Monat', () => {
    const notiz = readFileSync(join(__dirname, `../docs/images/fixture/listing/${TITEL}.md`), 'utf-8');
    const [, datum = '', monat, tag] = /^date: "(\d{4}-(\d\d)-(\d\d))"$/m.exec(notiz) ?? [];
    expect(PDF.startsWith(datum)).toBe(true);
    // Obsidian zeigt die Eigenschaft als Monat/Tag, der Brief druckt Tag/Monat: nur so steht im Clip beides gleich da.
    expect(tag).toBe(monat);
  });
});

describe('Zeile in der Textebene des PDF-Betrachters', () => {
  const sicht = { x: 0, y: 0, width: 600, height: 600 };
  const s = (x: number, y: number, width: number, height: number, text: string) => ({ x, y, width, height, text });

  it('setzt zerlegte Stücke ohne Leerzeichen und in falscher Reihenfolge zusammen', () => {
    const stuecke = [s(130, 101, 20, 20, 'Co'), s(40, 100, 45, 20, 'Exam'), s(85, 100, 40, 20, 'ple')];
    expect(findeZeile(stuecke, 'Example Co', sicht)).toEqual({ x: 40, y: 100, width: 110, height: 21, schrift: 20 });
  });

  it('trennt an der großen Lücke und nimmt die oberste sichtbare Zeile', () => {
    const stuecke = [s(40, 800, 90, 13, 'Alex Sample'), s(40, 300, 90, 13, 'Alex Sample'), s(400, 300, 50, 13, 'Our ref.')];
    expect(findeZeile(stuecke, 'Alex Sample', sicht)).toEqual({ x: 40, y: 300, width: 90, height: 13, schrift: 13 });
  });

  it('nimmt keine Zeile, die aus der Sicht ragt', () => {
    expect(findeZeile([s(560, 10, 90, 13, 'Alex Sample')], 'Alex Sample', sicht)).toBeNull();
    expect(findeZeile([s(40, 700, 90, 13, 'Alex Sample')], 'Alex Sample', sicht)).toBeNull();
  });
});

describe('Schrift im Clip', () => {
  it('rechnet die Einpassung in das Clip-Fenster', () => {
    expect(clipPx(12, 800, 316)).toBeCloseTo(25.9, 1);
    expect(clipPx(14, 900, 360)).toBeCloseTo(26.8, 1);
  });

  it('versucht zuerst die ausgelieferte Schriftgröße', () => {
    expect(STUFEN[0]?.pt).toBe('');
  });
});
