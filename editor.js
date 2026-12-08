/* 隨手掃描 — 單頁編輯：邊框 → 效果／去手寫 → 標註／簽名 */
(() => {
'use strict';
const App = window.App, { $, state, toast, busy, done, CV, cloneImg, getData, freeCanvas, dist } = App;
const FILTERS = [{id:'original',name:'原圖'},{id:'enhance',name:'增強'},{id:'gray',name:'灰階'},{id:'bw',name:'黑白'}];
const ed = App.ed = { page: null, src: null, srcData: null, draft: null, step: 'crop', scale: 1, drag: null, prevBase: null, out: null, eraser: false, busy: false, tool: null, pend: null };

async function openEditor(page){
  await busy('開啟中…');
  try { ed.src = await App.blobToCanvas(page.srcBlob); }
  catch (e){ done(); toast('無法開啟這一頁'); return; }
  ed.page = page; ed.srcData = null; ed.prevBase = null; ed.out = null; ed.eraser = false; ed.maskCache = null; ed.tool = null; ed.pend = null;
  ed.draft = { quad: page.quad.map(p => ({...p})), filter: page.filter, rot: page.rot, hw: { ...page.hw }, strokes: page.strokes.map(s => ({ r: s.r, pts: s.pts.slice() })), aiBoxes: (page.aiBoxes || []).map(b => ({ ...b })), annots: (page.annots || []).map(a => ({ ...a, pts: a.pts ? a.pts.slice() : undefined })) };
  await App.prepAnnots(ed.draft.annots);
  $('#editor').classList.remove('hidden');
  done(); setStep(page.fixed ? 'adjust' : 'crop');
}
App.openEditor = openEditor;
function closeEditor(){
  $('#editor').classList.add('hidden');
  freeCanvas(ed.src); ed.src = null; ed.srcData = null; ed.prevBase = null; ed.out = null; ed.page = null;
  if (ed.maskCache && ed.maskCache.canvas) ed.maskCache.canvas.width = 0; ed.maskCache = null;
  freeCanvas($('#cropCanvas')); freeCanvas($('#prevCanvas'));
  resetDel();
}
function setStep(step){
  ed.step = step;
  const crop = step === 'crop', ann = step === 'annot';
  $('#cropBox').classList.toggle('hidden', !crop); $('#cropTools').classList.toggle('hidden', !crop);
  $('#prevCanvas').classList.toggle('hidden', crop); $('#adjTools').classList.toggle('hidden', step !== 'adjust'); $('#annTools').classList.toggle('hidden', !ann);
  $('#eTitle').textContent = crop ? '調整邊框' : ann ? '標註／簽名' : '調整效果';
  $('#eBack').textContent = crop ? '返回' : '上一步';
  $('#eNext').textContent = crop ? '下一步' : ann ? '好了' : '完成';
  if (ann){ ed.eraser = false; setTool(ed.tool || 'pen', true); }
  requestAnimationFrame(() => crop ? layoutCrop() : (ed.out ? paint() : renderPreview()));
}
function stageSize(){ const r = $('#stage').getBoundingClientRect(); return { w: Math.max(50, r.width - 32), h: Math.max(50, r.height - 32) }; }

/* ---------- step 1: the four corners ---------- */
function layoutCrop(){
  if (!ed.src) return;
  const { w, h } = stageSize(), W = ed.src.width, H = ed.src.height;
  const s = Math.min(w / W, h / H); ed.scale = s;
  const cw = Math.round(W * s), ch = Math.round(H * s), dpr = Math.min(2, window.devicePixelRatio || 1);
  const box = $('#cropBox'); box.style.width = cw + 'px'; box.style.height = ch + 'px';
  const cv = $('#cropCanvas'); cv.width = Math.min(W, Math.round(cw * dpr)); cv.height = Math.min(H, Math.round(ch * dpr));
  const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(ed.src, 0, 0, cv.width, cv.height);
  $('#overlay').setAttribute('viewBox', `0 0 ${W} ${H}`);
  drawOverlay();
}
function drawOverlay(){
  const W = ed.src.width, H = ed.src.height, s = ed.scale, q = ed.draft.quad;
  const pts = q.map(p => `${p.x},${p.y}`).join(' ');
  const sw = 2.5 / s, r = 11 / s;
  let html = `<path fill="rgba(0,0,0,.5)" fill-rule="evenodd" d="M0 0H${W}V${H}H0Z M${q.map(p => `${p.x} ${p.y}`).join(' L')}Z"/>`;
  html += `<polygon points="${pts}" fill="rgba(20,184,166,.12)" stroke="#2dd4bf" stroke-width="${sw}"/>`;
  q.forEach((p, i) => { html += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${ed.drag && ed.drag.i === i ? '#2dd4bf' : 'rgba(255,255,255,.25)'}" stroke="#fff" stroke-width="${sw}"/>`; });
  $('#overlay').innerHTML = html;
}
function evtToSrc(e){ const r = $('#overlay').getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * ed.src.width, y: (e.clientY - r.top) / r.height * ed.src.height }; }
function drawLoupe(p){
  const L = $('#loupe'), ctx = L.getContext('2d'), z = ed.scale * 2.5 * 2;
  const box = $('#cropBox'), cx = box.offsetLeft + p.x * ed.scale, cy = box.offsetTop + p.y * ed.scale;
  L.style.left = (cx < 170 && cy < 170) ? ($('#stage').clientWidth - 132) + 'px' : '12px';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 240, 240);
  ctx.drawImage(ed.src, p.x - 120 / z, p.y - 120 / z, 240 / z, 240 / z, 0, 0, 240, 240);
  ctx.save(); ctx.translate(120, 120); ctx.scale(z, z); ctx.translate(-p.x, -p.y);
  const q = ed.draft.quad; ctx.beginPath(); q.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)); ctx.closePath();
  ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 3 / z; ctx.stroke(); ctx.restore();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(120, 100); ctx.lineTo(120, 140); ctx.moveTo(100, 120); ctx.lineTo(140, 120); ctx.stroke();
}
const ov = $('#overlay');
ov.addEventListener('pointerdown', e => {
  if (!ed.src) return;
  const p = evtToSrc(e), q = ed.draft.quad;
  let bi = -1, bd = Infinity; q.forEach((c, i) => { const d0 = dist(c, p) * ed.scale; if (d0 < bd){ bd = d0; bi = i; } });
  if (bd > 48) return;
  e.preventDefault(); ov.setPointerCapture(e.pointerId);
  ed.drag = { i: bi, start: p, orig: { ...q[bi] } };
  $('#loupe').classList.remove('hidden'); drawLoupe(q[bi]); drawOverlay();
});
ov.addEventListener('pointermove', e => {
  if (!ed.drag) return; e.preventDefault();
  const p = evtToSrc(e), W = ed.src.width, H = ed.src.height, d0 = ed.drag;
  const np = { x: Math.min(W, Math.max(0, d0.orig.x + p.x - d0.start.x)), y: Math.min(H, Math.max(0, d0.orig.y + p.y - d0.start.y)) };
  ed.draft.quad[d0.i] = np; drawOverlay(); drawLoupe(np);
});
const endDrag = () => { if (!ed.drag) return; ed.drag = null; $('#loupe').classList.add('hidden'); drawOverlay(); };
ov.addEventListener('pointerup', endDrag); ov.addEventListener('pointercancel', endDrag);
function ensureSrcData(){ if (!ed.srcData) ed.srcData = getData(ed.src); return ed.srcData; }
$('#tAuto').addEventListener('click', async () => {
  await busy('偵測中…');
  try { const det = await CV.detect(cloneImg(ensureSrcData())); ed.draft.quad = det ? det.quad : App.fullQuad(ed.src.width, ed.src.height, 0.02); drawOverlay(); toast(det ? `已重新偵測（${App.VER}）` : '找不到紙張邊緣，請手動拖曳'); }
  catch (e){ toast('偵測失敗'); }
  done();
});
$('#tFull').addEventListener('click', () => { ed.draft.quad = App.fullQuad(ed.src.width, ed.src.height, 0); drawOverlay(); });
// one photo of an open book or a folded sheet → two pages
$('#tSplit').addEventListener('click', async () => {
  if (ed.busy || !ed.page) return;
  if (!App.isConvex(ed.draft.quad)){ toast('四個角的位置交叉了，請重新調整'); return; }
  ed.busy = true; await busy('切成兩頁…');
  try {
    const p = ed.page, src = ensureSrcData(), t = await CV.gutter(cloneImg(src), ed.draft.quad);
    const [ql, qr] = App.splitQuad(ed.draft.quad.map(x => ({ ...x })), t);
    const right = App.blankPage(ed.src); Object.assign(right, { srcBlob: p.srcBlob, quad: qr, filter: ed.draft.filter, rot: ed.draft.rot, hw: { ...ed.draft.hw }, uncertain: false });
    Object.assign(p, { quad: ql, filter: ed.draft.filter, rot: ed.draft.rot, hw: { ...ed.draft.hw }, strokes: [], aiBoxes: [], annots: [], uncertain: false });
    await App.reprocess(p, cloneImg(src)); await App.reprocess(right, cloneImg(src));
    state.pages.splice(state.pages.indexOf(p) + 1, 0, right); await App.touchDoc();
    done(); closeEditor(); App.render(); toast('已切成左右兩頁，中線不準的話點進去拖四個角');
  } catch (e){ console.error(e); done(); toast('切頁失敗'); }
  finally { ed.busy = false; }
});

