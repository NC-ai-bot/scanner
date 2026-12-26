/* 影像引擎（Web Worker）：認紙張 → 拉正 → 增強 → 編碼。進出都是 Blob，畫面不會卡。 */
importScripts('lib/opencv.js', 'cvtools.js', 'flatten.js', 'lib/ort.wasm.min.js');
const MAXSIDE = 3000;
let cv, T, paper = null, hw = null, gate = Promise.resolve();
const ready = (async () => {
  let m = self.cv; if (m && typeof m.then === 'function') m = await m; else if (m && m.ready) m = await m.ready;
  if (!m.Mat) await new Promise(r => { m.onRuntimeInitialized = r; });
  cv = m; T = CVPipe; T.use(cv);
  ort.env.wasm.wasmPaths = new URL('lib/', self.location.href).href; ort.env.wasm.numThreads = self.crossOriginIsolated && self.name !== 'solo' ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
})();
const b64 = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); const s = atob((await r.json()).b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
const model = async u => ort.InferenceSession.create(await b64(u), { executionProviders: ['wasm'] });
const loadPaper = () => paper || (paper = model('lib/paper.model.json').catch(e => { paper = null; throw e; }));
const loadHw = () => hw || (hw = model('lib/hw.model.json').catch(e => { hw = null; throw e; }));
let up_; const loadUp = () => up_ || (up_ = model('lib/up.model.json').catch(e => { up_ = null; throw e; }));
const free = (...a) => { for (const m of a) if (m && m.delete) try { m.delete(); } catch (e) {} };
const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---- blobs in and out ---- */
async function decode(blob, max = MAXSIDE){
  const bm = await createImageBitmap(blob, { imageOrientation: 'from-image' }), k = Math.min(1, max / Math.max(bm.width, bm.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(bm.width * k)), Math.max(1, Math.round(bm.height * k))), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height); bm.close(); return x.getImageData(0, 0, c.width, c.height);
}
async function encode(img, q = 0.92, rot = 0, max = 0){
  const c = new OffscreenCanvas(img.width, img.height); c.getContext('2d').putImageData(img instanceof ImageData ? img : new ImageData(img.data, img.width, img.height), 0, 0);
  const k = max ? Math.min(1, max / Math.max(c.width, c.height)) : 1, w = Math.round(c.width * k), h = Math.round(c.height * k), sw = rot % 2;
  if (!rot && k === 1) return c.convertToBlob({ type: 'image/jpeg', quality: q });
  const o = new OffscreenCanvas(sw ? h : w, sw ? w : h), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.translate(o.width / 2, o.height / 2); x.rotate(rot * Math.PI / 2); x.drawImage(c, -w / 2, -h / 2, w, h);
  return o.convertToBlob({ type: 'image/jpeg', quality: q });
}

