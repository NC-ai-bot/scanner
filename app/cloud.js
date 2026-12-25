/* 雲端：登入、同步、AI。後端是使用者自己的 Google Apps Script（server/Code.gs） */
import { S, DB, save, drop, setFetcher, getBlob, b64, unb64, engine, toast, sleep, setBlob, onChange } from './core.js';
export const C = { url: '', t: '', me: null, engines: {}, state: 'off', last: 0 };
const enc = s => new TextEncoder().encode(s);
export async function passKey(u, p){ const k = await crypto.subtle.importKey('raw', enc(p), 'PBKDF2', false, ['deriveBits']), b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc('scan|' + u.trim().toLowerCase()), iterations: 210000 }, k, 256); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
export async function call(a, o = {}, url = C.url, ms = 120000){
  if (!url) throw Object.assign(new Error('要先登入雲端'), { code: 'off' }); const ab = new AbortController(), tm = setTimeout(() => ab.abort(), ms); let j;
  try { const r = await fetch(url, { method: 'POST', body: JSON.stringify({ a, t: C.t, ...o }), signal: ab.signal, redirect: 'follow' }); j = await r.json(); }
  catch (e){ throw Object.assign(new Error(navigator.onLine === false ? '現在沒有網路' : ab.signal.aborted ? '雲端太久沒回應，請再試一次' : '連不上雲端，請確認網址和部署設定'), { code: 'net' }); } finally { clearTimeout(tm); }
  if (!j.ok){ if (j.code === 'auth' && a !== 'login' && a !== 'password' && C.t){ C.t = ''; C.state = 'auth'; keep(); tell(); } throw Object.assign(new Error(j.msg || '雲端錯誤'), { code: j.code }); } return j.r;
}
const keep = () => DB.put('kv', 'cloud', { url: C.url, t: C.t, me: C.me, engines: C.engines, seq: C.seq, last: C.last });
const subs = new Set(); export const onCloud = f => { subs.add(f); return () => subs.delete(f); }; const tell = () => subs.forEach(f => f());
export async function start(){ Object.assign(C, await DB.get('kv', 'cloud') || {}); C.state = C.t ? 'idle' : 'off'; if (C.t){ call('me').then(r => { C.me = r.me; C.engines = r.engines; keep(); tell(); }).catch(() => {}); soon(1200); } addEventListener('online', () => soon(500)); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - C.last > 60000) soon(300); }); onChange(() => { if ([...S.docs.values(), ...S.pages.values()].some(r => r.dirty)) soon(4000); }); }
export const cleanUrl = u => { u = u.trim(); if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) && !/^http:\/\/localhost/.test(u)) throw new Error('網址要是 https://script.google.com/ 開頭、/exec 結尾'); return u; };
export async function enter(kind, { url, u, p, name, invite }){ url = cleanUrl(url); const k = await passKey(u, p), r = await call(kind, { u, k, name, invite }, url); const other = C.me && C.me.u !== r.me.u || C.url && C.url !== url; Object.assign(C, { url, t: r.t, me: r.me, engines: r.engines, state: 'idle', seq: other ? 0 : C.seq || 0 }); if (other || !C.seq) for (const s of ['docs', 'pages', 'folders', 'sigs']) for (const x of S[s].values()){ x.dirty = 1; if (other) delete x.f; if (s === 'pages' && !x.f) x.bd = await have(x); await DB.put(s, x.id, x); } await keep(); tell(); soon(100); }
const have = async p => { const o = []; for (const k of ['src', 'base', 'out', 'th', 'ocr']) if (await DB.get('blobs', p.id + ':' + k)) o.push(k); return o; };
export async function leave(){ Object.assign(C, { t: '', me: null, state: 'off' }); await keep(); tell(); }
export async function refresh(){ const r = await call('me'); C.me = r.me; C.engines = r.engines; await keep(); tell(); }
export const setEngines = e => { C.engines = e; keep(); tell(); };
setFetcher(async id => { const r = await call('get', { id }); return unb64(r.b64, r.mime); });