/* ---------- step 2: filter and handwriting removal ---------- */
let previewSeq = 0;
async function renderPreview(){
  if (!ed.src) return;
  const my = ++previewSeq;
  if (!ed.prevBase){ await busy('校正中…'); ed.prevBase = await CV.warp(cloneImg(ensureSrcData()), ed.draft.quad, App.PREV_MAX); }
  else await busy('套用效果…');
  if (my !== previewSeq || !ed.src) return;
  let out;
  try { out = await CV.process(cloneImg(ed.prevBase), { filter: ed.draft.filter, hw: ed.draft.hw }); }
  catch (e){ console.error(e); done(); toast('處理失敗'); return; }
  if (my !== previewSeq || !ed.src) return;
  let modelMask = null;
  if (ed.draft.hw.model){
    const sig = [ed.draft.filter, !!ed.draft.hw.color, !!ed.draft.hw.pencil, ed.draft.hw.pencilT, ed.prevBase.width, ed.draft.hw.level].join('|');
    if (ed.maskCache && ed.maskCache.sig === sig) modelMask = ed.maskCache.canvas;
    else {
      try {
        const r = await HWModel.handwritingMask(cloneImg(ed.prevBase), t => App.busyText(t), out, { th: HWModel.strengthTh(ed.draft.hw.level) });
        if (my !== previewSeq || !ed.src) return;
        if (ed.maskCache && ed.maskCache.canvas) ed.maskCache.canvas.width = 0;
        ed.maskCache = { sig, canvas: r.canvas }; modelMask = r.canvas;
      } catch (e){ console.error(e); toast('AI 模型無法載入'); ed.draft.hw.model = false; }
    }
  }
  ed.out = out; ed.outMask = modelMask;
  paint(); done(); syncAdjUI();
}
function paint(){ // processed image + eraser + boxes + annotations → the preview canvas
  if (!ed.out) return;
  const c = App.finishCanvas(cloneImg(ed.out), { ...ed.draft, showBoxes: ed.step === 'adjust', modelMask: ed.draft.hw.model ? ed.outMask : null });
  const pc = $('#prevCanvas'); pc.width = c.width; pc.height = c.height; pc.getContext('2d').drawImage(c, 0, 0); freeCanvas(c);
  const { w, h } = stageSize(), s = Math.min(w / pc.width, h / pc.height);
  pc.style.width = Math.round(pc.width * s) + 'px'; pc.style.height = Math.round(pc.height * s) + 'px';
  pc.style.touchAction = (ed.eraser || ed.step === 'annot') ? 'none' : ''; pc.style.cursor = (ed.eraser || ed.step === 'annot') ? 'crosshair' : '';
}
function syncAdjUI(){
  if (!ed.draft) return;
  const dft = ed.draft, hw = dft.hw;
  $('#chips').innerHTML = FILTERS.map(f => `<button class="chip ${f.id === dft.filter ? 'on' : ''}" data-f="${f.id}">${f.name}</button>`).join('');
  $('#hwColor').classList.toggle('on', !!hw.color);
  $('#hwPencil').classList.toggle('on', !!hw.pencil);
  $('#hwModel').classList.toggle('on', !!hw.model);
  $('#hwErase').classList.toggle('on', !!ed.eraser);
  $('#pencilRow').classList.toggle('hidden', !hw.pencil || ed.eraser);
  $('#eraseRow').classList.toggle('hidden', !ed.eraser);
  $('#aiLevelRow').classList.toggle('hidden', !hw.model || ed.eraser); $('#aiLevel').value = hw.level == null ? 50 : hw.level;
  $('#pencilT').value = Math.round((hw.pencilT || 0.45) * 100);
  $('#undoStroke').disabled = !dft.strokes.length;
  $('#hwAI').classList.toggle('hidden', App.inClaude && !App.sampleApi);
  $('#aiRow').classList.toggle('hidden', !dft.aiBoxes.length || ed.eraser);
  $('#aiInfo').textContent = `AI 擦掉 ${dft.aiBoxes.length} 處（橘框），點框可還原`;
  $('#tAnnot').textContent = dft.annots.length ? `✍ 標註／簽名（${dft.annots.length}）` : '✍ 標註／簽名';
  const pc = $('#prevCanvas'); pc.style.touchAction = ed.eraser ? 'none' : ''; pc.style.cursor = ed.eraser ? 'crosshair' : '';
}
App.syncAdjUI = () => { if (ed.page && ed.step === 'adjust') syncAdjUI(); };
$('#chips').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; ed.draft.filter = b.dataset.f; renderPreview(); });
$('#hwColor').addEventListener('click', () => { ed.draft.hw.color = !ed.draft.hw.color; renderPreview(); });
$('#hwPencil').addEventListener('click', () => { ed.draft.hw.pencil = !ed.draft.hw.pencil; if (!ed.draft.hw.pencilT) ed.draft.hw.pencilT = 0.45; renderPreview(); if (ed.draft.hw.pencil) toast('鉛筆字還在的話，把強度往右拉'); });
$('#hwErase').addEventListener('click', () => { ed.eraser = !ed.eraser; syncAdjUI(); if (ed.eraser) toast('用手指塗掉剩下的字'); });
$('#hwModel').addEventListener('click', () => { ed.draft.hw.model = !ed.draft.hw.model; renderPreview(); if (ed.draft.hw.model) toast('AI 會把黑筆、藍筆、鉛筆的手寫擦掉，印刷優先保留；沒擦乾淨的用橡皮擦補'); });
let pencilTimer = null, levelTimer = null;
$('#aiLevel').addEventListener('input', e => { ed.draft.hw.level = Number(e.target.value); clearTimeout(levelTimer); levelTimer = setTimeout(renderPreview, 300); });
$('#pencilT').addEventListener('input', e => { ed.draft.hw.pencilT = e.target.value / 100; clearTimeout(pencilTimer); pencilTimer = setTimeout(renderPreview, 250); });
$('#undoStroke').addEventListener('click', () => { ed.draft.strokes.pop(); paint(); syncAdjUI(); });
function dispToPre(u, v, rot){
  if (rot === 1) return { x: v, y: 1 - u };
  if (rot === 2) return { x: 1 - u, y: 1 - v };
  if (rot === 3) return { x: 1 - v, y: u };
  return { x: u, y: v };
}
const pc = $('#prevCanvas'); let cur = null, lastDisp = null;
function pcPoint(e){ const r = pc.getBoundingClientRect(); return { u: (e.clientX - r.left) / r.width, v: (e.clientY - r.top) / r.height }; }
function brushR(){ return Number($('#brush').value) / 1000; }

