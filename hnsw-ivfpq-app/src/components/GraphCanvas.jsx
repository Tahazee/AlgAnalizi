import { useEffect, useRef } from 'react';

// Canvas size (logical pixels). CSS scales it to the panel width.
export const W = 640, H = 480, PAD = 26;
const HN = '#1F77B4', IV = '#E8772E', INK = '#111111', GRAY = '#B8BEC6';   // HNSW blue, IVF-PQ orange

const sx = x => PAD + x * (W - 2 * PAD);
const sy = y => PAD + y * (H - 2 * PAD);

/* Draws every HNSW bottom-layer link once, when a database is prepared. */
export function drawEdges(graph, xy) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(90,100,120,0.16)'; g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i < graph.N; i++) {
    for (let k = 0; k < graph.c0[i]; k++) {
      const j = graph.n0[i * graph.M0 + k];
      if (j < i) continue;
      g.moveTo(sx(xy[i * 2]), sy(xy[i * 2 + 1]));
      g.lineTo(sx(xy[j * 2]), sy(xy[j * 2 + 1]));
    }
  }
  g.stroke();
  return c;
}

function dot(ctx, prep, i, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(sx(prep.xy[i * 2]), sy(prep.xy[i * 2 + 1]), r, 0, Math.PI * 2); ctx.fill();
}

function drawBase(ctx, prep) {
  ctx.fillStyle = GRAY;
  for (let i = 0; i < prep.N; i++) {
    ctx.beginPath(); ctx.arc(sx(prep.xy[i * 2]), sy(prep.xy[i * 2 + 1]), 1.8, 0, Math.PI * 2); ctx.fill();
  }
}

function drawQuery(ctx, prep) {
  const x = sx(prep.qpos[0]), y = sy(prep.qpos[1]);
  ctx.fillStyle = INK; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawResult(ctx, prep, ids) {
  ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  (ids || []).forEach(i => { ctx.beginPath(); ctx.arc(sx(prep.xy[i * 2]), sy(prep.xy[i * 2 + 1]), 9, 0, Math.PI * 2); ctx.stroke(); });
}

function drawHNSW(ctx, prep, v) {
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(prep.edgeCanvas, 0, 0);
  drawBase(ctx, prep);
  v.visited.forEach(i => dot(ctx, prep, i, 3, 'rgba(31,119,180,0.45)'));
  v.expanded.forEach(i => dot(ctx, prep, i, 4.5, HN));
  if (v.hops.length > 1) {
    ctx.strokeStyle = HN; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
    ctx.beginPath();
    v.hops.forEach((i, k) => { const x = sx(prep.xy[i * 2]), y = sy(prep.xy[i * 2 + 1]); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }
  if (v.start !== null) {
    // the entry point the walk starts from
    ctx.strokeStyle = HN; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx(prep.xy[v.start * 2]), sy(prep.xy[v.start * 2 + 1]), 12, 0, Math.PI * 2); ctx.stroke();
  }
  drawResult(ctx, prep, v.result);
  drawQuery(ctx, prep);
}

function drawIVF(ctx, prep, v) {
  ctx.clearRect(0, 0, W, H);
  drawBase(ctx, prep);
  v.scanned.forEach(i => dot(ctx, prep, i, 3, IV));
  const qx = sx(prep.qpos[0]), qy = sy(prep.qpos[1]);
  ctx.setLineDash([6, 5]); ctx.strokeStyle = IV; ctx.lineWidth = 2;
  v.opened.forEach(c => {
    ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(sx(prep.cxy[c * 2]), sy(prep.cxy[c * 2 + 1])); ctx.stroke();
  });
  ctx.setLineDash([]);
  for (let c = 0; c < prep.nlist; c++) {
    const x = sx(prep.cxy[c * 2]), y = sy(prep.cxy[c * 2 + 1]);
    const isOpen = v.opened.includes(c);
    if (isOpen) {
      ctx.strokeStyle = IV; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = IV;
    } else {
      ctx.fillStyle = v.boxes.has(c) ? '#5B6478' : 'rgba(91,100,120,0.35)';
    }
    ctx.beginPath(); ctx.arc(x, y, isOpen ? 7 : 5, 0, Math.PI * 2); ctx.fill();
  }
  drawResult(ctx, prep, v.result);
  drawQuery(ctx, prep);
}

/* v: the view of the search at the current step (see viewOf in App.jsx) */
export default function GraphCanvas({ kind, prep, view }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !prep) return;
    const ctx = c.getContext('2d');
    const v = view || (kind === 'h'
      ? { visited: new Set(), expanded: new Set(), hops: [], start: null, result: null }
      : { boxes: new Set(), opened: [], scanned: new Set(), result: null });
    if (kind === 'h') drawHNSW(ctx, prep, v); else drawIVF(ctx, prep, v);
  }, [kind, prep, view]);
  return <canvas ref={ref} width={W} height={H} className="graph" aria-label={kind === 'h' ? 'HNSW graph' : 'IVF-PQ boxes'} />;
}