/* ---- where is the paper? a small network marks it, then the four sides are fitted and snapped to the real edge ---- */
const N = 256;
async function paperMask(src){ // src RGBA mat → { p: probability of paper (0..1), N×N }
  const sm = new cv.Mat(); cv.resize(src, sm, new cv.Size(N, N), 0, 0, cv.INTER_AREA);
  const d = sm.data, n = N * N, x = new Float32Array(3 * n); for (let i = 0; i < n; i++){ x[i] = d[i * 4] / 255; x[n + i] = d[i * 4 + 1] / 255; x[2 * n + i] = d[i * 4 + 2] / 255; } sm.delete();
  const s = await loadPaper(), out = await s.run({ input: new ort.Tensor('float32', x, [1, 3, N, N]) }), l = out[Object.keys(out)[0]].data, p = new Float32Array(n);
  for (let i = 0; i < n; i++) p[i] = 1 / (1 + Math.exp(-l[i])); return p;
}
const meet = (a, b) => { const D = a.a * b.b - b.a * a.b; if (Math.abs(D) < 1e-6) return null; return { x: (b.b * a.c - a.b * b.c) / D, y: (a.a * b.c - b.a * a.c) / D }; }; // ax+by=c
function fitLine(pts, wt){ // weighted least squares through points, a few rounds dropping outliers
  let w = wt ? wt.slice() : pts.map(() => 1), L = null, res = 0;
  for (let r = 0; r < 6; r++){
    let s = 0, mx = 0, my = 0; pts.forEach((p, i) => { s += w[i]; mx += w[i] * p.x; my += w[i] * p.y; }); if (s < 1e-3) return L; mx /= s; my /= s;
    let xx = 0, xy = 0, yy = 0; pts.forEach((p, i) => { const X = p.x - mx, Y = p.y - my; xx += w[i] * X * X; xy += w[i] * X * Y; yy += w[i] * Y * Y; });
    const t = 0.5 * Math.atan2(2 * xy, xx - yy), a = -Math.sin(t), b = Math.cos(t); L = { a, b, c: a * mx + b * my };
    const e = pts.map(p => Math.abs(a * p.x + b * p.y - L.c)), so = e.slice().sort((q, z) => q - z), sc = Math.max(0.35, so[so.length >> 1] * 2.2); res = so[so.length >> 1]; w = e.map((v, i) => (wt ? wt[i] : 1) / (1 + (v / sc) ** 4));
  }
  L.res = res; return L;
}
function maskQuad(p){ // N×N probabilities → quad in N units
  const m = new cv.Mat(N, N, cv.CV_8U); for (let i = 0; i < N * N; i++) m.data[i] = p[i] > 0.5 ? 255 : 0;
  const k = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5)); cv.morphologyEx(m, m, cv.MORPH_OPEN, k); cv.morphologyEx(m, m, cv.MORPH_CLOSE, k);
  const cs = new cv.MatVector(), hi = new cv.Mat(); cv.findContours(m, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
  let bi = -1, ba = 0; for (let i = 0; i < cs.size(); i++){ const c = cs.get(i), a = cv.contourArea(c); if (a > ba){ ba = a; bi = i; } c.delete(); }
  let out = null;
  if (bi >= 0 && ba > N * N * 0.03){
    const c = cs.get(bi), hull = new cv.Mat(), ap = new cv.Mat(); cv.convexHull(c, hull);
    const ha = cv.contourArea(hull), per = cv.arcLength(hull, true); let poly = null;
    for (let e = 0.012; e < 0.12; e += 0.006){ cv.approxPolyDP(hull, ap, e * per, true); if (ap.rows <= 4 || e > 0.03 && ap.rows <= 5) break; }
    poly = []; for (let i = 0; i < ap.rows; i++) poly.push({ x: ap.data32S[i * 2], y: ap.data32S[i * 2 + 1] });
    const all = []; for (let i = 0; i < c.rows; i++) all.push({ x: c.data32S[i * 2], y: c.data32S[i * 2 + 1] });
    const onB = q => q.x <= 1 || q.y <= 1 || q.x >= N - 2 || q.y >= N - 2;
    if (poly.length >= 3){
      let sides = poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; return { a, b, len: hyp(a, b), border: onB(a) && onB(b) && (Math.abs(a.x - b.x) < 3 || Math.abs(a.y - b.y) < 3) }; });
      while (sides.length > 4){ // a corner cut off by the picture border: drop the short border piece, its neighbours meet outside
        let j = 0, best = Infinity; sides.forEach((s, i) => { const v = s.len * (s.border ? 0.6 : 1); if (v < best){ best = v; j = i; } }); sides.splice(j, 1);
      }
      if (sides.length === 4){
        const L = sides.map(s => {
          const dx = (s.b.x - s.a.x) / s.len, dy = (s.b.y - s.a.y) / s.len, near = all.filter(q => { const t = (q.x - s.a.x) * dx + (q.y - s.a.y) * dy; return t > s.len * 0.06 && t < s.len * 0.94 && Math.abs((q.x - s.a.x) * dy - (q.y - s.a.y) * dx) < 7 && (s.border || !onB(q)); });
          const l = near.length > 8 ? fitLine(near) : fitLine([s.a, s.b]); l.border = s.border || near.length <= 8; return l; });
        // never cut paper off: when a good piece of the marked area lies beyond a side, lean that side outwards until it is inside
        const mx = all.reduce((t, v) => t + v.x, 0) / all.length, my = all.reduce((t, v) => t + v.y, 0) / all.length;
        L.forEach((l, i) => { const s = sides[i]; if (s.border) return; const sg = l.a * mx + l.b * my > l.c ? -1 : 1, dx = (s.b.x - s.a.x) / s.len, dy = (s.b.y - s.a.y) / s.len, ps = all.filter(v => { const t = (v.x - s.a.x) * dx + (v.y - s.a.y) * dy; return t > s.len * 0.06 && t < s.len * 0.94 && Math.abs(l.a * v.x + l.b * v.y - l.c) < 34; }); let over = 0; for (const v of ps) over += Math.max(0, sg * (l.a * v.x + l.b * v.y - l.c) - 1); if (over < s.len * 2 || ps.length < 12) return;
          let c = l; for (let r = 0; r < 25; r++){ let W = 0, X = 0, Y = 0; const w = ps.map(v => { const e = (c.a * mx + c.b * my > c.c ? -1 : 1) * (c.a * v.x + c.b * v.y - c.c); return e > -1.2 ? 1 : 0.02; }); ps.forEach((v, j) => { W += w[j]; X += w[j] * v.x; Y += w[j] * v.y; }); X /= W; Y /= W; let xx = 0, xy = 0, yy = 0; ps.forEach((v, j) => { const p = v.x - X, q = v.y - Y; xx += w[j] * p * p; xy += w[j] * p * q; yy += w[j] * q * q; }); const t = 0.5 * Math.atan2(2 * xy, xx - yy), A = -Math.sin(t), B = Math.cos(t); c = { a: A, b: B, c: A * X + B * Y }; }
          if (Math.abs(c.a * l.a + c.b * l.b) > 0.98) L[i] = { ...c, res: 2, border: l.border }; });
        const q = L.map((l, i) => meet(L[(i + 3) % 4], l));
        if (q.every(v => v && v.x > -N * 0.35 && v.x < N * 1.35 && v.y > -N * 0.35 && v.y < N * 1.35)) out = { q, border: L.map(l => l.border), res: Math.max(...L.map(l => l.res || 0)), solid: ba / ha };
      }
      if (!out){ const r = cv.minAreaRect(c), v = cv.RotatedRect.points(r); out = { q: v.map(z => ({ x: z.x, y: z.y })), border: [0, 0, 0, 0], res: 9, solid: ba / ha }; }
    }
    free(c, hull, ap);
  }
  free(m, k, cs, hi); return out;
}
function convex(q){ let s = 0; for (let i = 0; i < 4; i++){ const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x); if (!z || s && Math.sign(z) !== s) return false; s = Math.sign(z); } return true; }
function snap(src, q, border){ // move every side onto the strongest nearby light/dark step at higher resolution
  const W = src.cols, H = src.rows, f = Math.min(1, 1100 / Math.max(W, H)), sm = new cv.Mat(), g = new cv.Mat(); cv.resize(src, sm, new cv.Size(Math.round(W * f), Math.round(H * f)), 0, 0, cv.INTER_AREA); cv.cvtColor(sm, g, cv.COLOR_RGBA2GRAY); cv.GaussianBlur(g, g, new cv.Size(3, 3), 0);
  const w = g.cols, h = g.rows, d = g.data, at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? -1 : d[y * w + x]; }, Q = q.map(p => ({ x: p.x * f, y: p.y * f })), R = Math.max(w, h) * 0.013;
  const cx = (Q[0].x + Q[1].x + Q[2].x + Q[3].x) / 4, cy = (Q[0].y + Q[1].y + Q[2].y + Q[3].y) / 4; let sup = [];
  const L = Q.map((a, i) => {
    const b = Q[(i + 1) % 4], len = hyp(a, b), dx = (b.x - a.x) / len, dy = (b.y - a.y) / len; let nx = -dy, ny = dx; if ((cx - a.x) * nx + (cy - a.y) * ny > 0){ nx = -nx; ny = -ny; } // n points outward
    const base = { a: nx, b: ny, c: nx * a.x + ny * a.y }; if (border[i]){ sup.push(1); return base; }
    const pts = [], wt = [], M = Math.max(24, Math.round(len / 7)); let hit = 0;
    for (let k = 0; k < M; k++){
      const t = len * (0.04 + 0.92 * k / (M - 1)), px = a.x + dx * t, py = a.y + dy * t; let bs = 0, bo = 0;
      for (let o = -R; o <= R; o += 0.5){ const i1 = at(px + nx * (o - 2), py + ny * (o - 2)), i2 = at(px + nx * (o - 4), py + ny * (o - 4)), o1 = at(px + nx * (o + 2), py + ny * (o + 2)), o2 = at(px + nx * (o + 4), py + ny * (o + 4)); if (i1 < 0 || o1 < 0) continue;
        const s = ((i1 + (i2 < 0 ? i1 : i2)) - (o1 + (o2 < 0 ? o1 : o2))) / 2, v = (s > 0 ? s : -s * 0.6) * (1 - 0.55 * Math.abs(o) / R); if (v > bs){ bs = v; bo = o; } }
      if (bs > 5){ pts.push({ x: px + nx * bo, y: py + ny * bo }); wt.push(Math.min(bs, 40)); hit++; }
    }
    sup.push(hit / M); if (hit < M * 0.3) return base; const l = fitLine(pts, wt), turn = Math.abs(l.a * base.a + l.b * base.b); return turn < 0.9985 ? base : l;
  });
  free(sm, g); const r = L.map((l, i) => meet(L[(i + 3) % 4], l)); if (!r.every(Boolean) || !convex(r)) return { q, sup };
  return { q: r.map(p => ({ x: p.x / f, y: p.y / f })), sup };
}
async function detect(img, quick){
  const src = T.toMat(img), W = img.width, H = img.height; let r = null;
  try {
    const p = await paperMask(src), m = maskQuad(p);
    if (m && convex(m.q)){
      let q = m.q.map(v => ({ x: (v.x + 0.5) * W / N, y: (v.y + 0.5) * H / N })), sup = null; if (!quick) ({ q, sup } = snap(src, q, m.border));
      let amb = 0; for (const v of p) if (v > 0.2 && v < 0.8) amb++; amb /= N * N;
      const o = T.order(q); r = { quad: o, sure: m.solid > 0.965 && m.res < 1.6 && amb < 0.035 && (!sup || Math.min(...sup) > 0.45), border: m.border.filter(Boolean).length, amb, area: m.solid };
    }
  } finally { src.delete(); }
  return r;
}