/* ---------- step 3: annotate ---------- */
const COLORS = ['#111827', '#1d4ed8', '#dc2626', '#facc15'];
const ann = { color: '#111827', size: 30 };
const penR = () => 0.0008 + ann.size * 0.00006, textS = () => 0.012 + ann.size * 0.0006, sigW = () => 0.08 + ann.size * 0.005;
function setTool(tool, quiet){
  ed.tool = tool; ed.pend = null;
  document.querySelectorAll('#annTools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
  if (tool === 'hl' && ann.color !== '#facc15'){ ann.color = '#facc15'; } else if (tool !== 'hl' && ann.color === '#facc15') ann.color = '#111827';
  $('#swatches').innerHTML = COLORS.map(c => `<button class="sw ${c === ann.color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="顏色"></button>`).join('');
  $('#swatches').classList.toggle('hidden', tool === 'sig');
  $('#annSizeLab').textContent = tool === 'text' || tool === 'sig' ? '大小' : '粗細';
  $('#annHint').textContent = tool === 'pen' ? '直接在頁面上寫或畫' : tool === 'hl' ? '在要強調的地方塗過去' : tool === 'text' ? '點一下頁面決定位置，再點可以換位置' : '點一下頁面決定簽名位置，再點可以換位置';
  $('#annUndo').disabled = !ed.draft.annots.length;
  if (quiet) return;
  if (tool === 'text') newText(); else if (tool === 'sig') pickSignature();
}
async function newText(){
  const t = await App.ask('要加上的文字', '', '例如：姓名、日期、備註', '加上去');
  if (!t){ return; }
  const c = dispToPre(0.5, 0.5, ed.draft.rot);
  ed.pend = { k: 'text', x: c.x, y: c.y, s: textS(), c: ann.color, t, q: ed.draft.rot }; ed.draft.annots.push(ed.pend); paint(); $('#annUndo').disabled = false;
}
async function pickSignature(){
  const saved = await App.dbAll('sigs');
  let drawn = false;
  const r = await App.sheet({ title: '簽名', sub: '在下面的框裡簽名；簽過的會存在這台裝置，下次直接點來用。',
    html: (saved.length ? `<div class="siglist">${saved.map(s => `<button data-sig="${s.id}"><img alt="簽名" src="${s.url}"></button>`).join('')}</div>` : '') + '<canvas class="sigpad" id="sigPad"></canvas>',
    items: [{ label: '使用這個簽名', cls: 'primary', value: 'use' }, { label: '清掉重簽', value: 'clear' }].concat(saved.length ? [{ label: '刪除存過的簽名', cls: 'danger', value: 'wipe' }] : []),
    onPick: (v, b) => {
      if (v !== 'use') return v;
      if (!drawn) return 'empty';
      const pad = b.querySelector('#sigPad'), d = pad.getContext('2d').getImageData(0, 0, pad.width, pad.height).data;
      let x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
      for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 20){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const m = 8; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(pad.width, x1 + m); y1 = Math.min(pad.height, y1 + m);
      const t = document.createElement('canvas'); t.width = x1 - x0; t.height = y1 - y0; t.getContext('2d').drawImage(pad, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
      return 'url:' + t.toDataURL('image/png');
    },
    setup: b => {
      const pad = b.querySelector('#sigPad'), dpr = Math.min(3, window.devicePixelRatio || 1), r0 = pad.getBoundingClientRect();
      pad.width = Math.round(r0.width * dpr); pad.height = Math.round(r0.height * dpr);
      const x = pad.getContext('2d'); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#111827'; x.lineWidth = 2.6 * dpr;
      let last = null; const pt = e => { const r = pad.getBoundingClientRect(); return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr }; };
      pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); last = pt(e); drawn = true; x.beginPath(); x.arc(last.x, last.y, x.lineWidth / 2, 0, 6.3); x.fillStyle = '#111827'; x.fill(); });
      pad.addEventListener('pointermove', e => { if (!last) return; e.preventDefault(); const p = pt(e); x.beginPath(); x.moveTo(last.x, last.y); x.lineTo(p.x, p.y); x.stroke(); last = p; });
      const up = () => { last = null; }; pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
      b.querySelectorAll('[data-sig]').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); const s = saved.find(z => String(z.id) === btn.dataset.sig); App.closeSheet('url:' + s.url); }));
    } });
  if (r === 'clear') return pickSignature();
  if (r === 'wipe'){ for (const s of saved) await App.dbDel('sigs', s.id); toast('已刪除存過的簽名'); return pickSignature(); }
  if (r === 'empty'){ toast('先在框裡簽名'); return pickSignature(); }
  if (typeof r !== 'string' || !r.startsWith('url:')) return;
  const url = r.slice(4);
  if (!saved.some(s => s.url === url)) await App.dbPut('sigs', { id: Date.now(), url });
  const item = { k: 'sig', x: 0, y: 0, w: sigW(), url, q: ed.draft.rot }; await App.prepAnnots([item]);
  const img = new Image(); img.src = url; try { await img.decode(); item.ar = img.naturalHeight / img.naturalWidth; } catch (e) {}
  const c = dispToPre(0.5, 0.62, ed.draft.rot); item.x = c.x; item.y = c.y;
  ed.pend = item; ed.draft.annots.push(item); paint(); $('#annUndo').disabled = false;
}
$('#annTools').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
$('#swatches').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; ann.color = b.dataset.c; const keep = ed.pend; if (keep && keep.k === 'text'){ keep.c = ann.color; paint(); } setTool(ed.tool, true); ed.pend = keep; });
$('#annSize').addEventListener('input', e => { ann.size = Number(e.target.value); if (ed.pend){ if (ed.pend.k === 'text') ed.pend.s = textS(); else if (ed.pend.k === 'sig') ed.pend.w = sigW(); paint(); } });
$('#annUndo').addEventListener('click', () => { ed.draft.annots.pop(); ed.pend = null; paint(); $('#annUndo').disabled = !ed.draft.annots.length; });
$('#tAnnot').addEventListener('click', () => setStep('annot'));

