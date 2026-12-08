/* 隨手掃描 — 核心：小工具、影像引擎、資料庫（文件／頁面）、頁面處理、匯入、匯出 */
(() => {
'use strict';
const App = window.App = {};
const $ = App.$ = s => document.querySelector(s);
App.VER = 'v12';
const MAX_SRC = App.MAX_SRC = 3000;   // working copy of the photo
const OUT_MAX = App.OUT_MAX = 2400;   // stored scan resolution
App.PREV_MAX = 1300;                  // editor preview resolution
App.CLAUDE_URL = 'https://claude.ai/artifact/U91zTDhgKzjACF264YRVuK';
const inClaude = App.inClaude = !!(window.claude && window.claude.use);
const state = App.state = { docs: [], doc: null, pages: [], seq: 0, folder: null, query: '' };

/* ---------- small helpers ---------- */
const sleep = App.sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = App.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(msg, ms = 2600){
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); t.style.opacity = 1;
  clearTimeout(toast._h); toast._h = setTimeout(() => { t.style.opacity = 0; setTimeout(() => t.classList.add('hidden'), 260); }, ms);
}
async function busy(text){ $('#busyText').textContent = text; $('#busy').classList.remove('hidden'); await sleep(30); }
function done(){ $('#busy').classList.add('hidden'); $('#busyCancel').classList.add('hidden'); }
const busyText = App.busyText = t => { $('#busyText').textContent = t; };
function freeCanvas(c){ if (c){ c.width = 0; c.height = 0; } }
function canvasToBlob(c, type = 'image/jpeg', q = 0.9){ return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('encode failed')), type, q)); }
function blobToImage(blob){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob); const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('無法讀取圖片')); };
    img.src = url;
  });
}
async function blobToCanvas(blob, maxSide = Infinity){
  const img = await blobToImage(blob);
  const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height); return c;
}
const getData = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
function imgToCanvas(img){ // plain {data,width,height} or ImageData → canvas
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const id = img instanceof ImageData ? img : new ImageData(img.data, img.width, img.height);
  c.getContext('2d').putImageData(id, 0, 0); return c;
}
function cloneImg(img){ return { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height }; }
const p2 = n => String(n).padStart(2, '0');
function defaultName(){ const d = new Date(); return `掃描_${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}`; }
function fmtDate(ts){ const d = new Date(ts); return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; }
function safeFile(name){ return (String(name || '').trim().replace(/[\\/:*?"<>|]+/g, '_')) || defaultName(); }
function fullQuad(W, H, inset = 0){ const ix = W * inset, iy = H * inset; return [{x:ix,y:iy},{x:W-ix,y:iy},{x:W-ix,y:H-iy},{x:ix,y:H-iy}]; }
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function isConvex(q){
  let sign = 0;
  for (let i = 0; i < 4; i++){
    const a = q[i], b = q[(i+1)%4], c = q[(i+2)%4], cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-6) return false; const s = Math.sign(cr); if (!sign) sign = s; else if (s !== sign) return false;
  }
  return true;
}
function defaultHw(){ const v = $('#defHw').value; return { color: v !== 'none', pencil: v === 'both', pencilT: 0.45, model: v === 'ai' }; }
Object.assign(App, { toast, busy, done, freeCanvas, canvasToBlob, blobToImage, blobToCanvas, getData, imgToCanvas, cloneImg, defaultName, fmtDate, safeFile, fullQuad, dist, isConvex, defaultHw });

/* ---------- image engine (OpenCV in a worker, main-thread fallback) ---------- */
const CV = App.CV = (() => {
  let worker = null, seq = 0, pending = new Map(), ready = null, mode = 'none';
  function setEng(txt, cls){ const e = $('#eng'); e.textContent = txt; e.className = 'eng ' + (cls || ''); }
  const local = (op, img, x) => {
    if (op === 'detect') return CVPipe.detect(img);
    if (op === 'warp') return CVPipe.warp(img, x.quad, x.maxSide);
    if (op === 'process') return CVPipe.process(img, x.opts);
    if (op === 'gutter') return CVPipe.gutter(img, x.quad);
    if (op === 'scan'){ const w = CVPipe.warp(img, x.quad, x.maxSide); return { warped: w, out: CVPipe.process(w, x.opts) }; }
    throw new Error('unknown op');
  };
  function call(op, img, extra = {}){
    if (mode === 'worker'){
      return new Promise((res, rej) => {
        const id = ++seq; pending.set(id, { res, rej });
        const plain = img ? { data: img.data, width: img.width, height: img.height } : null;
        const transfer = plain && plain.data.buffer ? [plain.data.buffer] : [];
        worker.postMessage({ id, op, img: plain, ...extra }, transfer);
      });
    }
    return new Promise((res, rej) => { try { res(local(op, img, extra)); } catch (e){ rej(e); } });
  }
  function loadScript(src){ return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); }); }
  async function initMain(){
    await loadScript('opencv.js'); await loadScript('cvpipe.js');
    let m = window.cv; if (m && typeof m.then === 'function') m = await m; else if (m && m.ready) m = await m.ready;
    if (!m || !m.Mat) throw new Error('opencv');
    CVPipe.use(m); mode = 'main';
  }
  function initWorker(){
    return new Promise((res, rej) => {
      let w;
      try { w = new Worker('cvworker.js'); } catch (e){ rej(e); return; }
      const timer = setTimeout(() => { try { w.terminate(); } catch (e) {} rej(new Error('worker timeout')); }, 90000);
      w.onerror = e => { clearTimeout(timer); rej(new Error(e.message || 'worker error')); };
      w.onmessage = e => {
        const { id, ok, res: r, err } = e.data;
        if (id === 0){ clearTimeout(timer); if (ok){ worker = w; mode = 'worker'; w.onerror = ev => console.error(ev); res(); } else rej(new Error(err)); return; }
        const p = pending.get(id); if (!p) return; pending.delete(id);
        ok ? p.res(r) : p.rej(new Error(err));
      };
      w.postMessage({ id: 0, op: 'ping' });
    });
  }
  function init(){
    if (ready) return ready;
    ready = (async () => {
      setEng('影像引擎載入中…');
      try { await initWorker(); }
      catch (e){ console.warn('worker failed, falling back', e); try { await initMain(); } catch (e2){ setEng('影像引擎載入失敗', 'bad'); throw e2; } }
      setEng('引擎就緒 ' + App.VER, 'ok'); setTimeout(() => setEng(App.VER, ''), 2500);
    })();
    return ready;
  }
  const mk = op => async (img, extra) => { await init(); return call(op, img, extra); };
  return {
    init,
    detect: mk('detect'),
    warp: async (img, quad, maxSide) => { await init(); return call('warp', img, { quad, maxSide }); },
    process: async (img, opts) => { await init(); return call('process', img, { opts }); },
    gutter: async (img, quad) => { await init(); return call('gutter', img, { quad }); },
    scan: async (img, quad, maxSide, opts) => { await init(); return call('scan', img, { quad, maxSide, opts }); },
  };
})();

