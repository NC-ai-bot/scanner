/* 隨手掃描 — 畫面：文件清單、文件內頁、選單、匯出、文字辨識、相機 */
(() => {
'use strict';
const App = window.App, { $, state, toast, busy, done, esc } = App;
let downloadsApi;          // Claude: undefined = unknown, null = unavailable
App.sampleApi = null;      // Claude: AI

/* ---------- bottom sheet (menus, questions, forms) ---------- */
let sheetClose = null;
function closeSheet(v){ $('#sheet').classList.add('hidden'); const f = sheetClose; sheetClose = null; if (f) f(v); }
/** sheet({ title, sub, html, items: [{ label, cls, value }] }) → resolves with the chosen value (undefined when dismissed) */
function sheet(o){
  if (sheetClose) closeSheet();
  const b = $('#sheetBody');
  b.innerHTML = (o.title ? `<div class="sh-title">${esc(o.title)}</div>` : '') + (o.sub ? `<div class="sh-name">${o.sub}</div>` : '') + (o.html || '') +
    (o.items || []).map((it, i) => `<button class="sh-btn ${it.cls || ''}" data-i="${i}">${esc(it.label)}</button>`).join('') +
    `<button class="sh-btn ghost" data-i="-1">${esc(o.cancel || '取消')}</button>`;
  $('#sheet').classList.remove('hidden');
  if (o.setup) o.setup(b);
  return new Promise(res => {
    sheetClose = res;
    b.onclick = e => { const btn = e.target.closest('[data-i]'); if (!btn) return; const i = Number(btn.dataset.i); if (i < 0) return closeSheet(); const it = o.items[i]; let v = it.value !== undefined ? it.value : i; if (o.onPick) v = o.onPick(v, b); closeSheet(v); };
  });
}
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
/** ask for a line of text → string, or null when cancelled */
async function ask(title, value, placeholder, okLabel){
  const r = await sheet({ title, html: `<input class="sh-input" id="askIn" type="text" autocomplete="off" placeholder="${esc(placeholder || '')}" value="${esc(value || '')}">`, items: [{ label: okLabel || '確定', cls: 'primary', value: 'ok' }],
    onPick: (v, b) => 'ok:' + b.querySelector('#askIn').value,
    setup: b => { const i = b.querySelector('#askIn'); setTimeout(() => { i.focus(); i.select(); }, 60); i.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); closeSheet('ok:' + i.value); } }); } });
  return typeof r === 'string' && r.startsWith('ok:') ? r.slice(3).trim() : null;
}
async function confirmSheet(title, sub, label){ return (await sheet({ title, sub: esc(sub || ''), items: [{ label, cls: 'danger', value: true }] })) === true; }
Object.assign(App, { sheet, ask, closeSheet, confirmSheet });

/* ---------- saving files (share sheet on phones, download elsewhere, Claude's download API inside Claude) ---------- */
async function saveFiles(files){ // files: [File]
  if (App.inClaude){
    if (downloadsApi === undefined) await App.sleep(1200);
    if (!downloadsApi){ $('#dlWarn').classList.remove('hidden'); toast('這個畫面不能下載檔案，請在 claude.ai 裡打開'); return false; }
    try { for (const f of files) await downloadsApi.save({ filename: f.name, data: f }); toast('已存檔'); return true; }
    catch (e){
      const code = e && e.code;
      toast(code === 'declined' ? '已取消' : code === 'rate_limited' ? '請稍等一下再試' : code === 'too_large' ? '檔案太大，請改用「標準」畫質或分成兩份' : '無法下載：' + (e && e.message || code || '未知錯誤'));
      return false;
    }
  }
  const size = files.reduce((a, f) => a + f.size, 0), canShare = !!(navigator.canShare && navigator.canShare({ files }));
  const name = files.length === 1 ? files[0].name : `${files[0].name} 等 ${files.length} 個檔案`;
  const r = await sheet({ title: '檔案準備好了', sub: `${esc(name)}（${(size / 1024 / 1024).toFixed(1)} MB）`, cancel: '關閉',
    items: (canShare ? [{ label: '分享／存到「檔案」', cls: 'primary', value: 'share' }] : []).concat([{ label: '下載', cls: canShare ? '' : 'primary', value: 'down' }]) });
  if (r === 'share'){
    try { await navigator.share({ files, title: files[0].name }); } catch (e){ if (e && e.name !== 'AbortError') toast('無法分享，請改按「下載」'); }
  } else if (r === 'down'){
    for (const f of files){
      const url = URL.createObjectURL(f), a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000); if (files.length > 1) await App.sleep(350);
    }
    toast('已下載');
  }
  return true;
}
App.saveFiles = saveFiles;

