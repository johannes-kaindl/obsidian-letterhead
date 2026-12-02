// vendored from obsidian-kit@0.116.0, src/pure/pdf/writer.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// src/pure/pdf/writer.ts
// Pure PDF byte-writer. No Obsidian, no DOM.
// Ported from obsidian-letterhead/main.js

import { pdfTextBytes, pdfTextString } from './encoding';
import type { PdfOutlineItem } from './outline';
import { BASE_FONTS } from './metrics';

/* ------------------------------------------------------------------ *
 *  PDF · Writer (pur, Obsidian-frei) — minimaler Ein-Pass-Erzeuger
 * ------------------------------------------------------------------ */
function fmt(n: number): string { // kompakte Zahl, max 2 Nachkommastellen, kein -0
  const r = Math.round(n * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString();
}

interface JpegEntry { name: string; u8: Uint8Array; wPx: number; hPx: number }

export class PdfPage {
  ops: string[];
  fonts: Set<string>;
  images: Set<string>;

  constructor() { this.ops = []; this.fonts = new Set(); this.images = new Set(); }
  text(x: number, y: number, str: string, fontKey: string, sizePt: number, rgb?: [number, number, number]) {
    const [r, g, b] = rgb || [0, 0, 0];
    this.fonts.add(fontKey);
    let lit = '('; for (const by of pdfTextBytes(str)) lit += String.fromCharCode(by); lit += ')';
    this.ops.push(`BT /${fontKey} ${fmt(sizePt)} Tf ${fmt(r)} ${fmt(g)} ${fmt(b)} rg ${fmt(x)} ${fmt(y)} Td ${lit} Tj ET`);
  }
  line(x1: number, y1: number, x2: number, y2: number, wPt: number, rgb?: [number, number, number]) {
    const [r, g, b] = rgb || [0, 0, 0];
    this.ops.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(wPt)} w ${fmt(x1)} ${fmt(y1)} m ${fmt(x2)} ${fmt(y2)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, rgb?: [number, number, number]) {
    const [r, g, b] = rgb || [0, 0, 0];
    this.ops.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} rg ${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re f`);
  }
  image(name: string, x: number, y: number, w: number, h: number) {
    this.images.add(name);
    this.ops.push(`q ${fmt(w)} 0 0 ${fmt(h)} ${fmt(x)} ${fmt(y)} cm /${name} Do Q`);
  }
  _stream(): string { return this.ops.join('\n'); }
}

export class PdfWriter {
  pages: PdfPage[];
  jpegs: JpegEntry[];
  pageWPt: number;
  pageHPt: number;
  outline: PdfOutlineItem[];

  constructor(pageWPt = 595.28, pageHPt = 841.89) { this.pages = []; this.jpegs = []; this.outline = []; this.pageWPt = pageWPt; this.pageHPt = pageHPt; }
  // Lesezeichen-Gliederung (`/Outlines`): eine fertige Baumstruktur, Zielseiten als Index ab 0 (außerhalb der vorhandenen Seiten: an die nächste gültige gesetzt, NaN auf die erste). Ohne Seiten oder ohne Einträge entfällt sie,
  // das PDF ist dann byte-gleich zum Stand ohne Gliederung. Die Objekte stehen hinter allen anderen, die Nummern der übrigen ändern sich nicht.
  setOutline(items: PdfOutlineItem[]): void { this.outline = items; }
  addPage(): PdfPage { const p = new PdfPage(); this.pages.push(p); return p; }
  addJpeg(u8: Uint8Array, wPx: number, hPx: number): string {
    const name = 'Im' + this.jpegs.length;
    this.jpegs.push({ name, u8, wPx, hPx });
    return name;
  }
  build(): Uint8Array {
    const strBytes = (s: string) => { const a: number[] = []; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 0xff); return a; };
    const usedFonts = new Set<string>();
    for (const p of this.pages) for (const f of p.fonts) usedFonts.add(f);
    const fontKeys = [...usedFonts];
    const fontObjNo: Record<string, number> = {}; const jpegObjNo: Record<string, number> = {};

    const catalogNo = 1, pagesNo = 2;
    let nextNo = 3;
    const pageNos: { page: number; content: number }[] = [];
    for (let i = 0; i < this.pages.length; i++) pageNos.push({ page: nextNo++, content: nextNo++ });
    for (const fk of fontKeys) fontObjNo[fk] = nextNo++;
    for (const j of this.jpegs) jpegObjNo[j.name] = nextNo++;

    // Gliederung: Wurzel und Einträge in Vorordnung, hinter den Bildern nummeriert.
    interface OutlineNode { item: PdfOutlineItem; no: number; parent: number; kids: OutlineNode[]; total: number; visible: number }
    let outlineRootNo = 0;
    let outlineNodes: OutlineNode[] = [];
    if (this.pages.length && this.outline.length) {
      outlineRootNo = nextNo++;
      const mk = (items: PdfOutlineItem[], parentNo: number): OutlineNode[] => items.map((item) => {
        const n: OutlineNode = { item, no: nextNo++, parent: parentNo, kids: [], total: 0, visible: 0 };
        n.kids = mk(item.children ?? [], n.no);
        n.total = n.kids.reduce((a, k) => a + 1 + k.total, 0);
        n.visible = item.closed ? 0 : n.kids.reduce((a, k) => a + 1 + k.visible, 0);
        return n;
      });
      outlineNodes = mk(this.outline, outlineRootNo);
    }

    const objs: number[][] = new Array<number[]>(nextNo - 1);
    const set = (no: number, bytes: number[]) => { objs[no - 1] = bytes; };

    set(catalogNo, strBytes(`${catalogNo} 0 obj\n<< /Type /Catalog /Pages ${pagesNo} 0 R` + (outlineRootNo ? ` /Outlines ${outlineRootNo} 0 R /PageMode /UseOutlines` : '') + ` >>\nendobj\n`));
    const kids = pageNos.map((pn) => `${pn.page} 0 R`).join(' ');
    set(pagesNo, strBytes(`${pagesNo} 0 obj\n<< /Type /Pages /Count ${this.pages.length} /Kids [${kids}] >>\nendobj\n`));

    for (let i = 0; i < this.pages.length; i++) {
      const p = this.pages[i]; const pn = pageNos[i];
      if (!p || !pn) continue;
      const fontRes = [...p.fonts].map((fk) => `/${fk} ${fontObjNo[fk]} 0 R`).join(' ');
      const imgRes = [...p.images].map((nm) => `/${nm} ${jpegObjNo[nm]} 0 R`).join(' ');
      const res = `<< /Font << ${fontRes} >>` + (imgRes ? ` /XObject << ${imgRes} >>` : '') + ` >>`;
      set(pn.page, strBytes(
        `${pn.page} 0 obj\n<< /Type /Page /Parent ${pagesNo} 0 R /MediaBox [0 0 ${fmt(this.pageWPt)} ${fmt(this.pageHPt)}] ` +
        `/Resources ${res} /Contents ${pn.content} 0 R >>\nendobj\n`));
      const stream = p._stream();
      set(pn.content, strBytes(`${pn.content} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`));
    }
    for (const fk of fontKeys) {
      const no = fontObjNo[fk];
      if (no === undefined) continue;
      set(no, strBytes(`${no} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${BASE_FONTS[fk]} /Encoding /WinAnsiEncoding >>\nendobj\n`));
    }
    for (const j of this.jpegs) {
      const no = jpegObjNo[j.name];
      if (no === undefined) continue;
      const header = strBytes(
        `${no} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${j.wPx} /Height ${j.hPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.u8.length} >>\nstream\n`);
      const tail = strBytes(`\nendstream\nendobj\n`);
      set(no, header.concat(Array.from(j.u8), tail));
    }

    if (outlineRootNo) {
      const lastPage = this.pages.length - 1;
      const pageNoOf = (page: number): number => pageNos[Math.min(lastPage, Math.max(0, Number.isFinite(page) ? Math.trunc(page) : 0))]?.page ?? pageNos[0]?.page ?? 0;
      const emit = (nodes: OutlineNode[]) => {
        nodes.forEach((n, i) => {
          const prev = nodes[i - 1], next = nodes[i + 1], first = n.kids[0], last = n.kids[n.kids.length - 1];
          const dest = n.item.y != null && Number.isFinite(n.item.y) ? `/XYZ null ${fmt(n.item.y)} null` : '/Fit';
          set(n.no, strBytes(
            `${n.no} 0 obj\n<< /Title ${pdfTextString(n.item.title)} /Parent ${n.parent} 0 R` +
            (prev ? ` /Prev ${prev.no} 0 R` : '') + (next ? ` /Next ${next.no} 0 R` : '') +
            (first && last ? ` /First ${first.no} 0 R /Last ${last.no} 0 R /Count ${n.item.closed ? -n.total : n.visible}` : '') +
            ` /Dest [${pageNoOf(n.item.page)} 0 R ${dest}] >>\nendobj\n`));
          emit(n.kids);
        });
      };
      const top = outlineNodes[0], bottom = outlineNodes[outlineNodes.length - 1];
      set(outlineRootNo, strBytes(`${outlineRootNo} 0 obj\n<< /Type /Outlines /First ${top?.no ?? 0} 0 R /Last ${bottom?.no ?? 0} 0 R /Count ${outlineNodes.reduce((a, k) => a + 1 + k.visible, 0)} >>\nendobj\n`));
      emit(outlineNodes);
    }

    const out: number[] = [];
    for (const b of strBytes('%PDF-1.7\n%\xFF\xFF\xFF\xFF\n')) out.push(b);
    const offsets: number[] = [];
    for (let no = 1; no <= objs.length; no++) {
      offsets[no] = out.length;
      for (const b of objs[no - 1] ?? []) out.push(b);
    }
    const xrefStart = out.length;
    let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let no = 1; no <= objs.length; no++) xref += String(offsets[no]).padStart(10, '0') + ' 00000 n \n';
    xref += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogNo} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    for (const b of strBytes(xref)) out.push(b);
    return Uint8Array.from(out);
  }
}
