// Search code for the comparison app: HNSW and IVF-PQ, plus exact search as the reference.
// Every picture is a vector (its embedding from an image model), scaled to unit length.
// The vector size D comes from the data itself (512 for CLIP).
// The search functions are generators: each yielded event is one visible step.

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const l2off = (A, oa, B, ob, d) => { let s = 0; for (let k = 0; k < d; k++) { const t = A[oa + k] - B[ob + k]; s += t * t; } return s; };
const l2q = (A, oa, q, d) => { let s = 0; for (let k = 0; k < d; k++) { const t = A[oa + k] - q[k]; s += t * t; } return s; };

/* scale a vector to unit length, in place */
export function unitize(v) {
  let s = 0; for (let k = 0; k < v.length; k++) s += v[k] * v[k];
  const inv = 1 / Math.sqrt(s || 1);
  for (let k = 0; k < v.length; k++) v[k] *= inv;
  return v;
}

/* ---------- heaps: sign 1 = min-heap, sign -1 = max-heap */
export class Heap {
  constructor(sign) { this.a = []; this.s = sign; }
  get size() { return this.a.length; }
  peekD() { return this.s * this.a[0].d; }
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

/* ---------- exact search: check every picture (used only to grade the answers) */
export function bruteTopK(ds, q, k) {
  const h = new Heap(-1), F = ds.F, D = ds.D;
  for (let i = 0; i < ds.N; i++) {
    const d = l2q(F, i * D, q, D);
    if (h.size < k) h.push(d, i);
    else if (d < h.peekD()) { h.pop(); h.push(d, i); }
  }
  return h.items().map(x => x.i);
}

/* ---------- HNSW: layered neighbour graph */
export class HNSW {
  constructor(ds, M = 8, efC = 24) {
    this.F = ds.F; this.N = ds.N; this.D = ds.D;
    this.M = M; this.M0 = 2 * M; this.efC = efC; this.mL = 1 / Math.log(M);
    this.n0 = new Int32Array(this.N * this.M0).fill(-1);
    this.c0 = new Uint8Array(this.N);
    this.up = new Array(this.N).fill(null);
    this.ep = -1; this.maxL = -1;
    this.vis = new Uint32Array(this.N); this.stamp = 1;
    this.rnd = rng(99);
  }
  dn(a, b) { return l2off(this.F, a * this.D, b * this.D, this.D); }
  dq(qv, j) { return l2q(this.F, j * this.D, qv, this.D); }
  nbrs(i, l) { return l === 0 ? this.n0.subarray(i * this.M0, i * this.M0 + this.c0[i]) : this.up[i][l - 1]; }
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
        if (res.size < ef || d < res.peekD()) { cand.push(d, nb); res.push(d, nb); if (res.size > ef) res.pop(); }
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
  /* generator: yields hop / visit / expand events; returns the k nearest ids */
  *searchGen(qv, k, ef, st) {
    if (this.ep < 0) return [];
    let ep = this.ep, epD = this.dq(qv, ep);
    st.ops++; yield { k: 'hop', n: ep, d: epD };
    // greedy descent through the upper layers
    for (let l = this.maxL; l > 0; l--) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const nb of this.nbrs(ep, l)) {
          const d = this.dq(qv, nb); st.ops++;
          yield { k: 'visit', n: nb, d };
          if (d < epD) { epD = d; ep = nb; moved = true; yield { k: 'hop', n: nb, d }; break; }
        }
      }
    }
    // beam search on the bottom layer
    const s0 = ++this.stamp, cand = new Heap(1), res = new Heap(-1);
    this.vis[ep] = s0; cand.push(epD, ep); res.push(epD, ep);
    while (cand.size) {
      const c = cand.pop();
      if (res.size >= ef && c.d > res.peekD()) break;
      yield { k: 'expand', n: c.i, d: c.d };
      for (const nb of this.nbrs(c.i, 0)) {
        if (this.vis[nb] === s0) continue;
        this.vis[nb] = s0;
        const d = this.dq(qv, nb); st.ops++;
        if (res.size < ef || d < res.peekD()) {
          cand.push(d, nb); res.push(d, nb); if (res.size > ef) res.pop();
          yield { k: 'visit', n: nb, d };
        }
      }
    }
    return res.items().slice(0, k).map(x => x.i);
  }
  bytes() {
    let up = 0; for (const u of this.up) if (u) for (const l of u) up += l.length * 4;
    return this.F.byteLength + this.n0.byteLength + this.c0.byteLength + up;
  }
}

/* ---------- k-means (box centres and PQ code books) */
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

