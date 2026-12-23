/*  隨手掃描 — 雲端（Google Apps Script）
 *  帳號、文件同步、分享連結、AI 引擎代理。文件存在「你的 Google 雲端硬碟／隨手掃描」裡。
 *
 *  安裝：script.google.com 新增專案 → 貼上整份 → 改下面的邀請碼 → 部署 → 新增部署作業 → 網頁應用程式
 *        執行身分「我」、存取權「所有人」→ 把 /exec 結尾的網址貼到 app 的「我 → 登入」
 *  想用 Google 免費的文字辨識和 Office 轉檔：左邊「服務」旁邊的 ＋ → Drive API → 新增
 */
const INVITE = '請改成你自己的邀請碼';      // 註冊要輸入這組字；第一個註冊的人是管理員
const ROOT = '隨手掃描';

/* ---------------- 入口 ---------------- */
function doGet() { return out({ ok: 1, app: 'scan-cloud', v: 1 }); }
function doPost(e) {
  try {
    const q = JSON.parse(e.postData.contents), f = API[q.a];
    if (!f) throw err('unknown', '不支援的動作');
    const open = { ping: 1, register: 1, login: 1, shared: 1 }[q.a];
    return out({ ok: 1, r: f(q, open ? null : auth(q.t)) });
  } catch (x) { return out({ ok: 0, code: x.code || 'server', msg: String(x.message || x) }); }
}
const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
function err(code, msg) { const e = new Error(msg); e.code = code; return e; }
const props = () => PropertiesService.getScriptProperties();
function lock(fn) { const l = LockService.getScriptLock(); if (!l.tryLock(25000)) throw err('busy', '伺服器忙碌，請再試一次'); try { return fn(); } finally { l.releaseLock(); } }
const hex = b => b.map(x => ('0' + (x & 255).toString(16)).slice(-2)).join('');
const hmac = (s, k) => hex(Utilities.computeHmacSha256Signature(s, k, Utilities.Charset.UTF_8));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const rnd = () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
function secret() { let s = props().getProperty('SECRET'); if (!s) { s = rnd(); props().setProperty('SECRET', s); } return s; }

/* ---------------- 帳號 ---------------- */
const uget = u => { const s = props().getProperty('u:' + u); return s ? JSON.parse(s) : null; };
const uput = o => props().setProperty('u:' + o.u, JSON.stringify(o));
const norm = u => { u = String(u || '').trim().toLowerCase(); if (!/^[a-z0-9._@+-]{3,60}$/.test(u)) throw err('bad', '帳號請用 3 個字以上的英文、數字或 Email'); return u; };
const users = () => Object.keys(props().getProperties()).filter(k => k.indexOf('u:') === 0).map(k => uget(k.slice(2)));
function token(o) { const p = [Utilities.base64EncodeWebSafe(o.u), Date.now() + 180 * 864e5, o.v].join('.'); return p + '.' + hmac(p, secret()); }
function auth(t) {
  const m = String(t || '').split('.'); if (m.length !== 4 || !same(hmac(m.slice(0, 3).join('.'), secret()), m[3]) || Number(m[1]) < Date.now()) throw err('auth', '請重新登入');
  const o = uget(Utilities.newBlob(Utilities.base64DecodeWebSafe(m[0])).getDataAsString()); if (!o || o.off || String(o.v) !== m[2]) throw err('auth', '請重新登入'); return o;
}
const pub = o => ({ u: o.u, name: o.name, admin: !!o.admin, off: !!o.off, cap: o.cap, used: used(o.u) });
const month = () => Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMM');
const used = u => Number(props().getProperty('n:' + month() + ':' + u) || 0);
const engines = () => ({ textin: !!props().getProperty('TEXTIN_ID'), google: typeof Drive !== 'undefined' });