/* ---- sync: pictures first, then the records that point at them ---- */
let timer, running = null; export function soon(ms = 2000){ if (!C.t) return; clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), ms); }
export function sync(){ if (!C.t) return Promise.resolve(); return running || (running = run().finally(() => { running = null; })); }
const strip = r => { const { dirty, bd, ...d } = r; return d; };
async function run(){
  C.state = 'busy'; tell();
  try {
    const up = [], sent = [];
    for (const k of ['folders', 'sigs', 'docs', 'pages']) for (const r of [...S[k].values()].filter(x => x.dirty)){
      if (k === 'pages'){ await Promise.all([...(r.bd || [])].map(async b => { const x = await DB.get('blobs', r.id + ':' + b); if (x){ const q = await call('put', { b64: await b64(x), mime: x.type || 'application/octet-stream', name: `${r.id}-${b}`, id: r.f && r.f[b] }); r.f = { ...(r.f || {}), [b]: q.id }; } r.bd = r.bd.filter(z => z !== b); await DB.put('pages', r.id, r); })); }
      sent.push([k, r.id, r.u]); up.push({ id: r.id, k, u: r.u, d: strip(r) });
    }
    const gone = await DB.get('kv', 'gone') || []; up.push(...gone);
    const r = await call('sync', { since: C.seq || 0, up });
    for (const [k, id, u] of sent){ const x = S[k].get(id); if (x && x.u === u){ delete x.dirty; await DB.put(k, id, x); } }
    if (gone.length){ const now = await DB.get('kv', 'gone') || []; await DB.put('kv', 'gone', now.filter(g => !gone.some(z => z.id === g.id && z.u === g.u))); }
    let n = 0; for (const x of r.down){ if (!S[x.k]) continue; const c = S[x.k].get(x.id); if (c && c.u >= x.u) continue; n++; if (x.del){ if (c) await drop(x.k, x.id, true); continue; } if (x.k === 'pages' && c) for (const b of ['src', 'base', 'out', 'th', 'ocr']) if ((c.f || {})[b] !== (x.d.f || {})[b]){ await setBlob(c, b, null); } await save(x.k, x.d, true); }
    C.seq = r.seq; C.last = Date.now(); C.state = 'idle'; await keep(); tell(); return n;
  } catch (e){ C.state = C.t ? 'error' : 'auth'; C.err = e.message; tell(); throw e; }
}

/* ---- AI, best available first ---- */
export const hasAI = () => !!C.t && !!C.engines.textin, online = () => !!C.t && navigator.onLine !== false;
export async function ai(op, blob, o = {}){ return call('ai', { op, b64: blob ? await b64(blob) : '', mime: blob && blob.type, ...o }, C.url, 170000); }
/** remove handwriting from a page: returns the clean base picture and which engine did it */
export async function erase(p){
  const src = await getBlob(p, 'src'), args = { src, quad: p.quad, exact: p.exact, up: p.up };
  if (hasAI() && online()) try { const r = await ai('erase', await engine('flat', { ...args, q: 0.93 })); if (C.me){ C.me.used++; } return { b: unb64(r.r.image, 'image/jpeg'), by: 'cloud' }; } catch (e){ toast(e.message + '，先用手機上的版本處理', 4000); await sleep(600); }
  return { b: await engine('erase', args), by: 'local' };
}
/** text of a page → { text, words: [{t,x0,y0,x1,y1}] } (fractions of the finished page) */
export async function ocr(p, onp){
  const out = await getBlob(p, 'out');
  if (online() && (C.engines.textin || C.engines.google)) try {
    const r = await ai('ocr', out); if (r.by === 'google') return { text: r.r.trim(), words: [], by: 'google' };
    const g = r.r.pages[0], W = g.width, H = g.height, ls = g.lines.filter(l => l.type !== 'stamp').map(l => { const q = l.position; return { t: l.text, x0: Math.min(q[0], q[6]) / W, y0: Math.min(q[1], q[3]) / H, x1: Math.max(q[2], q[4]) / W, y1: Math.max(q[5], q[7]) / H }; }); return { text: join(ls), words: ls, by: 'textin' };
  } catch (e){ toast(e.message + '，改用手機上的辨識', 3500); }
  const { tess } = await import('./ocr.js'); return tess(out, onp);
}
function join(ls){ const o = []; let c = null; for (const l of ls){ const h = l.y1 - l.y0; if (c && Math.abs(l.y0 - c.y) < h * 0.5 && l.x0 > c.x - 0.02){ o[o.length - 1] += '  ' + l.t; c.x = l.x1; } else { o.push(l.t); c = { y: l.y0, x: l.x1 }; } } return o.join('\n'); }