/* ---------- home: the list of documents ---------- */
const thumbUrls = new Map();
function folders(){ return Array.from(new Set(state.docs.map(d => d.folder).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-Hant')); }
function snippet(text, q){ const i = text.toLowerCase().indexOf(q); if (i < 0) return ''; const s = Math.max(0, i - 10); return (s ? '…' : '') + text.slice(s, i + q.length + 24).replace(/\s+/g, ' '); }
function renderHome(){
  const q = state.query.trim().toLowerCase(), fs = folders();
  if (state.folder && !fs.includes(state.folder)) state.folder = null;
  $('#fchips').innerHTML = fs.length ? [`<button class="fchip ${state.folder ? '' : 'on'}" data-f="">全部</button>`].concat(fs.map(f => `<button class="fchip ${state.folder === f ? 'on' : ''}" data-f="${esc(f)}">📁 ${esc(f)}</button>`)).join('') : '';
  $('#fchips').classList.toggle('hidden', !fs.length);
  const list = state.docs.filter(d => (!state.folder || d.folder === state.folder) && (!q || d.name.toLowerCase().includes(q) || (d.text || '').toLowerCase().includes(q)));
  $('#empty').classList.toggle('hidden', state.docs.length > 0);
  $('#count').textContent = state.docs.length ? `${state.docs.length} 份文件` : '';
  document.querySelector('.search').classList.toggle('hidden', !state.docs.length);
  for (const u of thumbUrls.values()) URL.revokeObjectURL(u); thumbUrls.clear();
  const g = $('#dlist'); g.innerHTML = '';
  for (const d of list){
    if (d.thumbBlob) thumbUrls.set(d.id, URL.createObjectURL(d.thumbBlob));
    const hit = q && !d.name.toLowerCase().includes(q) ? snippet(d.text || '', q) : '';
    const row = document.createElement('div'); row.className = 'drow';
    row.innerHTML = `<button class="dthumb" data-act="open">${d.thumbBlob ? `<img alt="" src="${thumbUrls.get(d.id)}">` : ''}</button>
      <button class="dmain" data-act="open"><div class="dname">${esc(d.name)}</div><div class="dmeta">${d.order.length} 頁 · ${App.fmtDate(d.updated)}${d.folder ? ' · 📁 ' + esc(d.folder) : ''}${d.text && d.text.trim() ? ' · 🔤' : ''}</div>${hit ? `<div class="dsnip">${esc(hit)}</div>` : ''}</button>
      <button class="dmore" data-act="menu" aria-label="更多">⋯</button>`;
    row.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; b.dataset.act === 'open' ? showDoc(d) : docMenu(d); });
    g.appendChild(row);
  }
  if (state.docs.length && !list.length) g.innerHTML = '<p class="note" style="text-align:center">找不到符合的文件</p>';
}
$('#q').addEventListener('input', e => { state.query = e.target.value; renderHome(); });
$('#fchips').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; state.folder = b.dataset.f || null; renderHome(); });

