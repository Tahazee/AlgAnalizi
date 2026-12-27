import { readFileSync, writeFileSync } from 'node:fs';
import * as E from 'file:///C:/Users/tahaz/Documents/MACHINE%20LEARNING/AlgAnalysis/AlgAnalizi/hnsw-ivfpq-app/src/lib/engine.js';

const DS = 'C:/Users/tahaz/Documents/MACHINE LEARNING/AlgAnalysis/AlgAnalizi/hnsw-ivfpq-app/public/dataset/cifar10/';
const OUT = 'C:/Users/tahaz/AppData/Local/Temp/claude/s/509048291169/scratchpad/report/exp/results.json';
const man = JSON.parse(readFileSync(DS + 'manifest.json', 'utf8'));
const buf = readFileSync(DS + 'dino.bin');
const E32 = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
const D = E32.length / man.items.length;
const all = man.items.map((it, n) => ({ label: it.label, url: '', img: null, emb: E32.subarray(n * D, (n + 1) * D) }));

// held-out queries: 10 per class; the database pool is everything else
const R = E.rng(12345);
const idx = all.map((_, n) => n);
for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
const qIdx = [], poolIdx = [];
const perClass = Array(10).fill(0);
for (const n of idx) { const c = all[n].label; if (perClass[c] < 10) { perClass[c]++; qIdx.push(n); } else poolIdx.push(n); }
const mean = E.datasetMean(poolIdx.map(n => ({ emb: all[n].emb })), D);
const queries = qIdx.map(n => E.centerUnit(all[n].emb, mean));
const qLabels = qIdx.map(n => all[n].label);

const K = 10, M = 8, EFC = 24, EF = 64;
const nlistFor = N => Math.max(8, Math.min(256, Math.round(Math.sqrt(N))));

function runOne(gen, st) {
  const t0 = performance.now();
  let x; do { x = gen.next(); } while (!x.done);
  return { ids: x.value, ms: performance.now() - t0, ops: st.ops };
}

function evalIndex(search, truth) {
  // three timed repeats per query; keep the fastest repeat (least noise)
  const rows = [];
  queries.forEach((q, qi) => {
    let best = null;
    for (let rep = 0; rep < 3; rep++) {
      const st = { ops: 0 };
      const r = runOne(search(q, st), st);
      if (!best || r.ms < best.ms) best = r;
    }
    const hit = best.ids.filter(id => truth[qi].includes(id)).length;
    const same = best.ids.filter(id => poolLabels[id] === qLabels[qi]).length;
    rows.push({ ms: best.ms, ops: best.ops, recall: hit / K, same: same / K });
  });
  const avg = k => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  const med = k => { const a = rows.map(r => r[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
  return { ms_mean: avg('ms'), ms_median: med('ms'), ops_mean: avg('ops'), recall: avg('recall'), same: avg('same'),
    recall_by_class: Array.from({ length: 10 }, (_, c) => { const ix = qLabels.map((l, i) => l === c ? i : -1).filter(i => i >= 0); return ix.reduce((s, i) => s + rows[i].recall, 0) / ix.length; }),
    per_query: rows };
}

let poolLabels;
const out = { config: { K, M, efConstruction: EFC, efSearch: EF, nprobe: 8, m: 16, queries: queries.length, dim: D, pool: poolIdx.length }, sizes: [], sweep: {} };
for (const N of [225, 450, 900]) {
  const pick = poolIdx.slice(0, N);
  const items = pick.map(n => all[n]);
  poolLabels = items.map(it => it.label);
  const ds = E.makeDatasetDB(items, D, mean);
  const truth = queries.map(q => E.bruteTopK(ds, q, K));
  const t0 = performance.now(); const H = new E.HNSW(ds, M, EFC); const bH = H.build(); const tH = performance.now() - t0;
  const t1 = performance.now(); const I = new E.IVFPQ(ds, nlistFor(N)); const bI = I.build(); const tI = performance.now() - t1;
  const h = evalIndex((q, st) => H.searchGen(q, K, EF, st), truth);
  const i = evalIndex((q, st) => I.searchGen(q, K, 8, st), truth);
  const exact = evalIndex((q, st) => (function* () { const t = E.bruteTopK(ds, q, K); st.ops = N; return t; })(), truth);
  out.sizes.push({ N, nlist: nlistFor(N), build_ms: { hnsw: tH, ivf: tI }, mem_bytes: { hnsw: H.bytes(), ivf: I.bytes(), exact: N * D * 4 }, exact: { ms: exact.ms_mean, ms_median: exact.ms_median, ops: exact.ops_mean },
    hnsw: { ms: h.ms_mean, ms_median: h.ms_median, ops: h.ops_mean, recall: h.recall, same: h.same, recall_by_class: h.recall_by_class },
    ivf: { ms: i.ms_mean, ms_median: i.ms_median, ops: i.ops_mean, recall: i.recall, same: i.same, recall_by_class: i.recall_by_class },
    per_query_hnsw: h.per_query, per_query_ivf: i.per_query });
  console.log('N', N, 'HNSW rec', h.recall.toFixed(3), 'ms', h.ms_mean.toFixed(3), 'IVF rec', i.recall.toFixed(3), 'ms', i.ms_mean.toFixed(3), 'build', tH.toFixed(0), tI.toFixed(0));
  if (N === 900) {
    out.sweep.hnsw = [];
    for (const ef of [10, 16, 32, 64, 128, 256]) { const r = evalIndex((q, st) => H.searchGen(q, K, ef, st), truth); out.sweep.hnsw.push({ ef, ms: r.ms_mean, ops: r.ops_mean, recall: r.recall }); console.log('ef', ef, r.recall.toFixed(3), r.ms_mean.toFixed(3)); }
    out.sweep.ivf = [];
    for (const np of [1, 2, 4, 8, 16, 32]) { const r = evalIndex((q, st) => I.searchGen(q, K, np, st), truth); out.sweep.ivf.push({ nprobe: np, ms: r.ms_mean, ops: r.ops_mean, recall: r.recall }); console.log('nprobe', np, r.recall.toFixed(3), r.ms_mean.toFixed(3)); }
  }
}
writeFileSync(OUT, JSON.stringify(out));
console.log('wrote', OUT);
