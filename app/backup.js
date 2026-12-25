/* 備份：全部文件打包成一個檔，換手機或清除瀏覽器前用 */
import { S, DB, save, setBlob, getBlob, pagesOf } from './core.js';
const F = () => self.fflate, KEYS = ['src', 'base', 'out', 'th', 'ocr'];
export async function makeBackup(set){
  const parts = []; let err = null; const z = new (F().Zip)((e, d) => { if (e) err = e; else parts.push(d); }), put = (n, b) => { const f = new (F().ZipPassThrough)(n); z.add(f); f.push(b, true); if (err) throw err; if (parts.length > 40) parts.splice(0, parts.length, new Blob(parts)); };
  const strip = r => { const { dirty, seq, f, ...o } = r; return o; }, docs = [...S.docs.values()].filter(d => !d.trash), pages = docs.flatMap(pagesOf);
  put('index.json', new TextEncoder().encode(JSON.stringify({ app: 'scan2', at: Date.now(), docs: docs.map(strip), pages: pages.map(strip), folders: [...S.folders.values()].map(strip), sigs: [...S.sigs.values()].map(strip) })));
  for (let i = 0; i < pages.length; i++){ set(`備份第 ${i + 1} 頁，共 ${pages.length} 頁`); for (const k of KEYS){ const b = await getBlob(pages[i], k); if (b) put(`b/${pages[i].id}/${k}.${k === 'ocr' ? 'json' : 'jpg'}`, new Uint8Array(await b.arrayBuffer())); } }
  z.end(); if (err) throw err; return new Blob(parts, { type: 'application/zip' });
}
export async function readBackup(file, set){
  let idx = null, n = 0; const jobs = [], use = new Set(), bad = () => new Error('這不是隨手掃描的備份檔');
  const u = new (F().Unzip)(f => { const c = []; f.ondata = (e, d, end) => { if (e) throw e; c.push(d.slice()); if (!end) return; const b = new Blob(c); if (f.name === 'index.json') jobs.push(async () => { idx = JSON.parse(await b.text()); if (idx.app !== 'scan2') throw bad(); for (const k of ['folders', 'sigs', 'docs']) for (const r of idx[k]){ const o = S[k].get(r.id); if (!o || o.u < r.u || o.trash){ if (k === 'docs') use.add(r.id); if (k !== 'docs') await save(k, r); } } for (const p of idx.pages) if (use.has(p.doc)) n++; }); else jobs.push(async () => { if (!idx) throw bad(); const [, id, k] = f.name.match(/^b\/([\w-]+)\/(\w+)\./) || []; const p = idx.pages.find(q => q.id === id); if (!p || !use.has(p.doc) || !KEYS.includes(k)) return; await setBlob(p, k, new Blob([b], { type: k === 'ocr' ? 'application/json' : 'image/jpeg' })); }); }; f.start(); });
  u.register(F().UnzipInflate); const rd = file.stream().getReader(); let got = 0; try { for (;;){ const { done, value } = await rd.read(); if (done){ u.push(new Uint8Array(0), true); break; } got += value.length; u.push(value); set(`還原中（${Math.round(got / file.size * 100)}%）`); while (jobs.length) await jobs.shift()(); } while (jobs.length) await jobs.shift()(); } catch (e){ throw e.message && /備份檔/.test(e.message) ? e : bad(); }
  if (!idx) throw bad(); for (const p of idx.pages) if (use.has(p.doc)) await save('pages', p); for (const d of idx.docs) if (use.has(d.id)) await save('docs', d); return { docs: use.size, pages: n };
}