/* ---------- documents and pages on this device (IndexedDB) ---------- */
const db = App.db = { h: null, ok: false };
function idbReq(r){ return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function txDone(tx){ return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }
const PAGE_KEYS = ['id','docId','srcW','srcH','outW','outH','quad','filter','rot','hw','strokes','aiBoxes','annots','srcBlob','outBlob','thumbBlob','uncertain','ocr','fixed'];
const DOC_KEYS = ['id','name','folder','created','updated','order','thumbBlob','text','wm'];
async function dbOpen(){
  try {
    if (!window.indexedDB) return;
    const r = indexedDB.open('scanner', 2);
    r.onupgradeneeded = () => {
      const d = r.result, tx = r.transaction;
      const pages = d.objectStoreNames.contains('pages') ? tx.objectStore('pages') : d.createObjectStore('pages', { keyPath: 'id' });
      if (!pages.indexNames.contains('docId')) pages.createIndex('docId', 'docId');
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('sigs')) d.createObjectStore('sigs', { keyPath: 'id' });
    };
    db.h = await idbReq(r); db.ok = true;
  } catch (e){ console.error(e); db.ok = false; }
}
async function dbPut(store, rec){
  if (!db.ok) return;
  try { const tx = db.h.transaction(store, 'readwrite'); tx.objectStore(store).put(rec); await txDone(tx); }
  catch (e){ console.error(e); toast('手機空間不足，可能沒有存起來，請先匯出'); }
}
async function dbDel(store, key){ if (!db.ok) return; try { const tx = db.h.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); await txDone(tx); } catch (e){ console.error(e); } }
async function dbAll(store){ if (!db.ok) return []; try { return await idbReq(db.h.transaction(store, 'readonly').objectStore(store).getAll()); } catch (e){ console.error(e); return []; } }
async function dbPages(docId){ if (!db.ok) return []; try { return await idbReq(db.h.transaction('pages', 'readonly').objectStore('pages').index('docId').getAll(docId)); } catch (e){ console.error(e); return []; } }
const pick = (o, keys) => { const r = {}; for (const k of keys) if (o[k] !== undefined) r[k] = o[k]; return r; };
const savePage = App.savePage = p => dbPut('pages', pick(p, PAGE_KEYS));
const saveDoc = App.saveDoc = d => dbPut('docs', pick(d, DOC_KEYS));
Object.assign(App, { dbAll, dbPut, dbDel });