async function renameDoc(d){ const v = await ask('重新命名', d.name, '文件名稱'); if (v){ d.name = v; await App.saveDoc(d); render(); } }
async function moveDoc(d){
  const fs = folders();
  const r = await sheet({ title: '移到資料夾', items: fs.map(f => ({ label: '📁 ' + f + (d.folder === f ? '（目前）' : ''), cls: 'left', value: 'f:' + f })).concat([{ label: '＋ 新資料夾…', cls: 'left', value: 'new' }], d.folder ? [{ label: '移出資料夾', cls: 'left', value: 'none' }] : []) });
  if (r === undefined) return;
  if (r === 'new'){ const v = await ask('新資料夾', '', '例如：高二化學段考'); if (!v) return; d.folder = v; }
  else if (r === 'none') d.folder = '';
  else d.folder = r.slice(2);
  await App.saveDoc(d); render(); toast(d.folder ? `已移到「${d.folder}」` : '已移出資料夾');
}
async function mergeDoc(d){ // append another document's pages to this one
  const others = state.docs.filter(x => x !== d && x.order.length);
  if (!others.length){ toast('沒有其他文件可以合併'); return; }
  const r = await sheet({ title: `把哪一份接在「${d.name}」後面？`, items: others.slice(0, 30).map(x => ({ label: `${x.name}（${x.order.length} 頁）`, cls: 'left', value: x.id })) });
  const src = others.find(x => x.id === r); if (!src) return;
  await busy('合併中…');
  const recs = await App.dbPages(src.id), byId = new Map(recs.map(x => [x.id, x]));
  for (const id of src.order){ const p = byId.get(id); if (!p) continue; p.docId = d.id; await App.dbPut('pages', p); d.order.push(id); }
  d.text = [d.text, src.text].filter(Boolean).join('\n'); if (!d.thumbBlob) d.thumbBlob = src.thumbBlob;
  src.order = []; await App.deleteDoc(src);
  if (state.doc === d) await App.openDoc(d);
  await App.touchDoc(d); done(); render(); toast('已合併');
}
async function removeDoc(d){
  if (!(await confirmSheet('刪除這份文件？', `「${d.name}」的 ${d.order.length} 頁會從這台裝置刪掉，無法復原。`, '刪除'))) return;
  const wasOpen = state.doc === d; await App.deleteDoc(d); if (wasOpen) showHome(); else render(); toast('已刪除');
}
async function docMenu(d){
  const r = await sheet({ title: d.name, items: [
    { label: '✏️ 重新命名', cls: 'left', value: 'rename' }, { label: '📁 移到資料夾', cls: 'left', value: 'move' }, { label: '➕ 合併其他文件', cls: 'left', value: 'merge' },
    { label: '💧 浮水印' + (d.wm ? `：${d.wm}` : ''), cls: 'left', value: 'wm' }].concat(state.doc === d ? [{ label: '🎨 全部頁面套用同一種效果', cls: 'left', value: 'redo' }] : [], [{ label: '🗑 刪除文件', cls: 'left danger', value: 'del' }]) });
  if (r === 'rename') renameDoc(d);
  else if (r === 'move') moveDoc(d);
  else if (r === 'merge') mergeDoc(d);
  else if (r === 'del') removeDoc(d);
  else if (r === 'wm'){ const v = await ask('匯出時加上浮水印', d.wm || '', '例如：奇點化學 內部講義（留空白就是不加）', '儲存'); if (v !== null){ d.wm = v; await App.saveDoc(d); toast(v ? '匯出的 PDF 和圖片會加上浮水印' : '已取消浮水印'); } }
  else if (r === 'redo') redoAll();
}
async function redoAll(){ // the same look for every page of the open document
  if (!state.pages.length){ toast('還沒有頁面'); return; }
  const first = state.pages[0], hw0 = first.hw || {};
  const r = await sheet({ title: '全部頁面套用同一種效果', sub: '邊框、旋轉、橡皮擦和標註不會動。',
    html: `<label class="sh-row"><span>🤖 AI 去手寫（黑筆、鉛筆也去）</span><input type="checkbox" id="raModel" ${hw0.model ? 'checked' : ''}></label><label class="sh-row"><span>去掉藍／紅筆</span><input type="checkbox" id="raColor" ${hw0.color ? 'checked' : ''}></label>`,
    items: [{ label: '增強（推薦）', cls: 'primary', value: 'enhance' }, { label: '黑白（考卷、講義）', value: 'bw' }, { label: '灰階', value: 'gray' }, { label: '原圖', value: 'original' }],
    onPick: (v, b) => ({ filter: v, model: b.querySelector('#raModel').checked, color: b.querySelector('#raColor').checked }) });
  if (!r || !r.filter) return;
  for (let i = 0; i < state.pages.length; i++){
    await busy(`套用中… ${i+1} / ${state.pages.length}`);
    const p = state.pages[i]; if (p.fixed) continue;
    p.filter = r.filter; p.hw = { ...p.hw, model: r.model, color: r.color };
    try { await App.reprocess(p); } catch (e){ console.error(e); }
  }
  await App.touchDoc(); done(); render(); toast('全部頁面都套用了');
}