/* ---- straighten: four corners, then text lines and rules decide the last bit of tilt. Small photos are enlarged so strokes stay smooth ---- */
let lastBend = null;
function straighten(img, quad, o = {}){
  let q = T.order(quad); for (let i = 0; i < (o.up || 0); i++) q = [q[3], q[0], q[1], q[2]]; // up: quarter turns clockwise that bring the text upright
  let W = Math.max(hyp(q[0], q[1]), hyp(q[3], q[2])), H = Math.max(hyp(q[0], q[3]), hyp(q[1], q[2])); const long = Math.max(W, H);
  let k = o.exact ? 1 : long < 2400 ? Math.min(2, 2400 / long) : Math.min(1, MAXSIDE / long); if (o.max) k = Math.min(k, o.max / long);
  const asp = W / H; for (const a of [1 / 1.4142, 1.4142]) if (!o.exact && Math.abs(asp / a - 1) < 0.035){ if (a < 1) W = H * a; else H = W / a; }   // nearly A4 → exactly A4
  W = Math.max(16, Math.round(W * k)); H = Math.max(16, Math.round(H * k));
  const src = T.toMat(img); let m = T.quadMatrix(q, W, H);
  if (!o.exact && !o.raw) try {
    const s = Math.min(1, 720 / W), sw = Math.round(W * s), sh = Math.round(H * s), ms = T.mul3([s, 0, 0, 0, s, 0, 0, 0, 1], m), Ms = cv.matFromArray(3, 3, cv.CV_64F, ms), small = new cv.Mat();
    cv.warpPerspective(src, small, Ms, new cv.Size(sw, sh), cv.INTER_AREA, cv.BORDER_REPLICATE); Ms.delete(); const f = T.contentCorrection(small); small.delete();
    if (f) m = T.mul3([f.L / s, 0, f.cx / s, 0, f.L / s, f.cy / s, 0, 0, 1], T.mul3(f.C, T.mul3([1 / f.L, 0, -f.cx / f.L, 0, 1 / f.L, -f.cy / f.L, 0, 0, 1], ms)));
  } catch (e) {}
  const M = cv.matFromArray(3, 3, cv.CV_64F, m), d = new cv.Mat(); let B = null;
  if (!o.exact && o.flat !== false) try { // the page may still be curled: follow the lines of text and pull them straight
    const s = 900 / W, sw = 900, sh = Math.round(H * s), Ms = cv.matFromArray(3, 3, cv.CV_64F, T.mul3([s, 0, 0, 0, s, 0, 0, 0, 1], m)), sm = new cv.Mat(); cv.warpPerspective(src, sm, Ms, new cv.Size(sw, sh), cv.INTER_AREA, cv.BORDER_REPLICATE); const f = Flatten.bend(cv, sm); free(Ms, sm); lastBend = f;
    if (f && f.before > 0.9 && f.after < f.before * 0.62 && f.max > 2.5 && f.max < sh * 0.09) B = { c: f.c, s };
  } catch (e) { console.warn('flatten', e); }
  if (!B) cv.warpPerspective(src, d, M, new cv.Size(W, H), k >= 1 ? cv.INTER_CUBIC : cv.INTER_AREA, cv.BORDER_REPLICATE);
  else { // one resampling only: page → bent page → photo
    const iv = new cv.Mat(); cv.invert(M, iv, cv.DECOMP_LU); const [a, b, c, e, f, g, h, i, j] = iv.data64F, mx = new cv.Mat(H, W, cv.CV_32FC1), my = new cv.Mat(H, W, cv.CV_32FC1), X = mx.data32F, Y = my.data32F;
    for (let y = 0, p = 0; y < H; y++){ const v = y / H * 2 - 1, r1 = Flatten.rowCoef(B.c, v), r2 = Flatten.rowCoef(B.c, v + 0.002), n = r1.length; for (let x = 0; x < W; x++, p++){ const u = x / W * 2 - 1; let D = 0, D2 = 0; for (let q = n - 1; q >= 0; q--){ D = (D + r1[q]) * u; D2 = (D2 + r2[q]) * u; } const sl = (D2 - D) / B.s / (0.002 * H / 2), yy = y + D / B.s / Math.max(0.5, 1 - sl), w = h * x + i * yy + j; X[p] = (a * x + b * yy + c) / w; Y[p] = (e * x + f * yy + g) / w; } }
    cv.remap(src, d, mx, my, cv.INTER_CUBIC, cv.BORDER_REPLICATE); free(iv, mx, my); }
  const r = T.matToImageData(d); free(src, M, d); return r;
}

