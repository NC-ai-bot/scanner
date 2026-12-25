/* 壓平：紙張捲曲時，字行會彎。找出每一行字的走向，算出整頁的彎曲量，再拉平 */
(function(root){
'use strict';
const solve = (A, b) => { const n = b.length; for (let i = 0; i < n; i++){ let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; if (Math.abs(A[i][i]) < 1e-12) return null; for (let r = i + 1; r < n; r++){ const f = A[r][i] / A[i][i]; if (!f) continue; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } const x = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--){ let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x; };
const NU = 4, NV = 3; // powers of x (1..4) times powers of y (0..2)
function basis(u, v){ const o = []; let p = u; for (let i = 0; i < NU; i++, p *= u){ let q = 1; for (let j = 0; j < NV; j++, q *= v) o.push(p * q); } return o; }
/** centre points of every line of text or rule in a straightened page (RGBA cv.Mat, about 900 wide) */
function lines(cv, m){
  const W = m.cols, H = m.rows, g = new cv.Mat(), bg = new cv.Mat(), t = new cv.Mat(); cv.cvtColor(m, g, cv.COLOR_RGBA2GRAY); cv.morphologyEx(g, bg, cv.MORPH_CLOSE, cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(19, 19))); cv.subtract(bg, g, t);
  const G = t.data, B = bg.data, ink = new cv.Mat(H, W, cv.CV_8U); for (let i = 0; i < W * H; i++) ink.data[i] = G[i] > 0.2 * B[i] + 6 ? 255 : 0;
  const lab = new cv.Mat(), st = new cv.Mat(), ce = new cv.Mat(); let n = cv.connectedComponentsWithStats(ink, lab, st, ce, 8, cv.CV_32S); const kill = new Uint8Array(n), hs = [];
  for (let i = 1; i < n; i++){ const w = st.data32S[i * 5 + 2], h = st.data32S[i * 5 + 3], a = st.data32S[i * 5 + 4]; if (a > 12 && h > 6 && h < 40 && w < 60) hs.push(h); if (a < 5 || h > 34 && !(w > h * 6) || h > w * 5 && h > 24) kill[i] = 1; }
  for (let i = 0, L = lab.data32S; i < L.length; i++) if (L[i] && kill[L[i]]) ink.data[i] = 0; hs.sort((a, b) => a - b); const ch = hs.length ? hs[Math.floor(hs.length * 0.6)] : 14;
  const j = new cv.Mat(); cv.morphologyEx(ink, j, cv.MORPH_CLOSE, cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(Math.round(ch * 1.5) | 1, 1))); cv.morphologyEx(j, j, cv.MORPH_OPEN, cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(Math.round(ch * 0.9) | 1, 1)));
  n = cv.connectedComponentsWithStats(j, lab, st, ce, 4, cv.CV_32S); const out = [], L = lab.data32S, I = ink.data, step = Math.max(8, Math.round(ch * 1.6));
  for (let i = 1; i < n; i++){
    const [x, y, w, h] = st.data32S.subarray(i * 5, i * 5 + 4); if (w < W * 0.1 || h > Math.max(ch * 2.6, w * 0.16)) continue; const pts = [];
    for (let X = x; X + step <= x + w; X += step){ let s = 0, sy = 0, lo = 1e9, hi = -1; for (let yy = y; yy < y + h; yy++) for (let xx = X; xx < X + step; xx++) if (L[yy * W + xx] === i && I[yy * W + xx]){ s++; sy += yy; if (yy < lo) lo = yy; if (yy > hi) hi = yy; } if (s > 4 && hi - lo < ch * 2) pts.push({ x: X + step / 2, y: hi - lo > ch * 0.6 ? (sy / s + (lo + hi) / 2) / 2 : sy / s }); }
    if (pts.length >= 5) out.push(pts);
  }
  [g, bg, t, ink, lab, st, ce, j].forEach(a => a.delete()); return { lines: out, ch };
}
/** → { c, before, after, W, H } with c = bend coefficients in pixels of m, or null when the page is flat or unsure */
function bend(cv, m){
  const { lines: ls, ch } = lines(cv, m), W = m.cols, H = m.rows; if (ls.length < 6) return null; const span = ls.map(l => l.reduce((s, p) => s + p.y, 0) / l.length); if (Math.max(...span) - Math.min(...span) < H * 0.35) return null;
  const K = NU * NV, R = ls.map(l => l.map(p => ({ f: basis(p.x / W * 2 - 1, p.y / H * 2 - 1), y: p.y, w: 1, x: p.x }))); let c = new Array(K).fill(0), after = 0, before = 0;
  for (let it = 0; it < 14; it++){
    const A = Array.from({ length: K }, () => new Array(K).fill(0)), b = new Array(K).fill(0); let nw = 0;
    for (const l of R){ let s = 0, my = 0; const mf = new Array(K).fill(0); for (const p of l){ s += p.w; my += p.w * p.y; for (let k = 0; k < K; k++) mf[k] += p.w * p.f[k]; } if (s < 2) continue; my /= s; for (let k = 0; k < K; k++) mf[k] /= s; for (const p of l){ nw += p.w; const dy = p.y - my; for (let k = 0; k < K; k++){ const fk = p.f[k] - mf[k]; b[k] += p.w * fk * dy; for (let q = 0; q <= k; q++) A[k][q] += p.w * fk * (p.f[q] - mf[q]); } } }
    for (let k = 0; k < K; k++){ for (let q = 0; q < k; q++) A[q][k] = A[k][q]; A[k][k] += nw * 0.0012 * (1 + Math.floor(k / NV) + (k % NV)); } const z = solve(A, b); if (!z) return null; c = z; const E = [];
    for (const l of R){ const e = l.map(p => p.y - p.f.reduce((s, f, k) => s + f * c[k], 0)), so = e.slice().sort((a, q) => a - q), md = so[so.length >> 1]; l.forEach((p, i) => { p.e = Math.abs(e[i] - md); E.push(p.e); }); } E.sort((a, q) => a - q); const sc = Math.max(0.5, E[E.length >> 1] * 2.5); for (const l of R) for (const p of l) p.w = 1 / (1 + (p.e / sc) ** 2); after = E[Math.floor(E.length * 0.6)];
  }
  const E0 = []; for (const l of ls){ const so = l.map(p => p.y).sort((a, q) => a - q), md = so[so.length >> 1]; l.forEach(p => E0.push(Math.abs(p.y - md))); } E0.sort((a, q) => a - q); before = E0[Math.floor(E0.length * 0.6)];
  let mx = 0; for (let v = -1; v <= 1; v += 0.25) for (let u = -1; u <= 1; u += 0.125) mx = Math.max(mx, Math.abs(basis(u, v).reduce((s, f, k) => s + f * c[k], 0)));
  return { c, before, after, max: mx, W, H, n: ls.length, ch };
}
/** x coefficients of one output row: shift(u) = a1 u + a2 u² + … */
const rowCoef = (c, v) => { const o = []; for (let i = 0; i < NU; i++){ let s = 0, q = 1; for (let j = 0; j < NV; j++, q *= v) s += c[i * NV + j] * q; o.push(s); } return o; };
root.Flatten = { bend, rowCoef, lines };
})(typeof self !== 'undefined' ? self : this);