/* ---------------- 雲端硬碟 ---------------- */
function sub(p, n) { const i = p.getFoldersByName(n); return i.hasNext() ? i.next() : p.createFolder(n); }
function home(o) { // { all, data } folder ids are remembered on the account
  if (!o.fid) lock(() => { const c = uget(o.u); if (!c.fid) { const r = DriveApp.getFoldersByName(ROOT), root = r.hasNext() ? r.next() : DriveApp.createFolder(ROOT), f = sub(root, o.u); c.fid = f.getId(); c.did = sub(f, '資料（請勿更動）').getId(); uput(c); } o.fid = c.fid; o.did = c.did; });
  return o;
}
function mine(o, id) { home(o); const f = DriveApp.getFileById(id), p = f.getParents(); while (p.hasNext()) if (p.next().getId() === o.did) return f; throw err('denied', '沒有這個檔案的權限'); }
function idx(o) { home(o); const d = DriveApp.getFolderById(o.did), i = d.getFilesByName('index.json'); if (i.hasNext()) { const f = i.next(); return { f, j: JSON.parse(f.getBlob().getDataAsString() || '{}') }; } return { f: d.createFile('index.json', JSON.stringify({ seq: 0, r: {} }), 'application/json'), j: { seq: 0, r: {} } }; }
const blobOf = (b64, mime, name) => Utilities.newBlob(Utilities.base64Decode(b64), mime || 'application/octet-stream', name || 'file');
const b64 = blob => Utilities.base64Encode(blob.getBytes());

/* ---------------- AI 引擎 ---------------- */
const TI = 'https://api.textin.com/ai/service/';
const TEXTIN = {
  erase:   [TI + 'v1/handwritten_erase', { crop: 0, dewarp: 0, binarization: 0, image_type: 1 }],
  erasew:  [TI + 'v1/handwritten_erase', { crop: 0, dewarp: 1, binarization: 0, image_type: 1 }],
  corners: [TI + 'v1/crop_enhance_image', { only_position: 1 }],
  flatten: [TI + 'v1/crop_enhance_image', { enhance_mode: -1, crop_image: 1, dewarp_image: 1, correct_direction: 0, jpeg_quality: 95 }],
  sharpen: [TI + 'v1/crop_enhance_image', { enhance_mode: 5, crop_image: 0, dewarp_image: 0, deblur_image: 1, jpeg_quality: 95 }],
  ocr:     [TI + 'v2/recognize/multipage', {}],
  word:    ['https://api.textin.com/robot/v1.0/api/doc_restore', {}],
  pdfword: [TI + 'v1/file-convert/pdf-to-word', {}], pdfexcel: [TI + 'v1/file-convert/pdf-to-excel', {}], pdfppt: [TI + 'v1/file-convert/pdf-to-ppt', {}],
  wordpdf: [TI + 'v1/file-convert/word-to-pdf', {}], excelpdf: [TI + 'v1/file-convert/excel-to-pdf', {}],
};
function textin(op, bytes) {
  const p = props(), id = p.getProperty('TEXTIN_ID'), sc = p.getProperty('TEXTIN_SECRET'); if (!id) throw err('nokey', '還沒設定 AI 引擎金鑰'); const d = TEXTIN[op], qs = Object.keys(d[1]).map(k => k + '=' + d[1][k]).join('&');
  const r = UrlFetchApp.fetch(d[0] + (qs ? '?' + qs : ''), { method: 'post', contentType: 'application/octet-stream', payload: Utilities.newBlob(bytes, 'application/octet-stream').getBytes(), headers: { 'x-ti-app-id': id, 'x-ti-secret-code': sc }, muteHttpExceptions: true });
  let j; try { j = JSON.parse(r.getContentText()); } catch (x) { throw err('engine', 'AI 引擎沒有正常回應（' + r.getResponseCode() + '）'); }
  if (Number(j.code) !== 200) throw err('engine', { 40101: 'AI 引擎金鑰沒有填好', 40102: 'AI 引擎金鑰不正確', 40003: 'AI 引擎額度用完了，請到 TextIn 加購', 40008: '這項功能還沒在 TextIn 開通', 40306: '請求太快，請稍等幾秒再試' }[j.code] || 'AI 引擎錯誤 ' + j.code + '：' + (j.message || '')); return j.result;
}
const GDOC = 'application/vnd.google-apps.', OX = 'application/vnd.openxmlformats-officedocument.';
function viaGoogle(blob, kind, fmt) { // import into Google's editors (images and PDFs get Google's OCR), then export
  if (typeof Drive === 'undefined') throw err('nokey', '還沒開啟 Drive API 服務');
  const meta = { name: 'tmp', mimeType: GDOC + kind }, f = Drive.Files.create(meta, blob, { ocrLanguage: 'zh-TW' });
  try {
    if (fmt === 'text') return DocumentApp.openById(f.id).getBody().getText();
    const u = { document: 'document', spreadsheet: 'spreadsheets', presentation: 'presentation' }[kind], url = kind === 'presentation' ? 'https://docs.google.com/presentation/d/' + f.id + '/export/' + fmt : 'https://docs.google.com/' + u + '/d/' + f.id + '/export?format=' + fmt;
    return b64(UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob());
  } finally { Drive.Files.remove(f.id); }
}