async function loadAll(){
  await dbOpen();
  if (!db.ok) return;
  let docs = await dbAll('docs');
  let maxId = 0; for (const d of docs) maxId = Math.max(maxId, d.id);
  // pages from before documents existed (v11 and older): gather them into one document
  try {
    const tx = db.h.transaction(['pages', 'meta'], 'readonly');
    const order = (await idbReq(tx.objectStore('meta').get('order'))) || [];
    const keys = await idbReq(tx.objectStore('pages').getAllKeys());
    for (const k of keys) maxId = Math.max(maxId, k);
    if (order.length && !docs.length){
      const recs = await idbReq(db.h.transaction('pages', 'readonly').objectStore('pages').getAll());
      const byId = new Map(recs.map(r => [r.id, r])), ids = order.filter(id => byId.has(id) && byId.get(id).outBlob);
      if (ids.length){
        const doc = { id: ++maxId, name: defaultName(), folder: '', created: Date.now(), updated: Date.now(), order: ids, thumbBlob: byId.get(ids[0]).thumbBlob || null, text: '' };
        for (const id of ids){ const r = byId.get(id); r.docId = doc.id; await dbPut('pages', r); }
        await saveDoc(doc); docs = [doc];
      }
      const t2 = db.h.transaction('meta', 'readwrite'); t2.objectStore('meta').delete('order'); await txDone(t2);
    }
  } catch (e){ console.error(e); }
  state.docs = docs.sort((a, b) => b.updated - a.updated); state.seq = maxId;
}
function newDoc(name){
  const doc = { id: ++state.seq, name: name || defaultName(), folder: state.folder || '', created: Date.now(), updated: Date.now(), order: [], thumbBlob: null, text: '' };
  state.docs.unshift(doc); return doc;
}
async function openDoc(doc){
  closeDocPages();
  const recs = await dbPages(doc.id), byId = new Map(recs.map(r => [r.id, r]));
  state.doc = doc; state.pages = [];
  for (const id of doc.order){
    const r = byId.get(id); if (!r || !r.outBlob) continue;
    const p = { ...r, strokes: r.strokes || [], aiBoxes: r.aiBoxes || [], annots: r.annots || [], hw: r.hw || { color: false, pencil: false, pencilT: 0.45, model: false } };
    p.thumbUrl = URL.createObjectURL(r.thumbBlob || r.outBlob); state.pages.push(p);
  }
}
function closeDocPages(){ for (const p of state.pages) if (p.thumbUrl) URL.revokeObjectURL(p.thumbUrl); state.pages = []; state.doc = null; }
/** call after pages were added, removed, reordered or changed: stores the document record (order, cover, searchable text) */
async function touchDoc(doc){
  doc = doc || state.doc; if (!doc) return;
  if (doc === state.doc){
    doc.order = state.pages.map(p => p.id);
    doc.thumbBlob = state.pages.length ? state.pages[0].thumbBlob : null;
    doc.text = state.pages.map(p => p.ocr && p.ocr.text || '').join('\n');
  }
  doc.updated = Date.now();
  const i = state.docs.indexOf(doc); if (i > 0){ state.docs.splice(i, 1); state.docs.unshift(doc); }
  await saveDoc(doc);
}
async function deleteDoc(doc){
  const recs = await dbPages(doc.id); for (const r of recs) await dbDel('pages', r.id);
  await dbDel('docs', doc.id);
  const i = state.docs.indexOf(doc); if (i >= 0) state.docs.splice(i, 1);
  if (state.doc === doc) closeDocPages();
}
async function removePage(page){
  const i = state.pages.indexOf(page); if (i >= 0) state.pages.splice(i, 1);
  if (page.thumbUrl) URL.revokeObjectURL(page.thumbUrl);
  await dbDel('pages', page.id); await touchDoc();
}
Object.assign(App, { loadAll, newDoc, openDoc, closeDocPages, touchDoc, deleteDoc, removePage, dbPages });