/* ---------- drawing on the preview: eraser (step 2) and annotations (step 3) ---------- */
pc.addEventListener('pointerdown', e => {
  if (ed.step === 'annot'){
    const p = pcPoint(e), q = dispToPre(p.u, p.v, ed.draft.rot);
    if (ed.tool === 'pen' || ed.tool === 'hl'){
      e.preventDefault(); pc.setPointerCapture(e.pointerId);
      const hl = ed.tool === 'hl';
      cur = { k: 'ink', c: ann.color, a: hl ? 0.4 : 1, r: penR() * (hl ? 5 : 1), pts: [q] }; lastDisp = p;
    } else if (ed.pend){ ed.pend.x = q.x; ed.pend.y = q.y; paint(); }
    else if (ed.tool === 'text') newText(); else if (ed.tool === 'sig') pickSignature();
    return;
  }
  if (!ed.eraser){
    const bx = ed.draft && ed.draft.aiBoxes; if (!bx || !bx.length) return;
    const p = pcPoint(e), q = dispToPre(p.u, p.v, ed.draft.rot);
    const i = bx.findIndex(b => q.x >= b.x0 && q.x <= b.x1 && q.y >= b.y0 && q.y <= b.y1);
    if (i >= 0){ bx.splice(i, 1); paint(); syncAdjUI(); toast('已還原這一塊'); }
    return;
  }
  e.preventDefault(); pc.setPointerCapture(e.pointerId);
  const p = pcPoint(e); cur = { r: brushR(), pts: [dispToPre(p.u, p.v, ed.draft.rot)] }; lastDisp = p;
  const ctx = pc.getContext('2d'), M = Math.max(pc.width, pc.height);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.u * pc.width, p.v * pc.height, cur.r * M, 0, Math.PI * 2); ctx.fill();
});
pc.addEventListener('pointermove', e => {
  if (!cur) return; e.preventDefault();
  const p = pcPoint(e), ctx = pc.getContext('2d'), M = Math.max(pc.width, pc.height);
  ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = cur.r * 2 * M;
  if (cur.k === 'ink'){ ctx.strokeStyle = cur.c; ctx.globalAlpha = cur.a; if (cur.a < 1) ctx.globalCompositeOperation = 'multiply'; } else ctx.strokeStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(lastDisp.u * pc.width, lastDisp.v * pc.height); ctx.lineTo(p.u * pc.width, p.v * pc.height); ctx.stroke(); ctx.restore();
  cur.pts.push(dispToPre(p.u, p.v, ed.draft.rot)); lastDisp = p;
});
const endStroke = () => {
  if (!cur) return;
  if (cur.k === 'ink'){ ed.draft.annots.push(cur); cur = null; paint(); $('#annUndo').disabled = false; }
  else { ed.draft.strokes.push(cur); cur = null; $('#undoStroke').disabled = false; }
};
pc.addEventListener('pointerup', endStroke); pc.addEventListener('pointercancel', endStroke);