/* ---------- one document: its pages ---------- */
function renderDoc(){
  const d = state.doc, n = state.pages.length, g = $('#grid');
  $('#docName').textContent = d.name; $('#docCount').textContent = n ? `${n} 頁` : '';
  $('#exportBtn').disabled = !n; $('#ocrBtn').disabled = !n;
  g.innerHTML = '';
  state.pages.forEach((p, i) => {
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = `<button class="thumb" data-act="edit"><img alt="第 ${i+1} 頁" src="${p.thumbUrl}">${p.uncertain ? '<span class="badge">⚠ 確認邊框</span>' : ''}${p.ocr ? '<span class="tbadge">🔤</span>' : ''}</button>
      <div class="cbar"><button data-act="left" ${i === 0 ? 'disabled' : ''} aria-label="往前">‹</button><span>第 ${i+1} 頁</span><button data-act="right" ${i === n-1 ? 'disabled' : ''} aria-label="往後">›</button></div>`;
    card.addEventListener('click', async e => {
      const btn = e.target.closest('[data-act]'); if (!btn || btn.disabled) return;
      const act = btn.dataset.act, idx = state.pages.indexOf(p);
      if (act === 'edit') return App.openEditor(p);
      const j = act === 'left' ? idx - 1 : idx + 1; if (j < 0 || j >= state.pages.length) return;
      [state.pages[j], state.pages[idx]] = [state.pages[idx], state.pages[j]]; renderDoc(); await App.touchDoc();
    });
    g.appendChild(card);
  });
  $('#docNote').classList.toggle('hidden', !n);
}
function setView(doc){
  for (const [id, on] of [['homeHead', !doc], ['home', !doc], ['homeDock', !doc], ['docHead', doc], ['docView', doc], ['docDock', doc]]) $('#' + id).classList.toggle('hidden', !on);
}
function render(){ if (state.doc){ setView(true); renderDoc(); } else { setView(false); renderHome(); } }
async function showDoc(d){ await busy('開啟中…'); await App.openDoc(d); done(); window.scrollTo(0, 0); render(); }
async function showHome(){
  const d = state.doc;
  if (d && !state.pages.length && !d.order.length){ await App.deleteDoc(d); }  // an empty document is not worth keeping
  App.closeDocPages(); window.scrollTo(0, 0); render();
}
App.render = render; App.showHome = showHome; App.showDoc = showDoc;
$('#docBack').addEventListener('click', showHome);
$('#docName').addEventListener('click', () => state.doc && renameDoc(state.doc));
$('#docMore').addEventListener('click', () => state.doc && docMenu(state.doc));

/* ---------- export ---------- */
function exportOpts(){ return { size: $('#pageSize').value, quality: $('#quality').value, wm: state.doc && state.doc.wm || '' }; }
$('#exportBtn').addEventListener('click', async () => {
  const d = state.doc, pages = state.pages; if (!d || !pages.length) return;
  const hasText = pages.some(p => p.ocr), name = App.safeFile(d.name);
  const r = await sheet({ title: '匯出／分享', sub: `${pages.length} 頁${d.wm ? ' · 浮水印「' + esc(d.wm) + '」' : ''}${hasText ? ' · PDF 會帶文字層，可以搜尋和複製' : ''}`, items: [
    { label: '📄 PDF', cls: 'primary', value: 'pdf' }, { label: '🖼 圖片（每頁一張 JPG）', value: 'jpg' }, { label: '📜 長圖（全部接成一張）', value: 'long' },
    { label: hasText ? '🔤 文字檔（.txt）' : '🔤 文字檔（要先做文字辨識）', value: 'txt' }] });
  if (!r) return;
  const o = exportOpts();
  try {
    if (r === 'pdf'){
      await busy('製作 PDF…'); const blob = await App.buildPdf(d, pages, o, i => App.busyText(`製作 PDF… ${i+1} / ${pages.length}`)); done();
      await saveFiles([new File([blob], name + '.pdf', { type: 'application/pdf' })]);
    } else if (r === 'jpg'){
      const files = [];
      for (let i = 0; i < pages.length; i++){ await busy(`準備圖片… ${i+1} / ${pages.length}`); const j = await App.pageJpeg(pages[i], 'high', o.wm); files.push(new File([j.blob || pages[i].outBlob], pages.length > 1 ? `${name}_第${i+1}頁.jpg` : name + '.jpg', { type: 'image/jpeg' })); }
      done(); await saveFiles(files);
    } else if (r === 'long'){
      await busy('製作長圖…'); const b = await App.buildLongImage(pages, o.wm); done(); await saveFiles([new File([b], name + '_長圖.jpg', { type: 'image/jpeg' })]);
    } else if (r === 'txt'){
      if (!hasText){ toast('先按「文字辨識」，辨識完就能存成文字檔'); return; }
      await saveFiles([new File([App.docText(pages)], name + '.txt', { type: 'text/plain' })]);
    }
  } catch (e){ done(); console.error(e); toast('匯出失敗：' + (e && e.message || e)); }
});

