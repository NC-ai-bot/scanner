/* 離線快取：app 本體全部 cache-first；改版時把 VER 加一。文字辨識和 PDF 匯入的檔案很大，第一次用到才下載，放在另一個不隨改版清掉的快取 */
const VER = 'v12b';
const OCR_CACHE = 'scan-ocr-1';
const SHELL = ['./', 'index.html', 'core.js', 'ui.js', 'editor.js', 'pdfwriter.js', 'ocr.js', 'opencv.js', 'cvpipe.js', 'cvworker.js', 'hwmodel.js', 'hw.model.json', 'ort.wasm.min.js', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open('scan-' + VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== 'scan-' + VER && k !== OCR_CACHE && !k.startsWith('scan2-')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  if (url.pathname.includes('/app/')) return; // the new app has its own cache
  // the page itself: network-first so updates show up; offline falls back to cache
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) caches.open('scan-' + VER).then(c => c.put('index.html', r.clone())); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  if (url.pathname.includes('/ocr/') || url.pathname.includes('/pdfjs/')) {
    e.respondWith(caches.open(OCR_CACHE).then(c => c.match(e.request).then(r => r || fetch(e.request).then(resp => { if (resp.ok) c.put(e.request, resp.clone()); return resp; }))));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