/* ---------- finishing ---------- */
$('#tRot').addEventListener('click', () => { ed.draft.rot = (ed.draft.rot + 1) % 4; paint(); });
$('#eBack').addEventListener('click', () => { if (ed.step === 'annot') setStep('adjust'); else if (ed.step === 'adjust' && !ed.page.fixed) setStep('crop'); else closeEditor(); });
$('#eNext').addEventListener('click', async () => {
  if (ed.busy) return;
  if (ed.step === 'crop'){
    if (!App.isConvex(ed.draft.quad)){ toast('四個角的位置交叉了，請重新調整'); return; }
    ed.prevBase = null; ed.out = null; ed.maskCache = null; setStep('adjust');
  } else if (ed.step === 'annot'){ ed.pend = null; setStep('adjust'); syncAdjUI(); }
  else { ed.busy = true; try { await commit(); } finally { ed.busy = false; } closeEditor(); App.render(); }
});
async function commit(){
  const p = ed.page; if (!p) return;
  await busy('儲存中…');
  p.quad = ed.draft.quad.map(x => ({...x})); p.filter = ed.draft.filter; p.rot = ed.draft.rot; p.uncertain = false;
  p.hw = { ...ed.draft.hw }; p.strokes = ed.draft.strokes.map(s => ({ r: s.r, pts: s.pts.slice() })); p.aiBoxes = ed.draft.aiBoxes.map(b => ({ ...b })); p.annots = ed.draft.annots.map(a => ({ ...a }));
  try { await App.reprocess(p, cloneImg(ensureSrcData())); await App.touchDoc(); } catch (e){ console.error(e); toast('處理失敗，請再試一次'); }
  done();
}
let delArmed = null;
function resetDel(){ clearTimeout(delArmed); delArmed = null; $('#tDel').textContent = '刪除此頁'; }
$('#tDel').addEventListener('click', async () => {
  if (!delArmed){ $('#tDel').textContent = '再按一次確認'; delArmed = setTimeout(resetDel, 3000); return; }
  const p = ed.page; closeEditor(); if (p) await App.removePage(p); App.render(); toast('已刪除');
});
$('#tSaveImg').addEventListener('click', async () => {
  if (ed.busy) return; ed.busy = true;
  try { await commit(); App.render(); const i = state.pages.indexOf(ed.page) + 1; await App.saveFiles([new File([ed.page.outBlob], `${App.safeFile(state.doc.name)}_第${i}頁.jpg`, { type: 'image/jpeg' })]); }
  finally { ed.busy = false; }
});
window.addEventListener('resize', () => { if (ed.src){ ed.step === 'crop' ? layoutCrop() : paint(); } });

