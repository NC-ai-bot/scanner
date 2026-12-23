/* 隨手掃描 — 小型 PDF 產生器：每頁一張 JPEG，加上看不見的文字層（OCR 結果），PDF 就能搜尋、選取、複製文字。
 * 文字層的做法和 Tesseract 的 PDF 輸出相同：一個沒有字形的小字型（GlyphLessFont，Apache-2.0）＋ Identity-H ＋ ToUnicode。 */
(function (root) {
'use strict';
const GLYPHLESS_TTF = 'AAEAAAAKAIAAAwAgT1MvMlbeyJQAAAEoAAAAYGNtYXAACgA0AAABkAAAAB5nbHlmFSJBJAAAAbgAAAAYaGVhZAt48WUAAACsAAAANmhoZWEMAgQCAAAA5AAAACRobXR4BAAAAAAAAYgAAAAIbG9jYQAMAAAAAAGwAAAABm1heHAABAAFAAABCAAAACBuYW1l8usW2gAAAdAAAABLcG9zdAABAAEAAAIcAAAAIAABAAAAAQAAsJRxEF8PPPUEBwgAAAAAAM+a/G4AAAAA1MOn8gAAAAAEAAgAAAAAEAACAAAAAAAAAAEAAAgA//8AAAQAAAAAAAQAAAEAAAAAAAAAAAAAAAAAAAACAAEAAAACAAQAAQAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAwAAAZAABQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUAAQABAAAAAAAAAAAAAAAAAAAAAAAAAAAAR09PRwBAAAAAAAAB//8AAAABAAGAAAAAAAAAAAAAAAAAAAABAAAAAAAABAAAAAAAAAIAAQAAAAAAFAADAAAAAAAUAAYACgAAAAAAAAAAAAAAAAAMAAAAAQAAAAAEAAgAAAMAADEhESEEAPwACAAAAAADACoAAAADAAAABQAWAAAAAQAAAAAABQALABYAAwABBAkABQAWAAAAVgBlAHIAcwBpAG8AbgAgADEALgAwVmVyc2lvbiAxLjAAAAEAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAA=';
const enc = new TextEncoder();
function b64bytes(s){ const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function deflate(bytes){ // zlib stream for /FlateDecode, or null when the browser cannot
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(); w.write(bytes); w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  } catch (e){ return null; }
}
const num = v => (Math.round(v * 100) / 100).toString();
function hex16(str){ let h = ''; for (let i = 0; i < str.length; i++) h += str.charCodeAt(i).toString(16).padStart(4, '0'); return h.toUpperCase(); }
function pdfStr(s){ return 'FEFF' + hex16(s); }
/**
 * pages: [{ jpeg: Uint8Array, imgW, imgH, pw, ph (page size in points), x, y, w, h (image box in points, origin top-left),
 *           words: [{ t, x0, y0, x1, y1 }] (fractions of the image, origin top-left) }]
 * opts: { title }
 */
async function build(pages, opts){
  opts = opts || {};
  const chunks = [], offsets = []; let pos = 0;
  const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; chunks.push(b); pos += b.length; };
  const obj = (n, body) => { offsets[n] = pos; put(n + ' 0 obj\n'); for (const b of [].concat(body)) put(b); put('\nendobj\n'); };
  const stream = (n, dict, data) => obj(n, ['<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n', data, '\nendstream']);
  put('%PDF-1.5\n%âãÏÓ\n');
  const hasText = pages.some(p => p.words && p.words.length);
  // object numbers: 1 catalog, 2 pages, 3 info, 4..9 font objects, then 3 per page
  const F = { type0: 4, cid: 5, map: 6, desc: 7, file: 8, uni: 9 }, first = 10;
  const kids = pages.map((p, i) => (first + i * 3) + ' 0 R').join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [ ' + kids + ' ] /Count ' + pages.length + ' >>');
  const d = new Date(), z = n => String(n).padStart(2, '0'), stamp = 'D:' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
  obj(3, '<< /Title <' + pdfStr(opts.title || '') + '> /Producer <' + pdfStr('隨手掃描') + '> /CreationDate (' + stamp + ') >>');
  if (hasText){
    obj(F.type0, '<< /Type /Font /Subtype /Type0 /BaseFont /GlyphLessFont /Encoding /Identity-H /DescendantFonts [ ' + F.cid + ' 0 R ] /ToUnicode ' + F.uni + ' 0 R >>');
    obj(F.cid, '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /GlyphLessFont /CIDToGIDMap ' + F.map + ' 0 R /CIDSystemInfo << /Ordering (Identity) /Registry (Adobe) /Supplement 0 >> /FontDescriptor ' + F.desc + ' 0 R /DW 500 >>');
    const gid = new Uint8Array(131072); for (let i = 1; i < gid.length; i += 2) gid[i] = 1;   // every character → glyph 1
    const packed = await deflate(gid);
    if (packed) stream(F.map, '/Filter /FlateDecode', packed); else stream(F.map, '', gid);
    obj(F.desc, '<< /Type /FontDescriptor /FontName /GlyphLessFont /Ascent 1000 /CapHeight 1000 /Descent -1 /Flags 5 /FontBBox [ 0 0 500 1000 ] /ItalicAngle 0 /StemV 80 /FontFile2 ' + F.file + ' 0 R >>');
    const ttf = b64bytes(GLYPHLESS_TTF); stream(F.file, '/Length1 ' + ttf.length, ttf);
    stream(F.uni, '', enc.encode('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identify-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n1 beginbfrange\n<0000> <FFFF> <0000>\nendbfrange\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n'));
  }
  pages.forEach((p, i) => {
    const n = first + i * 3, words = p.words || [];
    let c = 'q ' + num(p.w) + ' 0 0 ' + num(p.h) + ' ' + num(p.x) + ' ' + num(p.ph - p.y - p.h) + ' cm /Im0 Do Q\n';
    if (words.length){
      c += 'BT 3 Tr\n';
      for (let wi = 0; wi < words.length; wi++){
        const wd = words[wi], nx = words[wi + 1];
        const t = (wd.t || '').replace(/\s+/g, ' '); if (!t.trim()) continue;
        // stretch each word up to the next one on its line: readers then see one unbroken run and do not invent spaces inside Chinese phrases
        let x1 = wd.x1; if (nx && nx.y0 === wd.y0 && nx.y1 === wd.y1 && nx.x0 > wd.x1 && (nx.x0 - wd.x1) * p.w < (wd.y1 - wd.y0) * p.h) x1 = nx.x0;
        const bw = (x1 - wd.x0) * p.w, bh = (wd.y1 - wd.y0) * p.h; if (!(bw > 0) || !(bh > 0) || !isFinite(wd.x0 + wd.y1)) continue;
        const gap = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]$/.test(t) ? '' : ' ';   // a space after Latin words so they do not run together
        const fs = Math.max(2, bh), tz = Math.max(5, Math.min(1000, 100 * bw / ((t.length + gap.length) * 0.5 * fs)));
        const x = p.x + wd.x0 * p.w, y = p.ph - (p.y + wd.y1 * p.h) + fs * 0.12;
        c += '/F1 ' + num(fs) + ' Tf ' + num(tz) + ' Tz 1 0 0 1 ' + num(x) + ' ' + num(y) + ' Tm <' + hex16(t + gap) + '> Tj\n';
      }
      c += 'ET\n';
    }
    obj(n, '<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ' + num(p.pw) + ' ' + num(p.ph) + ' ] /Contents ' + (n + 1) + ' 0 R /Resources << /XObject << /Im0 ' + (n + 2) + ' 0 R >>' + (hasText ? ' /Font << /F1 ' + F.type0 + ' 0 R >>' : '') + ' >> >>');
    stream(n + 1, '', enc.encode(c));
    stream(n + 2, '/Type /XObject /Subtype /Image /Width ' + p.imgW + ' /Height ' + p.imgH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', p.jpeg);
  });
  const total = first + pages.length * 3, xref = pos;
  let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let i = 1; i < total; i++) x += offsets[i] === undefined ? '0000000000 65535 f \n' : String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, { type: 'application/pdf' });
}
root.PDFWriter = { build };
})(typeof self !== 'undefined' ? self : this);