/* ---------- IVF-PQ: boxes (k-means) + 16-byte product-quantised codes */
export class IVFPQ {
  constructor(ds, nlist, m = 16, ksub = 64) {
    this.F = ds.F; this.N = ds.N; this.D = ds.D;
    this.nlist = nlist; this.m = m; this.ksub = ksub; this.dsub = ds.D / m;
    this.rnd = rng(7);
  }
  build() {
    const t = performance.now(), N = this.N, D = this.D, F = this.F, rnd = this.rnd;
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
  /* generator: box checks, box opening, code scans; returns the k nearest ids */
  *searchGen(qv, k, nprobe, st) {
    const D = this.D, dsub = this.dsub, m = this.m, ks = this.ksub;
    const cd = [];
    for (let c = 0; c < this.nlist; c++) {
      const dd = l2q(this.C, c * D, qv, D);
      cd.push([dd, c]); st.ops++;
      yield { k: 'box', n: c, d: dd };
    }
    cd.sort((a, b) => a[0] - b[0]);
    const openPairs = cd.slice(0, Math.min(nprobe, this.nlist));
    for (const [dd, c] of openPairs) yield { k: 'open', n: c, d: dd };
    const LUT = new Float32Array(m * ks);
    for (let s = 0; s < m; s++) for (let c = 0; c < ks; c++) {
      let sum = 0; const bo = (s * ks + c) * dsub;
      for (let j = 0; j < dsub; j++) { const t = qv[s * dsub + j] - this.books[bo + j]; sum += t * t; }
      LUT[s * ks + c] = sum;
    }
    const h = new Heap(-1);
    for (const [, c] of openPairs) {
      for (const id of this.lists[c]) {
        let d = 0; const co = id * m;
        for (let s = 0; s < m; s++) d += LUT[s * ks + this.codes[co + s]];
        st.ops++;
        if (h.size < k) h.push(d, id);
        else if (d < h.peekD()) { h.pop(); h.push(d, id); }
        yield { k: 'scan', n: id, d };
      }
    }
    return h.items().map(x => x.i);
  }
  bytes() {
    let ids = 0; for (const l of this.lists) ids += l.byteLength;
    return this.codes.byteLength + ids + this.C.byteLength + this.books.byteLength;
  }
}

/* ---------- 2-D map for drawing: top two principal directions of the vectors */
export function project2D(F, N, D) {
  const mean = new Float64Array(D);
  for (let i = 0; i < N; i++) for (let a = 0; a < D; a++) mean[a] += F[i * D + a] / N;
  const C = new Float64Array(D * D), x = new Float64Array(D);
  for (let i = 0; i < N; i++) {
    for (let a = 0; a < D; a++) x[a] = F[i * D + a] - mean[a];
    for (let a = 0; a < D; a++) { const xa = x[a]; if (xa === 0) continue; for (let b = a; b < D; b++) C[a * D + b] += xa * x[b]; }
  }
  for (let a = 0; a < D; a++) for (let b = 0; b < a; b++) C[a * D + b] = C[b * D + a];
  const r = rng(5);
  const top = M => {
    const v = new Float64Array(D); for (let a = 0; a < D; a++) v[a] = r() - 0.5;
    let lam = 0;
    for (let it = 0; it < 80; it++) {
      const w = new Float64Array(D);
      for (let a = 0; a < D; a++) { let s = 0; for (let b = 0; b < D; b++) s += M[a * D + b] * v[b]; w[a] = s; }
      let nrm = 0; for (let a = 0; a < D; a++) nrm += w[a] * w[a];
      nrm = Math.sqrt(nrm) || 1;
      for (let a = 0; a < D; a++) v[a] = w[a] / nrm;
    }
    for (let a = 0; a < D; a++) { let s = 0; for (let b = 0; b < D; b++) s += M[a * D + b] * v[b]; lam += v[a] * s; }
    return { v, lam };
  };
  const e1 = top(C);
  for (let a = 0; a < D; a++) for (let b = 0; b < D; b++) C[a * D + b] -= e1.lam * e1.v[a] * e1.v[b];
  const e2 = top(C);
  const basis = { D, mean, v1: e1.v, v2: e2.v, lo: [0, 0], span: [1, 1] };
  const raw = new Float64Array(N * 2);
  for (let i = 0; i < N; i++) { const p = projectVec(F.subarray(i * D, (i + 1) * D), basis, true); raw[i * 2] = p[0]; raw[i * 2 + 1] = p[1]; }
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
  for (let i = 0; i < N; i++) {
    mnx = Math.min(mnx, raw[i * 2]); mxx = Math.max(mxx, raw[i * 2]);
    mny = Math.min(mny, raw[i * 2 + 1]); mxy = Math.max(mxy, raw[i * 2 + 1]);
  }
  basis.lo = [mnx, mny]; basis.span = [mxx - mnx || 1, mxy - mny || 1];
  const xy = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { xy[i * 2] = (raw[i * 2] - mnx) / basis.span[0]; xy[i * 2 + 1] = (raw[i * 2 + 1] - mny) / basis.span[1]; }
  return { xy, basis };
}
/* projects a vector onto the map; raw = true returns unscaled coordinates */
export function projectVec(v, basis, raw = false) {
  let x = 0, y = 0;
  for (let a = 0; a < basis.D; a++) { const c = v[a] - basis.mean[a]; x += c * basis.v1[a]; y += c * basis.v2[a]; }
  if (raw) return [x, y];
  return [Math.min(1, Math.max(0, (x - basis.lo[0]) / basis.span[0])), Math.min(1, Math.max(0, (y - basis.lo[1]) / basis.span[1]))];
}

/* database from the precomputed embeddings: items = [{ img, label, url, emb }] */
/* centre on the dataset mean, then scale to unit length (the same step is applied to the query) */
export function centerUnit(v, mean) {
  const out = new Float32Array(v.length);
  for (let k = 0; k < v.length; k++) out[k] = v[k] - mean[k];
  return unitize(out);
}
export function datasetMean(items, D) {
  const mean = new Float32Array(D);
  items.forEach(it => { for (let k = 0; k < D; k++) mean[k] += it.emb[k] / items.length; });
  return mean;
}
export function makeDatasetDB(items, D, mean) {
  const N = items.length;
  const F = new Float32Array(N * D);
  items.forEach((it, n) => { F.set(centerUnit(it.emb, mean), n * D); });
  return { N, D, F, imgs: items.map(it => it.img), urls: items.map(it => it.url), labels: items.map(it => it.label) };
}