/* ---- which way is up? many small windows of text vote; only a clear result turns the page ---- */
async function upright(img, quad){
  const f = straighten(img, quad, { max: 1273, flat: false, raw: true }), m = T.toMat(f), k = 900 / Math.min(f.width, f.height), W = Math.round(f.width * k), H = Math.round(f.height * k), g = new cv.Mat(), s = new cv.Mat(); cv.cvtColor(m, g, cv.COLOR_RGBA2GRAY); cv.resize(g, s, new cv.Size(W, H), 0, 0, k < 1 ? cv.INTER_AREA : cv.INTER_LINEAR);
  const P = 128, wins = [], d = s.data; for (let y = 8; y + P <= H - 8; y += 96) for (let x = 8; x + P <= W - 8; x += 96){ let mean = 0, e = 0; for (let j = 0; j < P; j += 2) for (let i = 0; i < P; i += 2) mean += d[(y + j) * W + x + i]; mean /= P * P / 4; for (let j = 0; j < P; j += 2) for (let i = 0; i < P; i += 2) if (d[(y + j) * W + x + i] < mean * 0.78) e++; wins.push({ x, y, mean, e: e / (P * P / 4) }); }
  const use = wins.filter(w => w.e > 0.02 && w.e < 0.35).sort((a, b) => b.e - a.e).slice(0, 24); if (use.length < 5){ free(m, g, s); return 0; }
  const X = new Float32Array(use.length * P * P); use.forEach((w, n) => { let sd = 0; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) sd += (d[(w.y + j) * W + w.x + i] - w.mean) ** 2; sd = Math.sqrt(sd / (P * P)) + 4; for (let j = 0, q = n * P * P; j < P; j++) for (let i = 0; i < P; i++, q++) X[q] = (d[(w.y + j) * W + w.x + i] - w.mean) / sd; }); free(m, g, s);
  const o = await (await loadUp()).run({ input: new ort.Tensor('float32', X, [use.length, 1, P, P]) }), l = o[Object.keys(o)[0]].data, v = [0, 0, 0, 0]; for (let n = 0; n < use.length; n++){ const e = [0, 1, 2, 3].map(c => Math.exp(Math.min(12, l[n * 4 + c]))), t = e[0] + e[1] + e[2] + e[3]; e.forEach((q, c) => { v[c] += q / t / use.length; }); }
  lastUp = v; const b = v.indexOf(Math.max(...v)); return v[b] > 0.72 ? b : 0;
}
let lastUp = null;