/* ---------- text recognition ---------- */
let ocrStop = false;
async function ocrPages(pages){
  ocrStop = false; $('#busyCancel').classList.remove('hidden');
  let n = 0;
  try {
    for (let i = 0; i < pages.length && !ocrStop; i++){
      const p = pages[i], label = `辨識文字… 第 ${i+1} / ${pages.length} 頁`;
      await busy(label); $('#busyCancel').classList.remove('hidden');
      const c = await App.blobToCanvas(p.outBlob);
      try { const r = await OCR.recognize(c, t => App.busyText(t), f => App.busyText(`${label}（${Math.round(f * 100)}%）`)); if (!ocrStop){ p.ocr = { text: r.text, words: r.words, geo: JSON.stringify([p.quad, p.rot]) }; await App.savePage(p); n++; } }
      finally { App.freeCanvas(c); }
    }
  } catch (e){ console.error(e); done(); toast('文字辨識無法使用：' + (e && e.message || e), 4000); return -1; }
  done(); await App.touchDoc(); return n;
}
function showText(){
  const body = $('#tvBody'); body.innerHTML = '';
  state.pages.forEach((p, i) => {
    const d = document.createElement('div'); d.className = 'pg';
    d.innerHTML = `<h3>第 ${i+1} 頁${p.ocr ? '' : '（還沒辨識）'}</h3><textarea rows="1" spellcheck="false"></textarea>`;
    const ta = d.querySelector('textarea'); ta.value = p.ocr ? p.ocr.text : '';
    const fit = () => { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 4) + 'px'; };
    ta.addEventListener('input', () => { fit(); if (p.ocr){ p.ocr.text = ta.value; clearTimeout(ta._t); ta._t = setTimeout(async () => { await App.savePage(p); await App.touchDoc(); }, 600); } });
    body.appendChild(d); requestAnimationFrame(fit);
  });
  $('#textView').classList.remove('hidden');
}
$('#ocrBtn').addEventListener('click', async () => {
  if (!state.pages.length) return;
  const todo = state.pages.filter(p => !p.ocr);
  if (todo.length){ const n = await ocrPages(todo); if (n < 0) return; renderDoc(); }
  showText();
});
$('#busyCancel').addEventListener('click', () => { ocrStop = true; if (App.aiCtl) App.aiCtl.abort(); done(); });
$('#tvClose').addEventListener('click', () => { $('#textView').classList.add('hidden'); renderDoc(); });
$('#tvRedo').addEventListener('click', async () => { const n = await ocrPages(state.pages.slice()); if (n >= 0){ showText(); toast('已重新辨識'); } });
$('#tvCopy').addEventListener('click', async () => {
  const t = App.docText(state.pages);
  try { await navigator.clipboard.writeText(t); toast('已複製全部文字'); }
  catch (e){ const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) {} ta.remove(); toast(ok ? '已複製全部文字' : '無法複製，請長按文字手動複製'); }
});
$('#tvTxt').addEventListener('click', () => saveFiles([new File([App.docText(state.pages)], App.safeFile(state.doc.name) + '.txt', { type: 'text/plain' })]));
$('#tvDoc').addEventListener('click', () => saveFiles([new File([App.wordDoc(state.doc.name, state.pages)], App.safeFile(state.doc.name) + '.doc', { type: 'application/msword' })]));

