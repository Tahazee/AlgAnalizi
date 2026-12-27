/* Real search engine that runs in the browser.
   - Data: pictures become 8x8 colour thumbnails -> 192 numbers, scaled to unit length.
   - Brute force: check every item.
   - HNSW: layered graph (greedy walk + beam search), full-size vectors are kept.
   - IVF-PQ: k-means boxes + product-quantised 16-byte codes, searched with lookup tables.
   Everything is measured with performance.now() and typed-array byte sizes. */

const DIM = 192;            // 8 x 8 pixels x 3 colours
const THUMB = 8;

/* ---------- seeded random numbers */
function rng(seed) { let a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- vectors */
function l2off(A, oa, B, ob, d) { let s = 0; for (let k = 0; k < d; k++) { const t = A[oa + k] - B[ob + k]; s += t * t; } return s; }
function l2q(A, oa, q, d) { let s = 0; for (let k = 0; k < d; k++) { const t = A[oa + k] - q[k]; s += t * t; } return s; }

/* raw 8x8x3 bytes -> unit-length float vector written into F at offset */
function writeUnit(raw, ro, F, fo) {
  let s = 0;
  for (let k = 0; k < DIM; k++) { const v = raw[ro + k] / 255 - 0.5; F[fo + k] = v; s += v * v; }
  const inv = 1 / Math.sqrt(s || 1);
  for (let k = 0; k < DIM; k++) F[fo + k] *= inv;
}

/* ---------- demo pictures: smooth random colour fields (no upload needed) */
function makeDemo(N, seed) {
  const R = rng(seed), raw = new Uint8Array(N * DIM), F = new Float32Array(N * DIM);
  for (let n = 0; n < N; n++) {
    const blobs = [];
    for (let b = 0; b < 3; b++) blobs.push({ x: R() * 8, y: R() * 8, r: 1.5 + R() * 4, c: [R() * 255, R() * 255, R() * 255] });
    for (let y = 0; y < THUMB; y++) for (let x = 0; x < THUMB; x++) {
      let wsum = 1e-9, r = 0, g = 0, b2 = 0;
      for (const b of blobs) {
        const w = Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.r * b.r));
        wsum += w; r += w * b.c[0]; g += w * b.c[1]; b2 += w * b.c[2];
      }
      const o = n * DIM + (y * THUMB + x) * 3;
      raw[o] = r / wsum; raw[o + 1] = g / wsum; raw[o + 2] = b2 / wsum;
    }
    writeUnit(raw, n * DIM, F, n * DIM);
  }
  return { N, F, raw, name: 'demo pictures' };
}

/* ---------- uploaded pictures: centre crop + random crops/flips to reach N items */
function thumbFromImage(img, sx, sy, ss, flip) {
  const c = thumbFromImage.c || (thumbFromImage.c = document.createElement('canvas'));
  c.width = THUMB; c.height = THUMB;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.save();
  if (flip) { g.translate(THUMB, 0); g.scale(-1, 1); }
  g.drawImage(img, sx, sy, ss, ss, 0, 0, THUMB, THUMB);
  g.restore();
  const px = g.getImageData(0, 0, THUMB, THUMB).data, out = new Uint8Array(DIM);
  for (let i = 0; i < THUMB * THUMB; i++) { out[i * 3] = px[i * 4]; out[i * 3 + 1] = px[i * 4 + 1]; out[i * 3 + 2] = px[i * 4 + 2]; }
  return out;
}
function makeFromImages(imgs, N, seed) {
  const R = rng(seed), raw = new Uint8Array(N * DIM), F = new Float32Array(N * DIM);
  for (let n = 0; n < N; n++) {
    const img = imgs[n % imgs.length], w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const full = Math.min(w, h);
    let t;
    if (n < imgs.length) t = thumbFromImage(img, (w - full) / 2, (h - full) / 2, full, false);
    else {
      const ss = full * (0.45 + 0.55 * R()), sx = R() * (w - ss), sy = R() * (h - ss);
      t = thumbFromImage(img, sx, sy, ss, R() < 0.5);
    }
    raw.set(t, n * DIM);
    writeUnit(raw, n * DIM, F, n * DIM);
  }
  return { N, F, raw, name: `${imgs.length} uploaded picture(s)` };
}
function queryFromImage(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, full = Math.min(w, h);
  const raw = thumbFromImage(img, (w - full) / 2, (h - full) / 2, full, false);
  const q = new Float32Array(DIM);
  writeUnit(raw, 0, q, 0);
  return { q, raw };
}