/* ---- looks ---- */
let pic = null; // where the colour pictures of the page being worked on are (small mask) or null
/** areas whose colour cannot come from the lighting: photos, coloured boxes. The desk (touching the border) and thin marks do not count */
function pictures(s){
  const w = s.cols, h = s.rows, n = w * h, D = s.data, lum = []; for (let i = 0; i < n; i += 5) lum.push(D[i * 3] + D[i * 3 + 1] + D[i * 3 + 2]); lum.sort((a, b) => a - b); const top = lum[Math.floor(lum.length * 0.6)], q = [[], [], []]; for (let i = 0; i < n; i += 3){ const t = D[i * 3] + D[i * 3 + 1] + D[i * 3 + 2]; if (t >= top) for (let c = 0; c < 3; c++) q[c].push(D[i * 3 + c] * 3 / t); }
  const p = q.map(v => v.sort((a, b) => a - b)[v.length >> 1]), m = new cv.Mat(h, w, cv.CV_8U), M = m.data; for (let i = 0; i < n; i++){ const t = Math.max(24, D[i * 3] + D[i * 3 + 1] + D[i * 3 + 2]); let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(D[i * 3 + c] * 3 / t - p[c])); M[i] = d > 0.17 ? 255 : 0; }
  const e = z => cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(z, z)); cv.morphologyEx(m, m, cv.MORPH_OPEN, e(5)); cv.morphologyEx(m, m, cv.MORPH_CLOSE, e(13)); const lb = new cv.Mat(), st = new cv.Mat(), ce = new cv.Mat(), k = cv.connectedComponentsWithStats(m, lb, st, ce, 8, cv.CV_32S), S = st.data32S, L = lb.data32S; let all = 0; const ok = new Uint8Array(k); for (let j = 1; j < k; j++){ const x = S[j * 5], y = S[j * 5 + 1], a = S[j * 5 + 2], b = S[j * 5 + 3], ar = S[j * 5 + 4]; ok[j] = x > 1 && y > 1 && x + a < w - 1 && y + b < h - 1 && ar > 160 && a > 9 && b > 9 && ar > a * b * 0.45; if (ok[j]) all += ar; }
  free(st, ce); if (!all || all > n * 0.6){ free(m, lb); return null; } for (let i = 0; i < n; i++) M[i] = ok[L[i]] ? 255 : 0; lb.delete();
  { const V = new Uint8Array(n), run = (a, da, b, db, na, nb) => { for (let i = 0; i < na; i++){ let f = 0; for (let j = 0, x = a + i * da + b; j < nb; j++, x += db){ if (M[x]) f = 1; else if (f) V[x]++; } } }; run(0, w, 0, 1, h, w); run(0, w, w - 1, -1, h, w); run(0, 1, 0, w, w, h); run(0, 1, (h - 1) * w, -w, w, h); for (let i = 0; i < n; i++) if (V[i] >= 3) M[i] = 255; } // grey parts inside a picture belong to it
  return m;
}
const picAt = (W, H) => { if (!pic) return null; const o = new cv.Mat(); cv.resize(pic, o, new cv.Size(W, H), 0, 0, cv.INTER_LINEAR); const u = new Uint8Array(o.data); o.delete(); return u; };
function light(rgb){ if (pic){ pic.delete(); pic = null; } // colour of the bare paper everywhere (illumination map)
  const f = Math.max(1, Math.max(rgb.cols, rgb.rows) / 420), w = Math.max(8, Math.round(rgb.cols / f)), h = Math.max(8, Math.round(rgb.rows / f)), s = new cv.Mat(); cv.resize(rgb, s, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
  pic = pictures(s);
  const k = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(21, 21)); cv.dilate(s, s, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))); cv.morphologyEx(s, s, cv.MORPH_CLOSE, k); cv.medianBlur(s, s, 7);
  const v = []; for (let i = 0; i < s.data.length; i += 3 * 7) v.push((s.data[i] + s.data[i + 1] + s.data[i + 2]) / 3); v.sort((a, b) => a - b); const fl = v[Math.floor(v.length * 0.85)] * 0.5; // large dark pictures are content, not shade
  for (let i = 0; i < s.data.length; i += 3){ const l = (s.data[i] + s.data[i + 1] + s.data[i + 2]) / 3; if (l < fl){ const g = fl / Math.max(l, 1); for (let c = 0; c < 3; c++) s.data[i + c] = Math.min(255, s.data[i + c] * Math.min(g, 3)); } }
  if (pic){ // under a picture the paper is as bright as around it
    const wide = new cv.Mat(); cv.dilate(pic, wide, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(11, 11))); const n = w * h, D = s.data, M = wide.data, acc = new Float32Array(n * 3), got = new Uint8Array(n); let left = 0; for (let i = 0; i < n; i++) if (!M[i]){ got[i] = 1; for (let c = 0; c < 3; c++) acc[i * 3 + c] = D[i * 3 + c]; } else left++;
    const f32 = new cv.Mat(h, w, cv.CV_32FC4), F = f32.data32F, bl = new cv.Mat(); for (let sz = 31; left && sz < 900; sz = sz * 2 + 1){ for (let i = 0; i < n; i++){ F[i * 4 + 3] = got[i] ? 1 : 0; for (let c = 0; c < 3; c++) F[i * 4 + c] = got[i] ? acc[i * 3 + c] : 0; } cv.blur(f32, bl, new cv.Size(sz, sz)); const B = bl.data32F; for (let i = 0; i < n; i++) if (!got[i] && B[i * 4 + 3] > 0.04){ for (let c = 0; c < 3; c++) acc[i * 3 + c] = B[i * 4 + c] / B[i * 4 + 3]; got[i] = 2; left--; } }
    for (let i = 0; i < n; i++) if (got[i] === 2) for (let c = 0; c < 3; c++) D[i * 3 + c] = acc[i * 3 + c]; free(f32, bl, wide);
  }
  cv.GaussianBlur(s, s, new cv.Size(15, 15), 0); const o = new cv.Mat(); cv.resize(s, o, new cv.Size(rgb.cols, rgb.rows), 0, 0, cv.INTER_LINEAR); free(s, k); return o;
}
function render(img, filter = 'enhance', adj = {}, keepEdges){
  const n = img.width * img.height, W = img.width, H = img.height, c = (adj.contrast || 0) / 100, b = (adj.bright || 0) / 100, det = (adj.detail || 0) / 100;
  const src = T.toMat(img), rgb = new cv.Mat(); cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB); src.delete(); let out = rgb;
  if (filter !== 'original'){
    const bg = light(rgb), R = rgb.data, B = bg.data, nm = new cv.Mat(H, W, cv.CV_8UC3), M = nm.data; for (let i = 0; i < n * 3; i++){ const v = R[i] * 246 / (B[i] + 1); M[i] = v > 255 ? 255 : v; }
    free(rgb, bg);
    if (!keepEdges){ const s2 = new cv.Mat(); const om = (() => { try { return T.outsideMask(nm); } catch (e) { return null; } })(); if (om){ nm.setTo(new cv.Scalar(255, 255, 255, 255), om); om.delete(); } s2.delete(); }
    if (filter !== 'shadow'){
      const pm = picAt(W, H), raw = pm && new Uint8Array(nm.data); const g = new cv.Mat(), bl = new cv.Mat(), sg = Math.max(0.9, W / 1400); cv.cvtColor(nm, g, cv.COLOR_RGB2GRAY); cv.GaussianBlur(g, bl, new cv.Size(0, 0), sg); const am = (filter === 'lighten' ? 0.4 : 0.9) + det * 0.9; cv.addWeighted(g, 1 + am, bl, -am, 0, g);
      const f = Math.max(1, W / 500), s = new cv.Mat(), lb = new cv.Mat(); cv.resize(bl, s, new cv.Size(Math.round(W / f), Math.round(H / f)), 0, 0, cv.INTER_AREA); cv.erode(s, s, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(17, 17))); cv.GaussianBlur(s, s, new cv.Size(17, 17), 0); cv.resize(s, lb, new cv.Size(W, H), 0, 0, cv.INTER_LINEAR);
      const G = g.data, L = lb.data, P = nm.data, hi = 222 - c * 26 - b * 40, gm = { lighten: 0.85, enhance: 1.3, eco: 0.8, gray: 1.15, bw: 1, invert: 1.2 }[filter] * (1 + c * 0.4 - b * 0.45), depth = { lighten: 0.25, enhance: 0.72, eco: 0.3, gray: 0.6, bw: 0.75, invert: 0.72 }[filter];
      const lut = new Uint8Array(1025); for (let i = 0; i <= 1024; i++){ let v = i / 1024; v = v * v * (3 - 2 * v) * 0.55 + v * 0.45; v = Math.pow(v, gm); if (filter === 'bw') v = clamp((v - 0.42) * 5 + 0.5, 0, 1); if (filter === 'eco') v = 0.36 + 0.64 * v; lut[i] = Math.round(v * 255); }
      const mono = filter === 'bw' || filter === 'gray' || filter === 'eco' || filter === 'invert';
      for (let i = 0, j = 0; i < n; i++, j += 3){
        const lo = clamp((L[i] - 18) * depth, 8, 128); const wh = hi - 15 + clamp((236 - L[i]) / 90, 0, 1) * 17; let t = (G[i] - lo) / (wh - lo); t = t < 0 ? 0 : t > 1 ? 1 : t; const v = lut[(t * 1024) | 0];
        if (mono){ P[j] = P[j + 1] = P[j + 2] = filter === 'invert' ? 255 - v : v; continue; }
        const r0 = P[j], g0 = P[j + 1], b0 = P[j + 2], y = (r0 * 77 + g0 * 150 + b0 * 29) >> 8, ch = Math.max(r0, g0, b0) - Math.min(r0, g0, b0), sat = ch < 14 ? 0 : ch < 34 ? (ch - 14) / 20 * 1.35 : 1.35; // paper and black ink go neutral, real colour gets stronger
        const base = sat ? Math.max(v, Math.min(y, v + 60) * 0.9) : v; for (let q = 0; q < 3; q++){ const z = base + (P[j + q] - y) * sat; P[j + q] = z < 0 ? 0 : z > 255 ? 255 : z; }
      }
      if (pm) for (let i = 0, j = 0; i < n; i++, j += 3) if (pm[i]){ const a = pm[i] / 255, y = (raw[j] * 77 + raw[j + 1] * 150 + raw[j + 2] * 29) >> 8; for (let q = 0; q < 3; q++){ let v = mono ? y : raw[j + q]; if (filter === 'invert') v = 255 - v; if (filter === 'eco') v = 92 + v * 0.64; P[j + q] += (v - P[j + q]) * a; } }
      free(g, bl, s, lb);
      if (filter === 'bw') despeckle(nm); if (!keepEdges && filter !== 'invert') T.cleanEdges(nm);
    } else tone(nm, c, b, det);
    out = nm;
  } else if (c || b || det) tone(rgb, c, b, det);
  const o = new cv.Mat(); cv.cvtColor(out, o, cv.COLOR_RGB2RGBA); const r = T.matToImageData(o); free(o, out); return r;
}
function tone(m, c, b, det){ if (det){ const s = new cv.Mat(); cv.GaussianBlur(m, s, new cv.Size(0, 0), 1.4); cv.addWeighted(m, 1 + det, s, -det, 0, m); s.delete(); } m.convertTo(m, -1, 1 + c * 0.7, b * 80 - c * 70); }
function despeckle(m){
  const g = new cv.Mat(); cv.cvtColor(m, g, cv.COLOR_RGB2GRAY); cv.threshold(g, g, 150, 255, cv.THRESH_BINARY_INV); const l = new cv.Mat(), s = new cv.Mat(), e = new cv.Mat(), n = cv.connectedComponentsWithStats(g, l, s, e, 8, cv.CV_32S), min = Math.max(4, (m.cols / 520) ** 2), kill = new Uint8Array(n);
  for (let i = 1; i < n; i++) if (s.data32S[i * 5 + 4] < min) kill[i] = 1; const D = m.data, L = l.data32S; for (let i = 0; i < L.length; i++) if (kill[L[i]]) D[i * 3] = D[i * 3 + 1] = D[i * 3 + 2] = 255; free(g, l, s, e);
}