/* ---------- live camera ---------- */
const cam = App.cam = { stream: null, track: null, loop: null, busy: false, last: null, stable: 0, shots: 0, auto: true, cooldown: 0, armed: true, shotQuad: null, mode: 'doc', idShots: [] };
const camOpen = App.camOpen = () => !!cam.stream;
const hasCamera = !App.inClaude && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const MODE_HINT = { doc: '尋找紙張中…', book: '把攤開的兩頁都拍進來', id: '先拍證件正面' };
function setCamMode(m){ cam.mode = m; cam.idShots = []; document.querySelectorAll('.cammode').forEach(b => b.classList.toggle('on', b.dataset.m === m)); $('#camStatus').textContent = MODE_HINT[m]; }
async function openCamera(mode){
  if (!hasCamera){ pendingMode = mode || 'doc'; $(pendingMode === 'doc' ? '#camInput' : '#modeInput').click(); return; }
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } } });
  } catch (e){
    console.warn(e); toast('無法開啟相機，改用系統相機'); pendingMode = mode || 'doc'; $('#camInput').click(); return;
  }
  cam.track = cam.stream.getVideoTracks()[0]; cam.torch = false;
  let canTorch = false; try { const caps = cam.track.getCapabilities ? cam.track.getCapabilities() : {}; canTorch = !!caps.torch; } catch (e) {}
  $('#camTorch').classList.toggle('hidden', !canTorch); $('#camTorch').style.opacity = 0.6;
  const v = $('#video'); v.srcObject = cam.stream; try { await v.play(); } catch (e) {}
  cam.auto = $('#autoShot').value === 'on'; $('#camAuto').classList.toggle('on', cam.auto);
  cam.shots = 0; cam.last = null; cam.stable = 0; cam.armed = true; cam.shotQuad = null; $('#lastshot').innerHTML = '<span class="n hidden" id="shotN">0</span>';
  $('#cam').classList.remove('hidden'); setCamMode(mode || 'doc');
  App.CV.init().catch(() => {});
  cam.loop = setInterval(camTick, 220);
}
function closeCamera(){
  clearInterval(cam.loop); cam.loop = null;
  if (cam.stream){ cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; cam.track = null; }
  $('#video').srcObject = null; $('#cam').classList.add('hidden');
  const ov = $('#camOverlay'); ov.getContext('2d').clearRect(0, 0, ov.width, ov.height);
  if (cam.mode === 'id' && cam.idShots.length === 1){ const one = cam.idShots; cam.idShots = []; App.addFiles(one, 'id'); }   // only one side was taken
  render();
}
const camWork = document.createElement('canvas');
async function camTick(){
  if (cam.busy || !cam.stream) return;
  const v = $('#video'); if (!v.videoWidth) return;
  cam.busy = true;
  try {
    const k = 360 / Math.max(v.videoWidth, v.videoHeight), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
    camWork.width = w; camWork.height = h;
    const cx = camWork.getContext('2d', { willReadFrequently: true }); cx.drawImage(v, 0, 0, w, h);
    const det = await App.CV.detect(cx.getImageData(0, 0, w, h));
    if (!cam.stream) return;
    const q = det && det.score > 0.08 ? det.quad.map(p => ({ x: p.x / k, y: p.y / k })) : null;
    drawCamQuad(q);
    if (q && cam.last){
      const move = Math.max(...q.map((p, i) => App.dist(p, cam.last[i]))) / Math.max(v.videoWidth, v.videoHeight);
      cam.stable = move < 0.012 ? cam.stable + 1 : 0;
    } else cam.stable = 0;
    cam.last = q;
    const now = Date.now();
    // after an automatic shot, wait until the paper leaves or clearly moves before arming again (no duplicate shots of one page)
    if (!cam.armed){
      const moved = !q || !cam.shotQuad || Math.max(...q.map((p, i) => App.dist(p, cam.shotQuad[i]))) / Math.max(v.videoWidth, v.videoHeight) > 0.08;
      if (moved && now >= cam.cooldown) cam.armed = true;
    }
    const idle = cam.mode === 'id' ? (cam.idShots.length ? '翻面，拍反面' : '先拍證件正面') : MODE_HINT[cam.mode];
    if (!q) $('#camStatus').textContent = idle;
    else if (cam.auto){
      if (!cam.armed) $('#camStatus').textContent = cam.mode === 'id' ? idle : '已拍，換下一張';
      else if (cam.stable >= 4){ $('#camStatus').textContent = '拍攝！'; cam.shotQuad = q; cam.armed = false; cam.cooldown = now + 1200; await captureFrame(); cam.stable = 0; }
      else $('#camStatus').textContent = '請拿穩…';
    } else $('#camStatus').textContent = cam.mode === 'id' ? idle + '，按快門' : '已對準，按快門';
  } catch (e){ console.error(e); }
  finally { cam.busy = false; }
}
function drawCamQuad(q){
  const v = $('#video'), ov = $('#camOverlay'), r = ov.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (ov.width !== Math.round(r.width * dpr) || ov.height !== Math.round(r.height * dpr)){ ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr); }
  const ctx = ov.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
  if (!q) return;
  // video is object-fit: contain → compute displayed rect
  const s = Math.min(r.width / v.videoWidth, r.height / v.videoHeight), dw = v.videoWidth * s, dh = v.videoHeight * s, ox = (r.width - dw) / 2, oy = (r.height - dh) / 2;
  ctx.beginPath(); q.forEach((p, i) => i ? ctx.lineTo(ox + p.x * s, oy + p.y * s) : ctx.moveTo(ox + p.x * s, oy + p.y * s)); ctx.closePath();
  ctx.fillStyle = cam.stable >= 4 ? 'rgba(45,212,191,.28)' : 'rgba(45,212,191,.14)'; ctx.fill();
  ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 3; ctx.stroke();
  for (const p of q){ ctx.beginPath(); ctx.arc(ox + p.x * s, oy + p.y * s, 7, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); }
  if (cam.mode === 'book'){ const a = { x: (q[0].x + q[1].x) / 2, y: (q[0].y + q[1].y) / 2 }, b = { x: (q[3].x + q[2].x) / 2, y: (q[3].y + q[2].y) / 2 }; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(ox + a.x * s, oy + a.y * s); ctx.lineTo(ox + b.x * s, oy + b.y * s); ctx.stroke(); ctx.setLineDash([]); }
}
async function captureFrame(){
  const v = $('#video'); if (!v.videoWidth) return;
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  const fl = $('#flash'); fl.style.opacity = .85; setTimeout(() => fl.style.opacity = 0, 120);
  if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) {}
  const blob = await App.canvasToBlob(c, 'image/jpeg', 0.93); App.freeCanvas(c);
  cam.shots++;
  const ls = $('#lastshot'); const url = URL.createObjectURL(blob);
  ls.innerHTML = `<img src="${url}" alt=""><span class="n" id="shotN">${cam.shots}</span>`;
  const file = new File([blob], `cam_${Date.now()}.jpg`, { type: 'image/jpeg' });
  if (cam.mode === 'id'){
    cam.idShots.push(file);
    if (cam.idShots.length < 2){ $('#camStatus').textContent = '翻面，拍反面'; return; }
    const pair = cam.idShots; cam.idShots = [];
    App.addFiles(pair, 'id').then(() => { if (cam.stream) $('#camStatus').textContent = '證件已排好，可以再拍下一張'; });
    return;
  }
  App.addFiles([file], cam.mode).then(() => { if (cam.stream) $('#camStatus').textContent = `已存第 ${state.pages.length} 頁，繼續拍下一張`; });
}
$('#camBtn').addEventListener('click', () => openCamera('doc'));
$('#camBtn2').addEventListener('click', () => openCamera('doc'));
$('#camModes').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setCamMode(b.dataset.m); });
$('#shutter').addEventListener('click', () => { captureFrame(); cam.shotQuad = cam.last; cam.armed = false; cam.cooldown = Date.now() + 1200; });
$('#camAuto').addEventListener('click', () => { cam.auto = !cam.auto; $('#camAuto').classList.toggle('on', cam.auto); $('#autoShot').value = cam.auto ? 'on' : 'off'; saveSettings(); toast(cam.auto ? '對準紙張、拿穩就會自動拍' : '改為手動按快門'); });
$('#camTorch').addEventListener('click', async () => {
  if (!cam.track) return;
  try { cam.torch = !cam.torch; await cam.track.applyConstraints({ advanced: [{ torch: cam.torch }] }); $('#camTorch').style.opacity = cam.torch ? 1 : 0.6; }
  catch (e){ cam.torch = false; toast('這台裝置不能從網頁開補光燈'); }
});
$('#camClose').addEventListener('click', closeCamera);
$('#camDone').addEventListener('click', closeCamera);
if (!hasCamera){ $('#camBtn').classList.add('hidden'); $('#camLabel').classList.remove('hidden'); }