/* ---------- drawing extras on the finished scan ---------- */
function drawStrokes(ctx, strokes, W, H){
  if (!strokes || !strokes.length) return;
  const M = Math.max(W, H);
  ctx.save(); ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of strokes){
    ctx.lineWidth = s.r * 2 * M; const p = s.pts;
    if (p.length === 1){ ctx.beginPath(); ctx.arc(p[0].x * W, p[0].y * H, s.r * M, 0, Math.PI * 2); ctx.fill(); continue; }
    ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q.x * W, q.y * H) : ctx.moveTo(q.x * W, q.y * H)); ctx.stroke();
  }
  ctx.restore();
}
function drawBoxes(ctx, boxes, W, H, show){
  if (!boxes || !boxes.length) return;
  ctx.save(); ctx.fillStyle = '#fff';
  for (const b of boxes) ctx.fillRect(b.x0 * W, b.y0 * H, (b.x1 - b.x0) * W, (b.y1 - b.y0) * H);
  if (show){
    const lw = Math.max(2, Math.max(W, H) / 400);
    ctx.strokeStyle = '#f97316'; ctx.lineWidth = lw; ctx.setLineDash([lw * 3, lw * 2]); ctx.fillStyle = 'rgba(249,115,22,.10)';
    for (const b of boxes){ const r = [b.x0 * W, b.y0 * H, (b.x1 - b.x0) * W, (b.y1 - b.y0) * H]; ctx.fillRect(...r); ctx.strokeRect(...r); }
  }
  ctx.restore();
}
/* Annotations live in the page's own (un-rotated) coordinates, like real ink on the paper, so they turn with the page.
 * ink: {k:'ink', c, a, r, pts}   text: {k:'text', x, y, s, c, t, q}   signature: {k:'sig', x, y, w, url, ar, q}
 * sizes are fractions of the longer side; q = quarter turns the page was showing when the item was placed. */