/* ---- ink maps: the page redrawn as clean print and clean pen, twice as fine as the model's input ---- */
async function inkMaps(img){
  const s = await loadHw(), W = img.width, H = img.height, k = Math.min(1.7, 1000 / Math.min(W, H)), w = Math.max(64, Math.round(W * k / 32) * 32), h = Math.max(64, Math.round(H * k / 32) * 32), src = T.toMat(img), sm = new cv.Mat(); cv.resize(src, sm, new cv.Size(w, h), 0, 0, k < 1 ? cv.INTER_AREA : cv.INTER_CUBIC); src.delete();
  const n = w * h, d = sm.data, x = new Float32Array(3 * n); for (let i = 0; i < n; i++){ x[i] = d[i * 4] / 255; x[n + i] = d[i * 4 + 1] / 255; x[2 * n + i] = d[i * 4 + 2] / 255; } sm.delete();
  const o = await s.run({ input: new ort.Tensor('float32', x, [1, 3, h, w]) }), l = o[Object.keys(o)[0]].data, N = 4 * n, sg = v => v <= -8 ? 0 : v >= 8 ? 255 : 255 / (1 + Math.exp(-v)), pen = new Uint8Array(N), pr = new Uint8Array(N); for (let i = 0; i < N; i++){ pen[i] = sg(l[i]); pr[i] = sg(l[N + i]); }
  return { w: 2 * w, h: 2 * h, pen, pr };
}
const packInk = async m => { const n = m.w * m.h, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = (m.pr[i] & 240) | (m.pen[i] >> 4); return new Blob([new Uint16Array([m.w, m.h]), new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())]); };
const openInk = async b => { const u = await b.arrayBuffer(), [w, h] = new Uint16Array(u, 0, 2), a = new Uint8Array(await new Response(new Blob([new Uint8Array(u, 4)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), n = w * h, pen = new Uint8Array(n), pr = new Uint8Array(n); for (let i = 0; i < n; i++){ pr[i] = (a[i] >> 4) * 17; pen[i] = (a[i] & 15) * 17; } return { w, h, pen, pr }; };
/** touch-up strokes: 1 = wipe, 2 = bring back */
function strokeMap(strokes, W, H){
  const L = cv.Mat.zeros(H, W, cv.CV_8U); for (const s of strokes || []){ const v = s.m === 'r' ? 2 : 1, p = cv.matFromArray(s.p.length, 1, cv.CV_32SC2, s.p.flatMap(([x, y]) => [Math.round(x * W), Math.round(y * H)])), l = new cv.MatVector(); l.push_back(p); cv.polylines(L, l, false, new cv.Scalar(v), Math.max(1, Math.round(s.w * W)), cv.LINE_8); if (s.p.length === 1) cv.circle(L, new cv.Point(Math.round(s.p[0][0] * W), Math.round(s.p[0][1] * H)), Math.max(1, Math.round(s.w * W / 2)), new cv.Scalar(v), -1); free(p, l); } return L;
}
function compose(img, maps, a){
  const filter = a.filter || 'enhance', adj = a.adj || {}, small = Math.min(1, (a.max || 1e9) / Math.max(maps.w, maps.h)), W = Math.round(maps.w * small), H = Math.round(maps.h * small), n = W * H, one = u => { const m = new cv.Mat(maps.h, maps.w, cv.CV_8U); m.data.set(u); if (small === 1) return m; const o = new cv.Mat(); cv.resize(m, o, new cv.Size(W, H), 0, 0, cv.INTER_AREA); m.delete(); return o; };
  const pen = one(maps.pen), pr = one(maps.pr), st = strokeMap(a.strokes, W, H), src = T.toMat(img), big = new cv.Mat(); cv.resize(src, big, new cv.Size(W, H), 0, 0, W < img.width ? cv.INTER_AREA : cv.INTER_CUBIC); src.delete(); const Pn = pen.data, Pr = pr.data, S = st.data, fl = filter === 'original' || filter === 'shadow';
  if (fl || a.wipe){ // take the pen off the photo itself
    const m = new cv.Mat(H, W, cv.CV_8U), M = m.data; let any = false; for (let i = 0; i < n; i++){ const w = S[i] === 1 || S[i] !== 2 && a.wipe && Pn[i] > 70 && Pr[i] < 110; M[i] = w ? 255 : 0; if (w) any = true; }
    if (any){ cv.dilate(m, m, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(7, 7))); for (let i = 0; i < n; i++) if (S[i] === 2 || S[i] !== 1 && Pr[i] > 110) M[i] = 0; const rgb = new cv.Mat(); cv.cvtColor(big, rgb, cv.COLOR_RGBA2RGB); const bg = light(rgb), D = big.data, B = bg.data, pm = picAt(W, H); for (let i = 0; i < n; i++) if (M[i] && !(pm && pm[i] > 127 && S[i] !== 1)) for (let c = 0; c < 3; c++) D[i * 4 + c] = B[i * 3 + c]; free(rgb, bg); } m.delete();
  }
  const old = render(T.matToImageData(big), filter, adj, a.exact); big.delete(); if (fl){ free(pen, pr, st); return old; }
  const c = (adj.contrast || 0) / 100, b = (adj.bright || 0) / 100, det = (adj.detail || 0) / 100, inv = filter === 'invert', mono = filter === 'bw' || filter === 'gray' || filter === 'eco' || inv, D = old.data, ink = new Uint8Array(n);
  // the maps say where print may be (nothing else gets drawn); the photo itself supplies the fine shape of each stroke
  let lo = 0.16 + b * 0.12, hi = 0.46 - c * 0.12 + b * 0.14, fill = 0.42 + c * 0.25 + det * 0.1 - b * 0.15; if (hi < lo + 0.08) hi = lo + 0.08; const lut = new Uint8Array(256), base0 = filter === 'lighten' ? 38 : filter === 'eco' ? 95 : filter === 'gray' ? 24 : filter === 'bw' ? 0 : 12; for (let i = 0; i < 256; i++) lut[i] = 255 * clamp((i / 255 - lo) / (hi - lo), 0, 1);
  if (inv) for (let i = 0; i < n * 4; i++) if ((i & 3) !== 3) D[i] = 255 - D[i];
  const pm = picAt(W, H);
  // dark lines that neither map claims (drawings, shading) stay as they are, away from the pen
  const nr = new cv.Mat(H, W, cv.CV_8U), Nr = nr.data; for (let i = 0; i < n; i++) Nr[i] = a.wipe && Pn[i] > 45 ? 255 : 0; if (a.wipe) cv.dilate(nr, nr, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(9, 9)));
  const kk = 255 / (255 - base0); for (let i = 0, j = 0; i < n; i++, j += 4){ if (S[i] === 1 || pm && pm[i] > 127){ ink[i] = 0; continue; } const m = S[i] === 2 || !a.wipe ? Math.max(Pn[i], Pr[i]) : Pr[i]; let g = lut[m], v = (255 - Math.min(D[j], D[j + 1], D[j + 2])) * kk; if (g < 255 && !Nr[i] && v > 90) g = Math.max(g, (v - 90) * 3); if (g <= 0){ ink[i] = 0; continue; } const f = m > 150 ? fill * (m - 60) / 195 * 255 * Math.min(1, v / 45) : 0; if (v < f) v = f; if (v > 255) v = 255; ink[i] = v < g ? v : g; }
  if (a.wipe){ // crumbs of an erased stroke: small and never clearly print
    const m = new cv.Mat(H, W, cv.CV_8U), lb = new cv.Mat(), stt = new cv.Mat(), ce = new cv.Mat(), M = m.data; for (let i = 0; i < n; i++) M[i] = ink[i] > 40 ? 255 : 0; const k = cv.connectedComponentsWithStats(m, lb, stt, ce, 8, cv.CV_32S), top = new Uint8Array(k), dk = new Uint8Array(k), L = lb.data32S, A = stt.data32S, big = Math.round(W * W / 1.1e4); for (let i = 0; i < n; i++) if (Pr[i] > top[L[i]] || S[i] === 2) top[L[i]] = S[i] === 2 ? 255 : Pr[i]; top[0] = 0; for (let i = 0; i < n; i++) if (ink[i] > dk[L[i]]) dk[L[i]] = ink[i];
    for (let i = 0; i < n; i++){ const j = L[i]; if (j && top[j] < (A[j * 5 + 4] < big ? 190 : A[j * 5 + 4] < big * 3 ? 120 : 0) || j && A[j * 5 + 4] < big * 1.5 && dk[j] < 150 && S[i] !== 2) ink[i] = 0; else if (!j && ink[i] && S[i] !== 2 && Pr[i] < 90){ const near = L[i - 1] || L[i + 1] || L[i - W] || L[i + W]; if (!near || top[near] < 190 && A[near * 5 + 4] < big) ink[i] = 0; } } free(m, lb, stt, ce);
  }
  if (filter === 'bw') for (let i = 0; i < n; i++) ink[i] = 255 * clamp((ink[i] / 255 - 0.42) * 6 + 0.5, 0, 1);
  // grey fills, pictures and colour areas are not ink: find them coarsely and keep them underneath
  const f = 8, w = Math.ceil(W / f), h = Math.ceil(H / f), g = new cv.Mat(h, w, cv.CV_8U), im = new cv.Mat(H, W, cv.CV_8U), id = new cv.Mat(); im.data.set(ink); for (let i = 0; i < n; i++) if (Pn[i] > 60 && im.data[i] < Pn[i]) im.data[i] = 255; cv.dilate(im, id, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(9, 9)));
  { const s = new Float32Array(w * h), k = new Uint16Array(w * h), I = id.data; for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (I[i] < 40){ const j = (y >> 3) * w + (x >> 3); s[j] += 255 - Math.min(D[i * 4], D[i * 4 + 1], D[i * 4 + 2]); k[j]++; } for (let j = 0; j < w * h; j++) g.data[j] = k[j] > 8 ? Math.min(255, s[j] / k[j]) : 0; }
  const med = new cv.Mat(), Zb = new cv.Mat(); cv.medianBlur(g, med, 5); cv.morphologyEx(med, med, cv.MORPH_CLOSE, cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9))); for (let j = 0; j < w * h; j++) med.data[j] = clamp((med.data[j] - 14) * 12, 0, 255); cv.GaussianBlur(med, med, new cv.Size(5, 5), 0); cv.resize(med, Zb, new cv.Size(w * f, h * f), 0, 0, cv.INTER_LINEAR);
  // ink colour: the darkest nearby shade, so a red pen stays red without pale edges
  const om = T.toMat(old), mn = new cv.Mat(); cv.erode(om, mn, cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))); const N = mn.data, Z = Zb.data, zw = w * f, base = filter === 'lighten' ? 38 : filter === 'eco' ? 95 : filter === 'gray' ? 24 : filter === 'bw' ? 0 : 12, o = new ImageData(W, H), O = o.data;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++){ const j = i * 4, t = ink[i] / 255, z = pm && pm[i] > 127 ? 1 : Z[y * zw + x] / 255, ch = mono ? 0 : Math.max(N[j], N[j + 1], N[j + 2]) - Math.min(N[j], N[j + 1], N[j + 2]), cs = clamp((ch - 26) / 34, 0, 1); for (let q = 0; q < 3; q++){ const col = base + (Math.min(N[j + q], 235) - base) * cs, v = 255 - t * (255 - col), r = z ? v + (Math.min(v, D[j + q]) - v) * z : v; O[j + q] = inv ? 255 - r : r; } O[j + 3] = 255; }
  free(nr, pen, pr, st, g, im, id, med, Zb, om, mn); if (!a.exact && !inv){ const m = T.toMat(o), r3 = new cv.Mat(); cv.cvtColor(m, r3, cv.COLOR_RGBA2RGB); T.cleanEdges(r3); cv.cvtColor(r3, m, cv.COLOR_RGB2RGBA); const r = T.matToImageData(m); free(m, r3); return r; } return o;
}

