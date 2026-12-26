/* 共用：小工具、圖示、資料庫、影像引擎、畫面堆疊、底部選單 */
export const VER = '2.2';
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = ms => new Promise(r => setTimeout(r, ms)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = () => { const a = crypto.getRandomValues(new Uint8Array(9)); return btoa(String.fromCharCode(...a)).replace(/[+/]/g, c => c === '+' ? 'x' : 'y'); };
const p2 = n => String(n).padStart(2, '0');
export const day = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const when = t => { const d = new Date(t), n = new Date(); return (day(t) === day(n) ? '今天' : d.getFullYear() === n.getFullYear() ? `${d.getMonth() + 1}月${d.getDate()}日` : day(t)) + ` ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const autoName = (k = '掃描') => { const d = new Date(); return `${k} ${day(d)} ${p2(d.getHours())}.${p2(d.getMinutes())}`; };
export const fileSafe = s => String(s || '').trim().replace(/[\\/:*?"<>|]+/g, '_') || autoName();
export const size = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

const I = { home: 'M4 11 12 4l8 7M6 9.5V20h12V9.5', files: 'M3.5 6.5h6l2 2.5h9V19h-17z', cam: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 17a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4z', tools: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM16.75 13.5v6.5M13.5 16.75H20', me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.6-4 3.5-6 7.5-6s6.9 2 7.5 6',
  hand: 'M6 4l13 7.2-5.6 1.6L10.8 18.5z', search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20.5 20.5', back: 'M14.5 5 7.5 12l7 7', more: 'M5.5 12h.01M12 12h.01M18.5 12h.01', close: 'M6 6l12 12M18 6 6 18', check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', share: 'M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8', trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 13h8.4L17 7', edit: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5zM14 7l3 3', folder: 'M3.5 6.5h6l2 2.5h9V19h-17z', move: 'M3.5 6.5h6l2 2.5h9V19h-17zM9 14h6M12.5 11.5 15 14l-2.5 2.5', image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 3-3L20 17M15 9.5h.01', crop: 'M7 3v14h14M3 7h14v14', filter: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16M15 8h3M15 12h5M15 16h3', erase: 'M9 19.5 3.5 14 13.5 4 20 10.5 11 19.5zM8 9.5l6.5 6.5M9 19.5h11', text: 'M5 7V4.5h14V7M12 4.5V19.5M9 19.5h6', pen: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5z', sign: 'M3 17c3-1 4-11 6.5-11S9 16 11 16s2-5 4-5 .5 5 2.5 5c1.5 0 2.5-1 3.5-2M4 20.5h16', rotate: 'M19 12a7 7 0 1 1-2.2-5.1M17 3v4h-4', retake: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM9 14.5a3 3 0 1 0 1-2.8M9.5 10v2h2', word: 'M6 3.5h8l4 4V20.5H6zM8.5 12l1.3 5 2.2-4.5 2.2 4.5 1.3-5', excel: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14', ppt: 'M4 5h16v11H4zM12 16v4M8.5 20h7M9 12.5V8.5h3a1.7 1.7 0 0 1 0 3.3H9', pdf: 'M6 3.5h8l4 4V20.5H6zM14 3.5v4h4M9 12h6M9 15.5h6', id: 'M3.5 6h17v12h-17zM8.5 12.5a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM5.8 15.5c.4-1.5 1.5-2 2.7-2s2.3.5 2.7 2M14 10h4M14 13.5h4', book: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13', portrait: 'M5 3.5h14v17H5zM12 12a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4zM7.5 18c.4-2.7 2.2-4 4.5-4s4.1 1.3 4.5 4', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM20 14h-.5M14 20h.5', translate: 'M3.5 6h9M8 4v2M11 6c-.5 4-3.5 7-7 8M5.5 9c1 2.5 3.5 4.5 6 5.5M12.5 20 16.5 10.5 20.5 20M14 17h5', lock: 'M5.5 10.5h13V20h-13zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5', unlock: 'M5.5 10.5h13V20h-13zM8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2', merge: 'M6 4v5c0 4 6 4 6 8v3M18 4v5c0 4-6 4-6 8M9 17.5l3 3 3-3', split: 'M12 4v5c0 4-6 4-6 8v3M12 9c0 4 6 4 6 8v3M3.5 17.5l2.5 3 2.5-3M15.5 17.5l2.5 3 2.5-3', compress: 'M4 4l6 6M10 5.5V10H5.5M20 20l-6-6M14 18.5V14h4.5M20 4l-6 6M14 5.5V10h4.5M4 20l6-6M10 18.5V14H5.5', mark: 'M12 3.5s6 6.5 6 10.5a6 6 0 0 1-12 0c0-4 6-10.5 6-10.5z', long: 'M7 3.5h10v17H7zM10 7.5h4M10 11h4M10 14.5h4', cloud: 'M7 18.5a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 9.5a4.5 4.5 0 0 1 .5 9z', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17', print: 'M7 8.5V4h10v4.5M7 17H4V8.5h16V17h-3M7 14h10v6.5H7z', copy: 'M8.5 8.5H20V20H8.5zM15.5 8.5V4H4v11.5h4.5', flash: 'M13 3 5.5 13.5H11L10 21l8-11h-5.5z', auto: 'M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4M12 9v6M9 12h6', star: 'M12 4l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L12 16.3 7 19.2l1.2-5.6L4 9.8l5.6-.6z', tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01', undo: 'M8.5 6 4.5 10l4 4M4.5 10H14a5 5 0 0 1 0 10h-3', grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z', list: 'M4 6h16M4 12h16M4 18h16', sort: 'M7 5v14M4 16l3 3 3-3M14 6h6M14 12h4.5M14 18h3', flat: 'M4 17c3-3 5-3 8 0s5 3 8 0M4 11c3-3 5-3 8 0s5 3 8 0M4 5h16', shield: 'M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2.2 2.2L15.5 10', arrow: 'M5 19 19 5M10 5h9v9', rect: 'M4.5 6.5h15v11h-15z', mosaic: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16', gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1', count: 'M5 7h.01M12 7h.01M19 7h.01M5 14h.01M12 14h.01M19 14h.01', users: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 19.5c.5-3.5 3-5.2 6.5-5.2s6 1.7 6.5 5.2M16 5a3.3 3.3 0 0 1 0 6.3M18 14.7c2 .7 3.2 2.3 3.5 4.8' };
export const ic = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n] || I.more}"/></svg>`;

/* ---- database on this device ---- */
let dbp; const STORES = ['docs', 'pages', 'folders', 'sigs', 'blobs', 'kv'];
const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('scan2', 1); r.onupgradeneeded = () => { for (const s of STORES) r.result.createObjectStore(s); r.transaction.objectStore('pages').createIndex('doc', 'doc'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const rq = r => new Promise((a, b) => { r.onsuccess = () => a(r.result); r.onerror = () => b(r.error); });
// pictures are kept as plain bytes: Safari can lose track of Blobs stored in its database, and refuses them in private tabs
const pack = async v => v instanceof Blob ? { t: v.type, b: await v.arrayBuffer() } : v, unpack = v => v && v.b instanceof ArrayBuffer ? new Blob([v.b], { type: v.t }) : v;
export const DB = {
  get: async (s, k) => { const v = await rq((await db()).transaction(s).objectStore(s).get(k)); return s === 'blobs' ? unpack(v) : v; }, all: async s => rq((await db()).transaction(s).objectStore(s).getAll()), keys: async s => rq((await db()).transaction(s).objectStore(s).getAllKeys()),
  put: async (s, k, v) => { v = await pack(v); const t = (await db()).transaction(s, 'readwrite'); t.objectStore(s).put(v, k); return new Promise((a, b) => { t.oncomplete = a; t.onerror = t.onabort = () => { const f = t.error && t.error.name === 'QuotaExceededError'; toast(f ? '手機空間不足，沒有存起來' : '儲存失敗'); b(t.error || new Error('儲存失敗，請確認手機還有空間')); }; }); },
  del: async (s, k) => { const t = (await db()).transaction(s, 'readwrite'); t.objectStore(s).delete(k); return new Promise(a => { t.oncomplete = a; }); },
};
export const S = { docs: new Map(), pages: new Map(), folders: new Map(), sigs: new Map(), set: {} };
const hooks = new Set(); export const onChange = f => hooks.add(f); let ct; const changed = () => { clearTimeout(ct); ct = setTimeout(() => hooks.forEach(f => f()), 60); };
export async function boot(){
  for (const k of ['docs', 'pages', 'folders', 'sigs']) for (const r of await DB.all(k)) S[k].set(r.id, r);
  S.set = { filter: 'enhance', erase: false, auto: true, size: 'a4', orient: 'auto', margin: 0, quality: 'high', multi: false, sort: 'u', view: 'list', pdfCloud: false, wifi: false, ...(await DB.get('kv', 'set') || {}) };
  // pages finished just before the app was closed are put back into their document; leftovers go
  for (const p of S.pages.values()) if (p.dirty && !p.seq){ const d = S.docs.get(p.doc); if (d && d.order.includes(p.id)) continue; if (d && p.w){ d.order.push(p.id); await save('docs', d); } else await drop('pages', p.id); }
  for (const d of S.docs.values()) if (d.dirty && !d.seq && !d.order.length) await drop('docs', d.id);
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
}
export const saveSet = o => { Object.assign(S.set, o); return DB.put('kv', 'set', S.set); };
/** store a record; it becomes newer than every copy elsewhere and waits for the next sync */
export async function save(kind, r, quiet){ if (!quiet){ r.u = Date.now(); r.dirty = 1; } S[kind].set(r.id, r); await DB.put(kind, r.id, r); changed(); return r; }
export async function drop(kind, id, local){ const r = S[kind].get(id); S[kind].delete(id); await DB.del(kind, id); if (!local){ const g = await DB.get('kv', 'gone') || []; g.push({ id, k: kind, u: Date.now(), del: 1 }); await DB.put('kv', 'gone', g); } if (kind === 'pages') for (const b of ['src', 'base', 'out', 'th', 'ocr', 'ink']) await DB.del('blobs', id + ':' + b); changed(); return r; }
export const live = () => [...S.docs.values()].filter(d => !d.trash), pagesOf = d => d.order.map(i => S.pages.get(i)).filter(Boolean);
export async function newDoc(o = {}){ const d = { id: uid(), name: autoName(), folder: '', tags: [], created: Date.now(), order: [], text: '', ...o }; await save('docs', d); return d; }
export async function setBlob(p, k, b){ if (b) await DB.put('blobs', p.id + ':' + k, b); else await DB.del('blobs', p.id + ':' + k); p.bd = [...new Set([...(p.bd || []), k])]; if (!b && p.f) delete p.f[k]; urls.forEach((u, key) => { if (key.startsWith(p.id + ':' + k)){ URL.revokeObjectURL(u); urls.delete(key); } }); }
let fetcher = null; export const setFetcher = f => { fetcher = f; };
export async function getBlob(p, k){ let b = await DB.get('blobs', p.id + ':' + k); if (!b && p.f && p.f[k] && fetcher){ b = await fetcher(p.f[k]); await DB.put('blobs', p.id + ':' + k, b); } return b; }
const urls = new Map(); export async function url(p, k){ const key = p.id + ':' + k; if (urls.has(key)) return urls.get(key); const b = await getBlob(p, k); if (!b) return ''; const u = URL.createObjectURL(b); urls.set(key, u); return u; }
/** fill <img data-th="pageId"> as they appear */
const io = new IntersectionObserver(es => es.forEach(async e => { if (!e.isIntersecting) return; io.unobserve(e.target); const p = S.pages.get(e.target.dataset.th); if (p) try { e.target.src = await url(p, 'th'); } catch (x) {} }), { rootMargin: '300px' });
export const thumbs = r => $$('img[data-th]', r).forEach(i => io.observe(i));
export async function trashDoc(d, on = true){ d.trash = on ? Date.now() : 0; await save('docs', d); }
export async function killDoc(d){ for (const i of d.order) await drop('pages', i); await drop('docs', d.id); }

/* ---- engine ---- */
const BROKEN = /abort|memory|unreachable|out of bounds|RuntimeError|引擎中斷/i;
export function makeEngine(){ let w, n = 0; const wp = new Map();
  const end = m => { if (w) w.terminate(); w = null; const l = [...wp.values()]; wp.clear(); if (m) l.forEach(p => p[1](m)); };
  const post = (op, args) => { if (!w){ const me = w = new Worker('engine.js'); w.onmessage = e => { const p = wp.get(e.data.id); wp.delete(e.data.id); if (p) e.data.ok ? p[0](e.data.res) : p[1](new Error(e.data.err)); }; w.onerror = e => { if (w !== me) return; console.error('engine', e.message); end(new Error('引擎中斷')); }; } return new Promise((a, b) => { wp.set(++n, [a, b]); w.postMessage({ id: n, op, args }); }); };
  const f = async (op, args) => { try { return await post(op, args); } catch (e){ if (!BROKEN.test(e.message)) throw e; end(new Error('引擎中斷')); try { return await post(op, args); } catch (x){ if (BROKEN.test(x.message)){ end(new Error('引擎中斷')); throw new Error('影像處理沒有成功，請關掉其他分頁再試一次'); } throw x; } } }; // a crashed engine is started afresh, once
  f.end = () => end(); return f; }
export const engine = makeEngine();

/* ---- pictures on the main thread ---- */
export const mk = (W, H) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(H)); return c; };
export const toBlob = (c, q = 0.9, t = 'image/jpeg') => new Promise((a, b) => c.toBlob(x => x ? a(x) : b(new Error('圖片編碼失敗')), t, q));
export async function img(b){ const i = new Image(), u = typeof b === 'string' ? b : URL.createObjectURL(b); i.src = u; try { await i.decode(); } catch (e) { throw new Error('讀不到這張圖片'); } finally { if (typeof b !== 'string') setTimeout(() => URL.revokeObjectURL(u), 1000); } return i; }
export async function canvasOf(b, max = Infinity){ const i = await img(b), k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = mk(i.naturalWidth * k, i.naturalHeight * k), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c; }
export const b64 = b => new Promise((a, r) => { const f = new FileReader(); f.onload = () => a(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = r; f.readAsDataURL(b); });
export const unb64 = (s, t = '') => { const x = atob(s), a = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) a[i] = x.charCodeAt(i); return new Blob([a], { type: t }); };
export const script = src => new Promise((a, b) => { if ($(`script[data-s="${src}"]`)) return a(); const s = document.createElement('script'); s.src = src; s.dataset.s = src; s.onload = a; s.onerror = () => { s.remove(); b(new Error('需要連上網路才能載入這項功能')); }; document.head.appendChild(s); });

/* ---- views: a stack of full screens; the phone's back gesture closes the top one ---- */
const stack = [];
export function view(cls, html, o = {}){ const el = document.createElement('section'); el.className = 'view ' + cls; el.innerHTML = html; $('#views').appendChild(el); const v = { el, close: () => { if (stack.includes(v)) history.back(); return v.gone; }, onclose: o.onclose, guard: o.guard }; v.gone = new Promise(r => { v._r = r; }); if (stack.length) history.pushState({ n: stack.length }, ''); stack.push(v); return v; }
addEventListener('popstate', async () => { if (!$('#sheet').hidden && stack.length){ sheetEnd(); history.pushState({}, ''); return; } if (stack.length < 2) return; const v = stack[stack.length - 1]; if (v.guard && !(await v.guard())){ history.pushState({}, ''); return; } stack.pop(); v.el.remove(); v.onclose && v.onclose(); v._r(); const t = stack[stack.length - 1]; t.show && t.show(); });
export const top = () => stack[stack.length - 1];
export const bar = (title, right = '') => `<header class="bar"><button class="ib" data-x="back" aria-label="返回">${ic('back')}</button><h1>${title}</h1><div class="r">${right}</div></header>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-x="back"]'); if (b){ e.preventDefault(); history.back(); } });

/* ---- sheets, busy, toast ---- */
let sr = null; export function sheetEnd(v){ $('#sheet').hidden = true; const r = sr; sr = null; r && r(v); }
$('#sheet .scrim').addEventListener('click', () => sheetEnd());
/** items: [{ i: icon, t: label, s: note, v: value, c: class }] | html with [data-v]; read(panel) turns the answer into a value */
export function sheet({ title, note, items = [], html = '', ok, grid, setup, read }){
  if (sr) sheetEnd(); const p = $('#sheet .panel'); p.className = 'panel' + (grid ? ' g' : ''); p.innerHTML = `<div class="grab"></div>${title ? `<h2>${esc(title)}</h2>` : ''}${note ? `<p class="note">${note}</p>` : ''}${html}<div class="items">${items.filter(Boolean).map((x, i) => `<button data-n="${i}" class="${x.c || ''}">${x.i ? ic(x.i) : ''}<span>${esc(x.t)}${x.s ? `<small>${esc(x.s)}</small>` : ''}</span>${x.on ? ic('check', 'on') : ''}</button>`).join('')}</div>${ok ? `<button class="btn" data-ok>${esc(ok)}</button>` : ''}`;
  const its = items.filter(Boolean); $('#sheet').hidden = false; setup && setup(p);
  p.onclick = e => { const b = e.target.closest('[data-n],[data-ok],[data-v]'); if (!b) return; let v = b.dataset.n !== undefined ? its[b.dataset.n].v : b.dataset.v !== undefined ? b.dataset.v : 'ok'; if (read){ v = read(v, p); if (v === undefined) return; } sheetEnd(v); };
  return new Promise(r => { sr = r; });
}
export const ask = (title, val = '', o = {}) => sheet({ title, note: o.note, html: `<input class="in" value="${esc(val)}" placeholder="${esc(o.ph || '')}" type="${o.type || 'text'}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off">`, ok: o.ok || '儲存', read: (v, p) => ({ v: $('input', p).value.trim() }), setup: p => { const i = $('input', p); setTimeout(() => { i.focus(); i.select(); }, 50); i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing){ e.preventDefault(); $('[data-ok]', p).click(); } }; } }).then(r => r ? r.v : null);
export const sure = (title, note, t) => sheet({ title, note: esc(note), items: [{ t, v: 1, c: 'bad' }, { t: '取消', v: 0 }] }).then(v => v === 1);
let tt; export function toast(m, ms = 2600){ const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, ms); }
let depth = 0; export async function busy(text, fn, cancel){ const b = $('#busy'), set = t => { $('p', b).textContent = t; }; depth++; set(text); b.hidden = false; const c = $('button', b), ctl = { stop: false }; c.hidden = !cancel; c.onclick = () => { ctl.stop = true; set('正在取消…'); }; await sleep(20); try { return await fn(set, ctl); } catch (e){ console.error(e); toast(e && e.message || '出了點問題', 4500); return undefined; } finally { if (--depth <= 0){ depth = 0; b.hidden = true; } } }
export const pick = (accept, multiple = true, capture) => new Promise(r => { const i = $('#pick'); i.value = ''; i.accept = accept; i.multiple = multiple; if (capture) i.setAttribute('capture', 'environment'); else i.removeAttribute('capture'); i.onchange = () => r([...i.files]); i.oncancel = () => r([]); i.click(); });
export async function give(files){ files = [].concat(files); const can = navigator.canShare && navigator.canShare({ files }); if (can && /iP|Android/.test(navigator.userAgent)){ const v = await sheet({ title: files.length > 1 ? `${files.length} 個檔案準備好了` : files[0].name, note: size(files.reduce((a, f) => a + f.size, 0)), items: [{ i: 'share', t: '分享到其他 App 或存到檔案', v: 1 }, { i: 'files', t: '下載到這台裝置', v: 2 }] }); if (!v) return false; if (v === 1){ try { await navigator.share({ files }); } catch (e){ if (e.name !== 'AbortError') toast('這個 App 不接受這種檔案，請改用下載'); } return true; } }
  for (const f of files){ const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); if (files.length > 1) await sleep(300); } toast(files.length > 1 ? `已下載 ${files.length} 個檔案` : '已下載'); return true; }