const sigCache = new Map();
async function prepAnnots(annots){
  for (const a of annots || []) if (a.k === 'sig' && !sigCache.has(a.url)){
    const img = new Image(); img.src = a.url; try { await img.decode(); sigCache.set(a.url, img); } catch (e) {}
  }
}
const FONT = '-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
function drawAnnots(ctx, annots, W, H){
  if (!annots || !annots.length) return;
  const M = Math.max(W, H);
  for (const a of annots){
    ctx.save();
    if (a.k === 'ink'){
      ctx.globalAlpha = a.a == null ? 1 : a.a; ctx.strokeStyle = a.c; ctx.fillStyle = a.c; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = a.r * 2 * M;
      if (a.a != null && a.a < 1) ctx.globalCompositeOperation = 'multiply';
      const p = a.pts;
      if (p.length === 1){ ctx.beginPath(); ctx.arc(p[0].x * W, p[0].y * H, a.r * M, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q.x * W, q.y * H) : ctx.moveTo(q.x * W, q.y * H)); ctx.stroke(); }
    } else {
      ctx.translate(a.x * W, a.y * H); ctx.rotate(-(a.q || 0) * Math.PI / 2);
      if (a.k === 'text'){
        const fs = a.s * M; ctx.font = `${fs}px ${FONT}`; ctx.fillStyle = a.c; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
        String(a.t).split('\n').forEach((line, i, arr) => ctx.fillText(line, 0, (i - (arr.length - 1) / 2) * fs * 1.25));
      } else if (a.k === 'sig'){
        const img = sigCache.get(a.url); if (img){ const w = a.w * M, h = w * (a.ar || img.naturalHeight / img.naturalWidth); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(img, -w / 2, -h / 2, w, h); }
      }
    }
    ctx.restore();
  }
}
function finishCanvas(img, opts){ // processed image → rotated canvas with eraser strokes, AI boxes and annotations
  const c = imgToCanvas(img), cx = c.getContext('2d');
  if (opts.modelMask){ cx.save(); cx.globalCompositeOperation = 'source-over'; cx.drawImage(opts.modelMask, 0, 0, c.width, c.height); cx.restore(); }
  drawStrokes(cx, opts.strokes, c.width, c.height);
  drawBoxes(cx, opts.aiBoxes, c.width, c.height, opts.showBoxes);
  drawAnnots(cx, opts.annots, c.width, c.height);
  const rot = opts.rot || 0; if (!rot) return c;
  const r = document.createElement('canvas'), sw = rot % 2 === 1;
  r.width = sw ? c.height : c.width; r.height = sw ? c.width : c.height;
  const x = r.getContext('2d'); x.translate(r.width/2, r.height/2); x.rotate(rot * Math.PI / 2); x.drawImage(c, -c.width/2, -c.height/2);
  freeCanvas(c); return r;
}
Object.assign(App, { drawAnnots, prepAnnots, finishCanvas, FONT });

/* ---------- pages ---------- */
async function storeResult(page, canvas){
  page.outW = canvas.width; page.outH = canvas.height;
  page.outBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  const t = document.createElement('canvas'), k = 320 / Math.max(canvas.width, canvas.height);
  t.width = Math.max(1, Math.round(canvas.width * k)); t.height = Math.max(1, Math.round(canvas.height * k));
  const tx = t.getContext('2d'); tx.imageSmoothingQuality = 'high'; tx.drawImage(canvas, 0, 0, t.width, t.height);
  const tb = await canvasToBlob(t, 'image/jpeg', 0.8);
  if (page.thumbUrl) URL.revokeObjectURL(page.thumbUrl);
  page.thumbUrl = URL.createObjectURL(tb); page.thumbBlob = tb;
  const geo = JSON.stringify([page.quad, page.rot]); if (page.ocr && page.ocr.geo !== geo) page.ocr = null;   // cropped or turned differently: the old text boxes no longer fit
  freeCanvas(canvas); freeCanvas(t);
}
// full pipeline from the stored source photo (used after edits and for "re-process all")
async function reprocess(page, srcImg){
  if (!srcImg){ const c = await blobToCanvas(page.srcBlob); srcImg = getData(c); freeCanvas(c); }
  const r = await CV.scan(srcImg, page.quad, OUT_MAX, { filter: page.filter, hw: page.hw });
  let modelMask = null;
  if (page.hw && page.hw.model){
    try { const mr = await HWModel.handwritingMask(r.warped, t => { if (!App.camOpen()) busyText(t); }, r.out, { th: HWModel.strengthTh(page.hw.level) }); modelMask = mr.canvas; }
    catch (e){ console.error(e); toast('AI 模型無法載入，這一頁先不去手寫'); }
  }
  await prepAnnots(page.annots);
  await storeResult(page, finishCanvas(r.out, { ...page, modelMask }));
  if (modelMask) modelMask.width = 0;
  await savePage(page);
}
App.reprocess = reprocess;
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** split a page outline at fraction t of its width into the left and the right page */
function splitQuad(q, t){ const top = lerp(q[0], q[1], t), bot = lerp(q[3], q[2], t); return [[q[0], top, bot, q[3]], [top, q[1], q[2], bot]]; }
App.splitQuad = splitQuad;
function blankPage(src){ return { id: ++state.seq, docId: state.doc.id, srcW: src.width, srcH: src.height, filter: $('#defFilter').value, rot: 0, hw: defaultHw(), strokes: [], aiBoxes: [], annots: [], ocr: null }; }