/* ---------- binary heaps (sign = 1 min-heap, -1 max-heap) */
class Heap {
  constructor(sign) { this.a = []; this.s = sign; }
  get size() { return this.a.length; }
  peekD() { return this.s * this.a[0].d; }
  peekI() { return this.a[0].i; }
  push(d, i) {
    const a = this.a; a.push({ d: this.s * d, i }); let k = a.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (a[p].d <= a[k].d) break; const t = a[p]; a[p] = a[k]; a[k] = t; k = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1; let m = k;
        if (l < a.length && a[l].d < a[m].d) m = l;
        if (r < a.length && a[r].d < a[m].d) m = r;
        if (m === k) break;
        const t = a[m]; a[m] = a[k]; a[k] = t; k = m;
      }
    }
    return { d: this.s * top.d, i: top.i };
  }
  items() { return this.a.map(x => ({ d: this.s * x.d, i: x.i })).sort((p, q) => p.d - q.d); }
}

/* ---------- exact search (the baseline: check every item) */
function bruteTopK(ds, q, k) {
  const h = new Heap(-1), F = ds.F, D = DIM;
  for (let i = 0; i < ds.N; i++) {
    const d = l2q(F, i * D, q, D);
    if (h.size < k) h.push(d, i);
    else if (d < h.peekD()) { h.pop(); h.push(d, i); }
  }
  return h.items().map(x => x.i);
}

/* ---------- HNSW: layered graph */
class HNSW {
  constructor(ds, M = 8, efC = 24) {
    this.F = ds.F; this.N = ds.N; this.D = DIM;
    this.M = M; this.M0 = 2 * M; this.efC = efC; this.mL = 1 / Math.log(M);
    this.level = new Uint8Array(this.N);
    this.n0 = new Int32Array(this.N * this.M0).fill(-1);
    this.c0 = new Uint8Array(this.N);
    this.up = new Array(this.N).fill(null);   // upper layers, plain arrays
    this.ep = -1; this.maxL = -1;
    this.vis = new Uint32Array(this.N); this.stamp = 1;
    this.dcount = 0;
    this.rnd = rng(99);
  }
  dn(a, b) { return l2off(this.F, a * this.D, b * this.D, this.D); }
  dq(qv, j) { this.dcount++; return l2q(this.F, j * this.D, qv, this.D); }
  nbrs(i, l) {
    if (l === 0) return this.n0.subarray(i * this.M0, i * this.M0 + this.c0[i]);
    return this.up[i][l - 1];
  }
  searchLayer(qv, eps, ef, l) {
    const st = ++this.stamp, cand = new Heap(1), res = new Heap(-1);
    for (const e of eps) { this.vis[e] = st; const d = this.dq(qv, e); cand.push(d, e); res.push(d, e); }
    while (cand.size) {
      const c = cand.pop();
      if (res.size >= ef && c.d > res.peekD()) break;
      for (const nb of this.nbrs(c.i, l)) {
        if (this.vis[nb] === st) continue;
        this.vis[nb] = st;
        const d = this.dq(qv, nb);
        if (res.size < ef || d < res.peekD()) {
          cand.push(d, nb); res.push(d, nb);
          if (res.size > ef) res.pop();
        }
      }
    }
    return res.items();
  }
  link(a, b, l, mmax) {
    if (l === 0) {
      const c = this.c0[a], base = a * this.M0;
      if (c < mmax) { this.n0[base + c] = b; this.c0[a] = c + 1; return; }
      const ids = Array.from(this.n0.subarray(base, base + c)); ids.push(b);
      const keep = ids.map(x => [this.dn(a, x), x]).sort((p, q) => p[0] - q[0]).slice(0, mmax);
      for (let k = 0; k < mmax; k++) this.n0[base + k] = keep[k] ? keep[k][1] : -1;
      this.c0[a] = keep.length; return;
    }
    const u = this.up[a][l - 1];
    if (u.length < mmax) { u.push(b); return; }
    const keep = u.concat([b]).map(x => [this.dn(a, x), x]).sort((p, q) => p[0] - q[0]).slice(0, mmax);
    this.up[a][l - 1] = keep.map(x => x[1]);
  }
  insert(i) {
    const qv = this.F.subarray(i * this.D, (i + 1) * this.D);
    const L = Math.min(12, Math.floor(-Math.log(this.rnd() + 1e-12) * this.mL));
    this.level[i] = L;
    if (L > 0) this.up[i] = Array.from({ length: L }, () => []);
    if (this.ep < 0) { this.ep = i; this.maxL = L; return; }
    let ep = [this.ep];
    for (let l = this.maxL; l > L; l--) ep = [this.searchLayer(qv, ep, 1, l)[0].i];
    for (let l = Math.min(L, this.maxL); l >= 0; l--) {
      const W = this.searchLayer(qv, ep, this.efC, l);
      const mmax = l === 0 ? this.M0 : this.M;
      for (const x of W.slice(0, this.M)) { this.link(i, x.i, l, mmax); this.link(x.i, i, l, mmax); }
      ep = W.map(x => x.i);
    }
    if (L > this.maxL) { this.maxL = L; this.ep = i; }
  }
  build() { const t = performance.now(); for (let i = 0; i < this.N; i++) this.insert(i); return performance.now() - t; }
  search(qv, k, ef) {
    this.dcount = 0;
    if (this.ep < 0) return [];
    let ep = [this.ep];
    for (let l = this.maxL; l > 0; l--) ep = [this.searchLayer(qv, ep, 1, l)[0].i];
    return this.searchLayer(qv, ep, Math.max(ef, k), 0).slice(0, k).map(x => x.i);
  }
  bytes() {
    let up = 0; for (const u of this.up) if (u) for (const l of u) up += l.length * 4;
    return this.F.byteLength + this.n0.byteLength + this.c0.byteLength + this.level.byteLength + up;
  }
}

