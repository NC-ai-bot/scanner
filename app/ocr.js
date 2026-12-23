/* 隨手掃描 — 文字辨識（Tesseract.js，繁體中文，在手機上本機執行，第一次使用時才載入） */
import { canvasOf } from './core.js';
const root = window;
let worker = null, loading = null, progressCb = null;
const abs = p => new URL(p, document.baseURI).href;
function loadScript(src){ return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); }); }
async function load(onStatus){
  if (worker) return worker;
  if (loading) return loading;
  loading = (async () => {
    onStatus && onStatus('載入文字辨識引擎…（第一次比較久）');
    if (!root.Tesseract) await loadScript('lib/ocr/tesseract.min.js');
    // The language model travels as base64 in a .json file (some hosts refuse to serve .gz); Tesseract unzips it itself.
    const resp = await fetch('lib/ocr/chi_tra.json'); if (!resp.ok) throw new Error('language data ' + resp.status);
    const bin = atob((await resp.json()).b64), data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    worker = await root.Tesseract.createWorker([{ code: 'chi_tra', data }], 1, {
      workerPath: abs('lib/ocr/worker.min.js'), corePath: abs('lib/ocr/'), cacheMethod: 'none',
      workerBlobURL: false,   // start the worker straight from our own file: a blob: worker may not load scripts under a strict content policy
      logger: m => { if (progressCb && m.status === 'recognizing text') progressCb(m.progress); },
    });
    await worker.setParameters({ preserve_interword_spaces: '1' });
    return worker;
  })();
  try { return await loading; } catch (e){ loading = null; throw e; }
}
const CJK = /[⺀-鿿豈-﫿　-〿＀-￯]/;
function tidy(s){ // Tesseract puts a space between Chinese characters: drop those, keep spaces between Latin words
  let out = '';
  for (let i = 0; i < s.length; i++){
    const ch = s[i];
    if (ch === ' '){ const a = out[out.length - 1] || '', b = s[i + 1] || ''; if (CJK.test(a) || CJK.test(b) || a === ' ' || !a) continue; }
    out += ch;
  }
  return out;
}
/** canvas: the finished page. returns { text, words: [{ t, x0, y0, x1, y1 }] } with boxes as fractions of the page */
async function recognize(canvas, onStatus, onProgress){
  const w = await load(onStatus);
  // small print needs enlarging: Tesseract wants capital letters around 30 px tall
  const k = Math.max(1, Math.min(2.5, 2200 / canvas.width)), W = Math.round(canvas.width * k), H = Math.round(canvas.height * k);
  let src = canvas; const SW = k > 1.05 ? W : canvas.width, SH = k > 1.05 ? H : canvas.height;
  if (k > 1.05){ src = document.createElement('canvas'); src.width = W; src.height = H; const x = src.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, W, H); }
  progressCb = onProgress || null;
  let data;
  try { ({ data } = await w.recognize(src, {}, { text: true, blocks: true })); }
  finally { progressCb = null; if (src !== canvas) src.width = 0; }
  const words = [], lines = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []){
    const good = (l.words || []).filter(x => x.text && x.text.trim() && x.confidence > 25);
    if (!good.length) continue;
    const lb = l.bbox && isFinite(l.bbox.y0) && isFinite(l.bbox.y1) ? l.bbox : null;   // line height gives steadier boxes than single characters
    for (const x of good){ const bb = x.bbox; if (!bb) continue; const y0 = lb ? lb.y0 : bb.y0, y1 = lb ? lb.y1 : bb.y1; if (![bb.x0, bb.x1, y0, y1].every(isFinite)) continue; words.push({ t: x.text.trim(), x0: bb.x0 / SW, y0: y0 / SH, x1: bb.x1 / SW, y1: y1 / SH }); }
    lines.push(tidy(good.map(x => x.text.trim()).join(' ')));
  }
  return { text: lines.join('\n'), words };
}
async function unload(){ if (worker){ try { await worker.terminate(); } catch (e) {} worker = null; loading = null; } }
export async function tess(blob, onp){ const c = await canvasOf(blob, 2600), r = await recognize(c, null, onp); c.width = 0; return { ...r, by: 'local' }; }