/* an ID card: both sides at true size on one A4 sheet */
async function composeId(cards){ // cards: canvases of the straightened sides
  const DPI = 300, W = Math.round(8.27 * DPI), H = Math.round(11.69 * DPI), cw = Math.round(85.6 / 25.4 * DPI);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
  cards.forEach((card, i) => {
    const land = card.width >= card.height, w = cw, h = Math.round(cw * (land ? card.height / card.width : card.width / card.height));
    const cy = H * (cards.length === 1 ? 0.3 : i === 0 ? 0.27 : 0.62);
    x.save(); x.translate(W / 2, cy); if (!land) x.rotate(-Math.PI / 2);
    if (land) x.drawImage(card, -w / 2, -h / 2, w, h); else x.drawImage(card, -h / 2, -w / 2, h, w);
    x.restore();
  });
  return c;
}
async function cardCanvas(blob){
  const src = await blobToCanvas(blob, MAX_SRC), det = await CV.detect(getData(src));
  const quad = det ? det.quad : fullQuad(src.width, src.height, 0.02);
  const w = await CV.warp(getData(src), quad, 1600); freeCanvas(src); return imgToCanvas(w);
}
async function addIdCard(blobs){
  const cards = []; for (const b of blobs) cards.push(await cardCanvas(b));
  const sheet = await composeId(cards); cards.forEach(freeCanvas);
  const page = blankPage(sheet); page.filter = 'original'; page.hw = { color: false, pencil: false, pencilT: 0.45, model: false }; page.fixed = true;
  page.srcBlob = await canvasToBlob(sheet, 'image/jpeg', 0.92); page.quad = fullQuad(sheet.width, sheet.height, 0); page.uncertain = false;
  await reprocess(page, getData(sheet)); freeCanvas(sheet);
  state.pages.push(page); await touchDoc(); return page;
}
/* PDF 匯入：用 pdf.js 把每一頁畫成圖片，再當成一般頁面處理（第一次用到才載入） */
let pdfjsLib = null;
const absUrl = p => new URL(p, document.baseURI).href;
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
async function pdfPages(file, each){ // each(blob, i, n) is awaited for every page in turn
  if (!pdfjsLib){ pdfjsLib = await import(absUrl('pdfjs/pdf.min.mjs')); pdfjsLib.GlobalWorkerOptions.workerSrc = absUrl('pdfjs/pdf.worker.min.mjs'); }
  const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: absUrl('pdfjs/cmaps/'), cMapPacked: true, standardFontDataUrl: absUrl('pdfjs/standard_fonts/'), wasmUrl: absUrl('pdfjs/wasm/') });
  const pdf = await task.promise;
  try {
    for (let i = 1; i <= pdf.numPages; i++){
      const pg = await pdf.getPage(i), v0 = pg.getViewport({ scale: 1 }), scale = Math.min(4, OUT_MAX / Math.max(v0.width, v0.height)), vp = pg.getViewport({ scale });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: ctx, canvas: c, viewport: vp }).promise;
      const blob = await canvasToBlob(c, 'image/jpeg', 0.92); freeCanvas(c); pg.cleanup();
      await each(blob, i, pdf.numPages);
    }
  } finally { try { await task.destroy(); } catch (e) {} }
}
let addQueue = Promise.resolve(), queued = 0;
/** files → pages of the open document (a new document is started when none is open). mode: 'doc' | 'book' | 'id' */
function addFiles(files, mode = 'doc'){
  const list = Array.from(files || []).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name || '') || isPdf(f));
  if (!list.length) return Promise.resolve(0);
  queued += list.length;
  const run = addQueue.then(async () => {
    if (!state.doc){ const pdf = list.find(isPdf); state.doc = newDoc(pdf ? (pdf.name || '').replace(/\.pdf$/i, '') : null); state.pages = []; }
    const quiet = App.camOpen(); let failed = 0, added = 0;
    if (mode === 'id'){
      try { if (!quiet) await busy('排版證件…'); for (let i = 0; i < list.length; i += 2){ await addIdCard(list.slice(i, i + 2)); added++; } }
      catch (e){ failed++; console.error(e); }
      queued -= list.length;
    } else {
      // one photo (or one page of a PDF) → one page, or two in book mode. full: the picture already is the page, no outline to find
      const one = async (blob, full, label) => {
        if (!quiet) await busy(label);
        const src = await blobToCanvas(blob, MAX_SRC);
        const srcBlob = full && blob.type === 'image/jpeg' ? blob : await canvasToBlob(src, 'image/jpeg', 0.92);
        const det = full ? null : await CV.detect(getData(src)); // detect transfers its buffer, so read again for scan
        const quad = det ? det.quad : fullQuad(src.width, src.height, full ? 0 : 0.02);
        let quads = [quad];
        if (mode === 'book'){ const t = await CV.gutter(getData(src), quad); quads = splitQuad(quad, t); }
        for (const q of quads){
          const page = blankPage(src); page.srcBlob = srcBlob; page.quad = q;
          page.detScore = det ? det.score : 0; page.uncertain = full || mode === 'book' ? false : (!det || !det.certain);
          await reprocess(page, getData(src));
          state.pages.push(page); added++;
        }
        freeCanvas(src); await touchDoc(); App.render();
      };
      for (const f of list){
        try {
          if (isPdf(f)) await pdfPages(f, (blob, i, n) => one(blob, true, `讀取 PDF… 第 ${i} / ${n} 頁`));
          else await one(f, false, queued > 1 ? `處理第 ${state.pages.length + 1} 頁…（還有 ${queued - 1} 張）` : '處理中…');
        } catch (e){ failed++; console.error(e); }
        queued--;
      }
    }
    if (!quiet) done();
    App.render();
    if (failed) toast(`有 ${failed} 張照片處理失敗` + (failed === list.length ? '，可能是格式不支援' : ''));
    else if (added === 1 && !quiet && mode === 'doc' && state.pages[state.pages.length - 1].uncertain){
      toast('不太確定紙張邊緣在哪，請確認四個角', 3500); App.openEditor(state.pages[state.pages.length - 1]);
    }
    else if (added && !quiet){
      const unsure = state.pages.slice(-added).filter(p => p.uncertain).length;
      toast(unsure ? `已加入 ${added} 頁，有 ${unsure} 頁的邊框不太確定（縮圖上有 ⚠），點進去確認` : `已加入 ${added} 頁，點縮圖可以調整`, 4000);
    }
    return added;
  });
  addQueue = run.catch(() => {});
  return run;
}
Object.assign(App, { addFiles, addIdCard, blankPage });