/* ---------- k-means (used for box centres and PQ codebooks) */
function kmeans(X, n, d, k, iters, rnd) {
  const C = new Float32Array(k * d);
  for (let c = 0; c < k; c++) { const idx = Math.floor(rnd() * n); C.set(X.subarray(idx * d, (idx + 1) * d), c * d); }
  const asg = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) { const dd = l2off(X, i * d, C, c * d, d); if (dd < bd) { bd = dd; best = c; } }
      asg[i] = best;
    }
    const S = new Float64Array(k * d), cnt = new Int32Array(k);
    for (let i = 0; i < n; i++) { const c = asg[i]; cnt[c]++; for (let j = 0; j < d; j++) S[c * d + j] += X[i * d + j]; }
    for (let c = 0; c < k; c++) if (cnt[c]) for (let j = 0; j < d; j++) C[c * d + j] = S[c * d + j] / cnt[c];
  }
  return C;
}

/* ---------- IVF-PQ: boxes + 16-byte codes */
class IVFPQ {
  constructor(ds, nlist, m = 16, ksub = 64) {
    this.F = ds.F; this.N = ds.N; this.D = DIM;
    this.nlist = nlist; this.m = m; this.ksub = ksub; this.dsub = DIM / m;
    this.rnd = rng(7);
  }
  build() {
    const t = performance.now(), N = this.N, D = this.D, F = this.F, rnd = this.rnd;
    // 1) boxes: k-means on a sample, then assign every item to its nearest centre
    const ns = Math.min(N, 3000), S = new Float32Array(ns * D);
    for (let i = 0; i < ns; i++) { const j = Math.floor(rnd() * N); S.set(F.subarray(j * D, (j + 1) * D), i * D); }
    this.C = kmeans(S, ns, D, this.nlist, 6, rnd);
    const asg = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < this.nlist; c++) { const dd = l2off(F, i * D, this.C, c * D, D); if (dd < bd) { bd = dd; best = c; } }
      asg[i] = best;
    }
    const lists = Array.from({ length: this.nlist }, () => []);
    for (let i = 0; i < N; i++) lists[asg[i]].push(i);
    this.lists = lists.map(l => Int32Array.from(l));
    // 2) product quantiser: each piece of the item gets a 1-byte code
    const dsub = this.dsub, m = this.m, ks = this.ksub, nt = Math.min(N, 2000);
    this.books = new Float32Array(m * ks * dsub);
    this.codes = new Uint8Array(N * m);
    for (let s = 0; s < m; s++) {
      const P = new Float32Array(nt * dsub);
      for (let i = 0; i < nt; i++) { const j = Math.floor(rnd() * N); P.set(F.subarray(j * D + s * dsub, j * D + (s + 1) * dsub), i * dsub); }
      const B = kmeans(P, nt, dsub, ks, 4, rnd);
      this.books.set(B, s * ks * dsub);
      for (let i = 0; i < N; i++) {
        let best = 0, bd = Infinity;
        for (let c = 0; c < ks; c++) { const dd = l2off(F, i * D + s * dsub, B, c * dsub, dsub); if (dd < bd) { bd = dd; best = c; } }
        this.codes[i * m + s] = best;
      }
    }
    return performance.now() - t;
  }
  search(qv, k, nprobe) {
    const D = this.D, dsub = this.dsub, m = this.m, ks = this.ksub;
    this.dcount = 0;
    // pick the nearest boxes
    const cd = [];
    for (let c = 0; c < this.nlist; c++) { cd.push([l2q(this.C, c * D, qv, D), c]); this.dcount++; }
    cd.sort((a, b) => a[0] - b[0]);
    // lookup table: distance from each query piece to each code word
    const LUT = new Float32Array(m * ks);
    for (let s = 0; s < m; s++) for (let c = 0; c < ks; c++) {
      let sum = 0; const bo = (s * ks + c) * dsub;
      for (let j = 0; j < dsub; j++) { const t = qv[s * dsub + j] - this.books[bo + j]; sum += t * t; }
      LUT[s * ks + c] = sum;
    }
    const h = new Heap(-1);
    for (let p = 0; p < Math.min(nprobe, this.nlist); p++) {
      for (const id of this.lists[cd[p][1]]) {
        let d = 0; const co = id * m;
        for (let s = 0; s < m; s++) d += LUT[s * ks + this.codes[co + s]];
        this.dcount++;
        if (h.size < k) h.push(d, id);
        else if (d < h.peekD()) { h.pop(); h.push(d, id); }
      }
    }
    return h.items().map(x => x.i);
  }
  scanned(qv, nprobe) { let n = 0; const cd = []; for (let c = 0; c < this.nlist; c++) cd.push([l2q(this.C, c * this.D, qv, this.D), c]); cd.sort((a, b) => a[0] - b[0]); for (let p = 0; p < Math.min(nprobe, this.nlist); p++) n += this.lists[cd[p][1]].length; return n; }
  bytes() {
    let ids = 0; for (const l of this.lists) ids += l.byteLength;
    return this.codes.byteLength + ids + this.C.byteLength + this.books.byteLength;
  }
}