const API = {
  ping: () => ({ users: users().length, engines: engines() }),
  register(q) {
    const u = norm(q.u); if (!same(String(q.invite || ''), INVITE) || INVITE.indexOf('請改成') === 0) throw err('invite', INVITE.indexOf('請改成') === 0 ? '管理員還沒設定邀請碼' : '邀請碼不正確'); if (!/^[0-9a-f]{64}$/.test(q.k || '')) throw err('bad', '密碼格式不正確');
    return lock(() => { if (uget(u)) throw err('taken', '這個帳號已經有人用了'); const salt = rnd(), o = { u, name: String(q.name || u).slice(0, 40), salt, h: hmac(q.k, salt), v: 1, admin: users().length === 0, cap: 300, at: Date.now() }; uput(o); return { t: token(o), me: pub(o), engines: engines() }; });
  },
  login(q) {
    const u = norm(q.u), c = CacheService.getScriptCache(), n = Number(c.get('f:' + u) || 0); if (n >= 8) throw err('slow', '試太多次了，請 10 分鐘後再試');
    const o = uget(u); if (!o || o.off || !same(hmac(String(q.k || ''), o.salt), o.h)) { c.put('f:' + u, String(n + 1), 600); throw err('auth', '帳號或密碼不正確'); } c.remove('f:' + u); return { t: token(o), me: pub(o), engines: engines() };
  },
  me: (q, o) => ({ me: pub(o), engines: engines() }),
  password(q, o) { if (!same(hmac(String(q.old || ''), o.salt), o.h)) throw err('auth', '目前的密碼不正確'); if (!/^[0-9a-f]{64}$/.test(q.k || '')) throw err('bad', '密碼格式不正確'); const c = uget(o.u); c.salt = rnd(); c.h = hmac(q.k, c.salt); c.v++; uput(c); return { t: token(c) }; },
  users: (q, o) => { admin(o); return users().map(pub); },
  setuser(q, o) { admin(o); const c = uget(norm(q.u)); if (!c) throw err('bad', '沒有這個帳號'); if (q.k) { c.salt = rnd(); c.h = hmac(q.k, c.salt); c.v++; } if (q.off !== undefined && c.u !== o.u) { c.off = !!q.off; c.v++; } if (q.cap !== undefined) c.cap = Math.max(0, Number(q.cap) || 0); uput(c); return pub(c); },
  setkeys(q, o) { admin(o); const p = props(); if (q.id && q.secret) p.setProperties({ TEXTIN_ID: String(q.id).trim(), TEXTIN_SECRET: String(q.secret).trim() }); else { p.deleteProperty('TEXTIN_ID'); p.deleteProperty('TEXTIN_SECRET'); } return engines(); },

  /* 同步：每筆資料（文件、頁面、資料夾、簽名）帶更新時間，後改的為準；seq 讓別台裝置只拿新的 */
  sync: (q, o) => { home(o); return lock(() => {
    const { f, j } = idx(o); let ch = false;
    (q.up || []).forEach(r => { const c = j.r[r.id]; if (c && c.u >= r.u) return; r.s = ++j.seq; j.r[r.id] = r; ch = true; if (r.del && c && c.d && c.d.f) Object.keys(c.d.f).forEach(k => { try { mine(o, c.d.f[k]).setTrashed(true); } catch (x) {} }); });
    if (ch) f.setContent(JSON.stringify(j)); const since = Number(q.since || 0); return { seq: j.seq, down: Object.keys(j.r).map(k => j.r[k]).filter(r => r.s > since) };
  }); },
  put(q, o) { home(o); const b = blobOf(q.b64, q.mime, q.name); if (q.id) try { mine(o, q.id).setTrashed(true); } catch (x) {} return { id: DriveApp.getFolderById(o.did).createFile(b).getId() }; },
  get: (q, o) => { const b = mine(o, q.id).getBlob(); return { b64: b64(b), mime: b.getContentType() }; },
  pdf(q, o) { home(o); let d = sub(DriveApp.getFolderById(o.fid), 'PDF'); String(q.folder || '').split('/').filter(Boolean).forEach(n => { d = sub(d, n); }); const n = String(q.name).replace(/[\\/]/g, '_') + '.pdf', i = d.getFilesByName(n); while (i.hasNext()) i.next().setTrashed(true); return { url: d.createFile(blobOf(q.b64, 'application/pdf', n)).getUrl() }; },

  share(q, o) { home(o); const id = rnd().slice(0, 24), f = DriveApp.getFolderById(o.did).createFile(blobOf(q.b64, 'application/pdf', 'share-' + id + '.pdf')); props().setProperty('s:' + id, JSON.stringify({ u: o.u, f: f.getId(), n: String(q.name).slice(0, 120), x: q.days ? Date.now() + q.days * 864e5 : 0, p: q.pass ? hmac(String(q.pass), id) : '', at: Date.now() })); return { id }; },
  shares: (q, o) => { const a = props().getProperties(); return Object.keys(a).filter(k => k.indexOf('s:') === 0).map(k => Object.assign({ id: k.slice(2) }, JSON.parse(a[k]))).filter(s => s.u === o.u).map(s => ({ id: s.id, n: s.n, x: s.x, p: !!s.p, at: s.at })); },
  unshare(q, o) { const s = JSON.parse(props().getProperty('s:' + q.id) || 'null'); if (s && s.u === o.u) { try { mine(o, s.f).setTrashed(true); } catch (x) {} props().deleteProperty('s:' + q.id); } return true; },
  shared(q) { const s = JSON.parse(props().getProperty('s:' + String(q.id)) || 'null'); if (!s || s.x && s.x < Date.now()) throw err('gone', '這個連結已經失效'); if (s.p) { if (!q.pass) return { need: 1, n: s.n }; const c = CacheService.getScriptCache(), k = 'sp:' + q.id, n = Number(c.get(k) || 0); if (n >= 10) throw err('slow', '試太多次了，請 10 分鐘後再試'); if (!same(hmac(String(q.pass), String(q.id)), s.p)) { c.put(k, String(n + 1), 600); throw err('pass', '密碼不正確'); } } return { n: s.n, b64: b64(DriveApp.getFileById(s.f).getBlob()) }; },

  ai(q, o) {
    const e = engines(), k = q.op, by = () => Utilities.base64Decode(q.b64);
    if (k === 'translate') return LanguageApp.translate(String(q.text).slice(0, 20000), '', q.to || 'en');
    if (e.textin && TEXTIN[k] && !(e.google && /^(word|excel)pdf$/.test(k))) { lock(() => { const n = used(o.u); if (n >= o.cap) throw err('cap', '這個月的 AI 次數（' + o.cap + '）用完了，請管理員調高'); props().setProperty('n:' + month() + ':' + o.u, String(n + 1)); }); return { by: 'textin', r: textin(k, by()) }; }
    const m = q.mime || 'image/jpeg', g = { ocr: ['document', 'text'], word: ['document', 'docx'], pdfword: ['document', 'docx'], wordpdf: ['document', 'pdf'], excelpdf: ['spreadsheet', 'pdf'], pptpdf: ['presentation', 'pdf'] }[k];
    if (g) return { by: 'google', r: viaGoogle(blobOf(q.b64, m, 'tmp'), g[0], g[1]) };
    if (!TEXTIN[k]) throw err('unknown', '不支援的動作'); throw err('nokey', '這項功能要先設定 AI 引擎金鑰');
  },
};
function admin(o) { if (!o.admin) throw err('denied', '只有管理員可以這樣做'); }