/* ---------- ☁️ 問 Claude：請 Claude 找出手寫（只在 Claude 版） ---------- */
const AI_PROMPT = `這張圖是一頁考卷或講義的掃描。我在圖上加了淺藍色的格線和 0–1000 的座標數字，只是用來讓你標位置，不屬於紙本內容。

請找出頁面上「所有手寫的內容」：學生作答（選項字母、數字、文字）、計算過程、草稿、圈選、劃線、打勾打叉、塗改、批改分數、簽名，不論是黑筆、藍筆、紅筆或鉛筆。
不要包含任何印刷的東西：題目文字、題號、印刷的選項、表格線、印刷的答案格、圖表、頁首頁尾。

每一處手寫給一個矩形框，座標用 0–1000（左上角是 0,0，x 往右、y 往下）。框要緊貼筆跡、但要把整個筆跡完整包住；距離很近的手寫可以合併成一個框。如果手寫和印刷字重疊，框只框手寫的部分，盡量不要蓋到印刷字。

只回傳 JSON 陣列，例如：[{"x0":120,"y0":340,"x1":180,"y1":372}]。沒有手寫就回傳 []。`;
function gridOverlay(src){
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const W = c.width, H = c.height, fs = Math.max(12, Math.round(Math.max(W, H) / 70));
  x.strokeStyle = 'rgba(56,152,255,.45)'; x.lineWidth = Math.max(1, Math.max(W, H) / 1200);
  x.fillStyle = 'rgba(37,99,235,.9)'; x.font = `${fs}px sans-serif`; x.textBaseline = 'top';
  for (let k = 1; k < 10; k++){
    const gx = W * k / 10, gy = H * k / 10;
    x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, H); x.moveTo(0, gy); x.lineTo(W, gy); x.stroke();
    x.fillText(String(k * 100), gx + 3, 2); x.fillText(String(k * 100), 3, gy + 2);
  }
  return c;
}
$('#hwAI').addEventListener('click', async () => {
  const api = App.sampleApi;
  if (!api){
    if (App.inClaude){ toast('這個畫面不能使用 AI'); return; }
    const r = await App.sheet({ title: '問 Claude', sub: '請 Claude 來判斷哪裡是手寫（黑筆也能處理），只能在 Claude 裡的版本使用，不另外收費，會用到你的 Claude 使用量。<br><br>這裡的「AI 去手寫」「藍／紅筆」「鉛筆」「橡皮擦」都可以直接用。', items: [{ label: '打開 Claude 版', cls: 'primary', value: 'open' }], cancel: '關閉' });
    if (r === 'open') window.open(App.CLAUDE_URL, '_blank');
    return;
  }
  if (!ed.prevBase) return;
  const view = App.finishCanvas(await CV.process(cloneImg(ed.prevBase), { filter: ed.draft.filter, hw: ed.draft.hw }), { ...ed.draft, aiBoxes: [], annots: [], showBoxes: false });
  const k = Math.min(1, 1600 / Math.max(view.width, view.height));
  const small = document.createElement('canvas'); small.width = Math.round(view.width * k); small.height = Math.round(view.height * k);
  small.getContext('2d').drawImage(view, 0, 0, small.width, small.height); freeCanvas(view);
  const annotated = gridOverlay(small); freeCanvas(small);
  const blob = await App.canvasToBlob(annotated, 'image/jpeg', 0.9); freeCanvas(annotated);
  App.aiCtl = new AbortController();
  await busy('AI 正在找手寫…（約 10–60 秒）'); $('#busyCancel').classList.remove('hidden');
  try {
    const res = await api.json(AI_PROMPT, { images: [blob], signal: App.aiCtl.signal, cache: false });
    const arr = Array.isArray(res) ? res : (res && Array.isArray(res.boxes) ? res.boxes : []);
    const boxes = [];
    for (const r of arr){
      let x0 = Number(r.x0), y0 = Number(r.y0), x1 = Number(r.x1), y1 = Number(r.y1);
      if (![x0, y0, x1, y1].every(Number.isFinite)) continue;
      if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
      const pad = 4;
      x0 = Math.max(0, x0 - pad) / 1000; y0 = Math.max(0, y0 - pad) / 1000; x1 = Math.min(1000, x1 + pad) / 1000; y1 = Math.min(1000, y1 + pad) / 1000;
      if ((x1 - x0) * (y1 - y0) > 0.25) continue;
      const a = dispToPre(x0, y0, ed.draft.rot), b = dispToPre(x1, y1, ed.draft.rot);
      boxes.push({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });
    }
    ed.draft.aiBoxes = boxes; done(); paint(); syncAdjUI();
    toast(boxes.length ? `AI 找到 ${boxes.length} 處手寫，橘框會被擦掉；擦錯的點一下就還原` : 'AI 沒有找到手寫', 4000);
  } catch (e){
    done();
    const c = e && e.code;
    if (c === 'cancelled') return;
    if (c === 'not_granted' || c === 'sampling_disabled') toast('沒有允許這個頁面使用 Claude，AI 去手寫無法使用');
    else if (c === 'rate_limited') toast('Claude 使用量暫時到上限，晚點再試');
    else if (c === 'invalid_json') toast('AI 回覆的格式有誤，再按一次試試');
    else if (c === 'images_unavailable') toast('這個畫面不能傳圖片給 AI');
    else toast('AI 暫時無法使用，請稍後再試');
  }
});
$('#aiClear').addEventListener('click', () => { ed.draft.aiBoxes = []; paint(); syncAdjUI(); toast('已全部還原'); });
})();