/* ---------- measuring helpers */
function timeIt(fn) { const t = performance.now(); const r = fn(); return { ms: performance.now() - t, r }; }
function recallAt(truth, got) { const s = new Set(truth); let h = 0; for (const x of got) if (s.has(x)) h++; return h / truth.length; }
function makeQueries(ds, count, seed) {
  const R = rng(seed), qs = [];
  for (let t = 0; t < count; t++) {
    const i = Math.floor(R() * ds.N), q = new Float32Array(DIM);
    let s = 0;
    for (let k = 0; k < DIM; k++) { const v = ds.F[i * DIM + k] + (R() - 0.5) * 0.25; q[k] = v; s += v * v; }
    const inv = 1 / Math.sqrt(s); for (let k = 0; k < DIM; k++) q[k] *= inv;
    qs.push(q);
  }
  return qs;
}
function thumbCanvas(raw, ro, px = 56) {
  const c = document.createElement('canvas'); c.width = THUMB; c.height = THUMB;
  const g = c.getContext('2d'), id = g.createImageData(THUMB, THUMB);
  for (let i = 0; i < THUMB * THUMB; i++) { id.data[i * 4] = raw[ro + i * 3]; id.data[i * 4 + 1] = raw[ro + i * 3 + 1]; id.data[i * 4 + 2] = raw[ro + i * 3 + 2]; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0);
  c.style.width = px + 'px'; c.style.height = px + 'px'; c.className = 'thumb';
  return c;
}