/* ---------- inputs ---------- */
let pendingMode = 'doc';
const take = (e, mode) => { const f = e.target.files; App.addFiles(f, mode).finally(() => { e.target.value = ''; }); };
$('#camInput').addEventListener('change', e => take(e, 'doc'));
$('#libInput').addEventListener('change', e => take(e, 'doc'));
$('#libInput2').addEventListener('change', e => take(e, 'doc'));
$('#modeInput').addEventListener('change', e => take(e, pendingMode));
$('#moreBtn').addEventListener('click', async () => {
  const items = [{ label: '📖 書本：一張照片切成左右兩頁', cls: 'left', value: 'book' }, { label: '🪪 證件：正反面排在一張 A4', cls: 'left', value: 'id' }];
  const r = await sheet({ title: '其他掃描方式', sub: hasCamera ? '選好之後，可以用相機拍，也可以從相簿選照片。' : '選好之後，從相簿選照片（證件請選正面、反面兩張）。', items });
  if (!r) return;
  if (!hasCamera){ pendingMode = r; $('#modeInput').click(); return; }
  const how = await sheet({ title: r === 'book' ? '書本模式' : '證件模式', items: [{ label: '📷 用相機拍', cls: 'primary', value: 'cam' }, { label: '🖼️ 從相簿選' + (r === 'id' ? '（正面、反面兩張）' : ''), value: 'lib' }] });
  if (how === 'cam') openCamera(r); else if (how === 'lib'){ pendingMode = r; $('#modeInput').click(); }
});
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) App.addFiles(e.dataTransfer.files); });