/* ---------- export ---------- */
function drawWatermark(ctx, W, H, text){
  if (!text) return;
  const fs = Math.max(W, H) / 22; ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = '#374151'; ctx.font = `600 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width + fs * 3, th = fs * 6;
  ctx.translate(W / 2, H / 2); ctx.rotate(-Math.PI / 6); const R = Math.hypot(W, H);
  for (let y = -R, row = 0; y <= R; y += th, row++) for (let x = -R + (row % 2 ? tw / 2 : 0); x <= R; x += tw) ctx.fillText(text, x, y);
  ctx.restore();
}
/** the finished page as JPEG bytes for export (resized for "standard" quality, with the document's watermark if any) */
async function pageJpeg(p, quality, wm){
  if (quality === 'high' && !wm) return { bytes: new Uint8Array(await p.outBlob.arrayBuffer()), w: p.outW, h: p.outH };
  const c = await blobToCanvas(p.outBlob, quality === 'high' ? Infinity : 2000);
  if (wm) drawWatermark(c.getContext('2d'), c.width, c.height, wm);
  const b = await canvasToBlob(c, 'image/jpeg', quality === 'high' ? 0.9 : 0.85), r = { bytes: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height, blob: b };
  freeCanvas(c); return r;
}
async function buildPdf(doc, pages, opts, onStep){
  const out = [], A4 = [595.28, 841.89];
  for (let i = 0; i < pages.length; i++){
    onStep && onStep(i);
    const p = pages[i], land = p.outW > p.outH, j = await pageJpeg(p, opts.quality, opts.wm);
    let pw, ph;
    if (opts.size === 'a4'){ pw = land ? A4[1] : A4[0]; ph = land ? A4[0] : A4[1]; }
    else if (land){ ph = A4[0]; pw = A4[0] * p.outW / p.outH; } else { pw = A4[0]; ph = A4[0] * p.outH / p.outW; }
    const k = Math.min(pw / p.outW, ph / p.outH), w = p.outW * k, h = p.outH * k;
    out.push({ jpeg: j.bytes, imgW: j.w, imgH: j.h, pw, ph, x: (pw - w) / 2, y: (ph - h) / 2, w, h, words: opts.text !== false && p.ocr ? p.ocr.words : [] });
  }
  return PDFWriter.build(out, { title: doc.name });
}
async function buildLongImage(pages, wm){
  // phones refuse canvases above ~16 million pixels: narrow the strip when there are many pages
  const ratio = pages.reduce((a, p) => a + p.outH / p.outW, 0), W = Math.min(1240, Math.floor(Math.sqrt(15.5e6 / ratio)));
  if (W < 480) throw new Error('頁數太多，長圖放不下，請改匯出 PDF');
  let H = 0; const hs = pages.map(p => { const h = Math.round(W * p.outH / p.outW); H += h; return h; });
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; let y = 0;
  for (let i = 0; i < pages.length; i++){ const pc = await blobToCanvas(pages[i].outBlob); x.drawImage(pc, 0, y, W, hs[i]); if (wm){ x.save(); x.translate(0, y); drawWatermark(x, W, hs[i], wm); x.restore(); } freeCanvas(pc); y += hs[i]; }
  const b = await canvasToBlob(c, 'image/jpeg', 0.85); freeCanvas(c); return b;
}
function docText(pages){ return pages.map((p, i) => (pages.length > 1 ? `── 第 ${i + 1} 頁 ──\n` : '') + (p.ocr && p.ocr.text || '')).join('\n\n'); }
function wordDoc(name, pages){ // Word opens an HTML file saved as .doc
  const body = pages.map((p, i) => (p.ocr && p.ocr.text || '').split('\n').map(l => `<p>${esc(l)}</p>`).join('') + (i < pages.length - 1 ? '<br clear="all" style="page-break-before:always">' : '')).join('');
  return new Blob(['﻿<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>' + esc(name) + '</title><style>body{font-family:"Microsoft JhengHei","PMingLiU",serif;font-size:12pt;line-height:1.6}p{margin:0 0 4pt}</style></head><body>' + body + '</body></html>'], { type: 'application/msword' });
}
Object.assign(App, { pageJpeg, buildPdf, buildLongImage, docText, wordDoc, drawWatermark });
})();