let last = {}; // the page being worked on stays ready, so changing a filter is quick
const OPS = {
  /** touch-ups after handwriting removal: strokes painted 'e' become paper, strokes painted 'r' bring the original back */
  fix: async a => {
    const img = await decode(a.base), W = img.width, H = img.height, b = T.toMat(img), L = strokeMap(a.strokes, W, H); let f = null;
    if (a.strokes.some(s => s.m === 'r')){ const o = T.toMat(straighten(await decode(a.src), a.quad, { exact: a.exact, up: a.up })); f = new cv.Mat(); cv.resize(o, f, new cv.Size(W, H), 0, 0, cv.INTER_LINEAR); o.delete(); }
    const rgb = new cv.Mat(); cv.cvtColor(b, rgb, cv.COLOR_RGBA2RGB); const bg = light(rgb), D = b.data, B = bg.data, M = L.data, F = f && f.data; for (let i = 0; i < W * H; i++){ if (M[i] === 1) for (let c = 0; c < 3; c++) D[i * 4 + c] = B[i * 3 + c]; else if (M[i] === 2) for (let c = 0; c < 3; c++) D[i * 4 + c] = F[i * 4 + c]; }
    const r = T.matToImageData(b); free(b, L, rgb, bg, f); return encode(r, 0.94); },
  upvote: async a => { const img = await decode(a.blob); lastUp = null; const up = await upright(img, a.quad || (await detect(img)).quad); return { up, v: lastUp }; },
  bend: async a => { lastBend = null; const im = straighten(await decode(a.src), a.quad, { flat: a.flat }), before = lastBend && { ...lastBend, c: 0 }; const m = T.toMat(im), s = new cv.Mat(); cv.resize(m, s, new cv.Size(900, Math.round(im.height * 900 / im.width)), 0, 0, cv.INTER_AREA); const f = Flatten.bend(cv, s); free(m, s); return { before, after: f && { ...f, c: 0 }, img: await encode(im, 0.9) }; },
  ping: async () => { await loadPaper(); return true; },
  track: async a => detect(a.img, true),
  detect: async a => { const img = await decode(a.blob), det = await detect(img); let up = 0; if (det && a.up !== false) try { up = await upright(img, det.quad); } catch (e) { console.warn('upright', e.message); } return { w: img.width, h: img.height, det, up }; },
  gutter: async a => { const img = await decode(a.blob); return T.gutter(img, a.quad); },
  /** photo + outline (or an already straight base picture) → finished page, base picture and thumbnail */
  page: async a => {
    const hit = a.key && last.key === a.key; let img = hit ? last.img : await decode(a.base || a.src); if (!hit && !a.base) img = straighten(img, a.quad, { exact: a.exact, up: a.up }); if (!hit) last = { key: a.key, img }; let ink = null, r;
    if (a.ink || a.makeInk){ const m = hit && last.ink || (a.ink ? await openInk(a.ink) : await inkMaps(img)); last.ink = m; if (!a.ink) ink = await packInk(m); r = compose(img, m, a); } else r = render(img, a.filter, a.adj, a.exact);
    return { ink, out: await encode(r, 0.9, a.rot || 0), thumb: await encode(r, 0.8, a.rot || 0, 420), w: a.rot % 2 ? r.height : r.width, h: a.rot % 2 ? r.width : r.height };
  },
  flat: async a => encode(straighten(await decode(a.src), a.quad, { exact: a.exact, max: a.max, up: a.up }), a.q || 0.92),
  looks: async a => { let img = await decode(a.base || a.src, a.base ? 700 : MAXSIDE); if (!a.base) img = straighten(img, a.quad, { max: 700, exact: a.exact, up: a.up }); const o = {}, m = a.ink ? await openInk(a.ink) : null; for (const f of a.filters) o[f] = await encode(m ? compose(img, m, { filter: f, exact: a.exact, wipe: a.wipe, strokes: a.strokes, max: 700 }) : render(img, f, {}, a.exact), 0.8, a.rot || 0, 260); return o; },
  erase: async a => { let img = a.base ? await decode(a.base) : straighten(await decode(a.src), a.quad, { up: a.up }); return encode(compose(img, await inkMaps(img), { filter: a.filter || 'enhance', wipe: true, exact: !!a.base }), 0.93); },
};
self.onmessage = e => { const { id, op, args } = e.data; gate = gate.then(async () => { try { await ready; self.postMessage({ id, ok: 1, res: await OPS[op](args || {}) }); } catch (err){ let m = String(err && err.message || err); if (typeof err === 'number') try { m = cv.exceptionFromPtr(err).msg; } catch (z) {} self.postMessage({ id, err: m }); } }); };