/* ---------- settings (remembered on this device) ---------- */
const SET_IDS = ['defFilter', 'defHw', 'autoShot', 'pageSize', 'quality'];
function saveSettings(){ try { const o = {}; for (const k of SET_IDS) o[k] = $('#' + k).value; localStorage.setItem('scan-settings', JSON.stringify(o)); } catch (e) {} }
try {
  const saved = JSON.parse(localStorage.getItem('scan-settings') || '{}');
  for (const id of SET_IDS) if (saved[id] != null && $('#' + id).querySelector(`option[value="${saved[id]}"]`)) $('#' + id).value = saved[id];
} catch (e) {}
for (const id of SET_IDS) $('#' + id).addEventListener('change', saveSettings);

/* ---------- start-up ---------- */
(async () => {
  await App.loadAll(); render();
  if (!App.db.ok) $('#note').textContent = '這個瀏覽器不能保存文件，重新整理或關閉就會清空，記得先匯出。照片只在你的裝置上處理，不會上傳。';
  if (!App.inClaude && 'serviceWorker' in navigator && location.protocol === 'https:'){
    const hadController = !!navigator.serviceWorker.controller; let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading){ reloading = true; toast('已更新到新版，重新載入…'); setTimeout(() => location.reload(), 600); } });
    navigator.serviceWorker.register('sw.js').then(reg => { reg.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); }); }).catch(() => {});
  }
  App.CV.init().catch(e => console.error(e));
})();
(async () => {
  if (!App.inClaude) return;
  try { downloadsApi = await window.claude.use('downloads'); } catch (e){ downloadsApi = null; }
  if (!downloadsApi) $('#dlWarn').classList.remove('hidden');
  try {
    const s = await window.claude.use('sample');
    const lim = s ? await s.limits().catch(() => null) : null;
    App.sampleApi = (s && lim && lim.images) ? s : null;
  } catch (e){ App.sampleApi = null; }
  if (App.syncAdjUI) App.syncAdjUI();
})();
window.__scanner = { state, App, cam };
})();
