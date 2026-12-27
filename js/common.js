/* Shared helpers: formatting, charts, navigation, tooltip, and the 2-D demo map used for animations. */

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pct = v => (v * 100).toFixed(1) + '%';
const fmtB = v => { if (!isFinite(v)) return '—'; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (v >= 1024 && i < 3) { v /= 1024; i++; } return (v >= 100 || i === 0 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + u[i]; };
const fmtN = v => { if (!isFinite(v)) return '—'; const u = ['', 'K', 'M', 'G']; let i = 0; while (v >= 1000 && i < 3) { v /= 1000; i++; } return (v >= 100 || i === 0 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + u[i]; };
const fmtMs = ms => ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms >= 1 ? ms.toFixed(2) + ' ms' : (ms * 1000).toFixed(0) + ' µs';
const fmtRatio = x => x >= 100 ? Math.round(x) + '×' : x >= 10 ? x.toFixed(0) + '×' : x >= 1 ? x.toFixed(1) + '×' : x.toFixed(2) + '×';

/* ---------- charts */
function niceTicks([a, b], n = 5) {
  const r = (b - a) || 1, raw = r / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) out.push(+v.toFixed(10));
  return out;
}
function powTicks([a, b]) {
  const out = [];
  for (let k = Math.floor(Math.log10(a)); k <= Math.ceil(Math.log10(b)); k++) { const v = 10 ** k; if (v >= a * 0.999 && v <= b * 1.001) out.push(v); }
  return out;
}
function dom(vals, log) {
  let a = Math.min(...vals), b = Math.max(...vals);
  if (log) { const la = Math.log10(a), lb = Math.log10(b), p = (lb - la) * 0.06 || 0.2; return [10 ** (la - p), 10 ** (lb + p)]; }
  const p = (b - a) * 0.06 || 1; return [a - p, b + p];
}
/* o: {label,xlabel,ylabel,xlog,ylog,xfmt,yfmt,xdom,ydom,xticks,yticks,h,series:[{name,k,line,end,pts:[{x,y,tip,current}]}],refs:[{name,pts:[{x,y}]}]} */
function plotXY(o) {
  const W = 640, H = o.h || 360, L = 112, RM = 92, T = 14, B = 50, pw = W - L - RM, ph = H - T - B;
  const all = o.series.flatMap(s => s.pts).concat((o.refs || []).flatMap(r => r.pts));
  if (!all.length) return '<p class="small">No data yet.</p>';
  const xd = o.xdom || dom(all.map(p => p.x), !!o.xlog);
  const yd = o.ydom || dom(all.map(p => p.y), !!o.ylog);
  const tx = v => o.xlog ? Math.log10(v) : v, ty = v => o.ylog ? Math.log10(v) : v;
  const x0 = tx(xd[0]), x1 = tx(xd[1]), y0 = ty(yd[0]), y1 = ty(yd[1]);
  const X = v => L + (tx(v) - x0) / ((x1 - x0) || 1) * pw;
  const Y = v => T + ph - (ty(v) - y0) / ((y1 - y0) || 1) * ph;
  const xt = o.xticks || (o.xlog ? powTicks(xd) : niceTicks(xd));
  const yt = o.yticks || (o.ylog ? powTicks(yd) : niceTicks(yd));
  let s = `<svg viewBox="0 0 ${W} ${H}" class="plot" role="img" aria-label="${esc(o.label || 'chart')}">`;
  yt.forEach(v => { const y = Y(v).toFixed(1); s += `<line class="gl" x1="${L}" x2="${W - RM}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${(o.yfmt || String)(v)}</text>`; });
  xt.forEach(v => { const x = X(v).toFixed(1); s += `<line class="gl" x1="${x}" x2="${x}" y1="${T}" y2="${T + ph}"/><text x="${x}" y="${T + ph + 18}" text-anchor="middle">${(o.xfmt || String)(v)}</text>`; });
  s += `<line class="axis" x1="${L}" x2="${W - RM}" y1="${T + ph}" y2="${T + ph}"/>`;
  s += `<text class="ttl" x="${L + pw / 2}" y="${H - 6}" text-anchor="middle">${esc(o.xlabel || '')}</text>`;
  s += `<text class="ttl" transform="translate(20 ${T + ph / 2}) rotate(-90)" text-anchor="middle">${esc(o.ylabel || '')}</text>`;
  (o.refs || []).forEach(r => {
    const pts = r.pts.slice().sort((a, b) => a.x - b.x);
    s += `<polyline class="ref" points="${pts.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>`;
    const p = pts[pts.length - 1]; s += `<text class="reflbl" x="${(X(p.x) + 6).toFixed(1)}" y="${(Y(p.y) + 4).toFixed(1)}">${esc(r.name)}</text>`;
  });
  o.series.forEach(se => {
    const pts = se.pts.slice().sort((a, b) => a.x - b.x);
    if (se.line && pts.length > 1) s += `<polyline class="line s-${se.k}" points="${pts.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>`;
    pts.forEach(p => {
      const cx = X(p.x).toFixed(1), cy = Y(p.y).toFixed(1);
      s += p.current ? `<circle class="ring f-${se.k}" cx="${cx}" cy="${cy}" r="8"/>` : `<circle class="f-${se.k}" cx="${cx}" cy="${cy}" r="${se.line ? 4.5 : 6}"/>`;
      s += `<circle class="hit" cx="${cx}" cy="${cy}" r="13" data-tip="${esc(p.tip || '')}"/>`;
    });
    if (se.end && pts.length) { const p = pts[pts.length - 1]; s += `<text class="dl s-${se.k}" x="${(X(p.x) + 10).toFixed(1)}" y="${(Y(p.y) + 5).toFixed(1)}">${esc(se.name)}</text>`; }
  });
  return s + '</svg>';
}
const legend = items => `<div class="legend">${items.map(i => `<span><i class="sw f-${i.k}"></i>${esc(i.name)}</span>`).join('')}</div>`;
/* least-squares slope of log(y) against log(x): ~0 = flat, ~1 = grows in step with N */
function slope(pts) {
  const xs = pts.map(p => Math.log10(p.x)), ys = pts.map(p => Math.log10(p.y));
  const n = xs.length; if (n < 2) return NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0; for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den ? num / den : NaN;
}

/* ---------- 2-D demo map for the animations */
const TOY = { pts: [], nb: [], cent: [], assign: [] };
function nearest2(p, cs) { let best = 0, bd = Infinity; cs.forEach((c, k) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (d < bd) { bd = d; best = k; } }); return best; }
function buildToy() {
  let s = 42; const R = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const C = [[.22, .28], [.72, .22], [.5, .55], [.2, .74], [.8, .66]], pts = [];
  for (let i = 0; i < 260; i++) {
    const c = C[i % 5], u = Math.max(R(), 1e-9), v = R(), g = Math.sqrt(-2 * Math.log(u)), a = 2 * Math.PI * v;
    pts.push([clamp(c[0] + 0.085 * g * Math.cos(a), 0.02, 0.98), clamp(c[1] + 0.085 * g * Math.sin(a), 0.02, 0.98)]);
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const nb = pts.map((p, i) => pts.map((q, j) => [d2(p, q), j]).filter(x => x[1] !== i).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]));
  let cent = []; for (let k = 0; k < 12; k++) cent.push(pts[Math.floor(R() * pts.length)].slice());
  for (let it = 0; it < 12; it++) {
    const acc = cent.map(() => [0, 0, 0]);
    pts.forEach(p => { const a = nearest2(p, cent); acc[a][0] += p[0]; acc[a][1] += p[1]; acc[a][2]++; });
    cent = cent.map((c, k) => acc[k][2] ? [acc[k][0] / acc[k][2], acc[k][1] / acc[k][2]] : c);
  }
  Object.assign(TOY, { pts, nb, cent, assign: pts.map(p => nearest2(p, cent)) });
}
function toyQuery(seed) {
  let s = seed >>> 0; const R = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const q = [0.1 + 0.8 * R(), 0.1 + 0.8 * R()], entry = Math.floor(R() * TOY.pts.length);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  let tnn = 0; TOY.pts.forEach((_, i) => { if (d2(TOY.pts[i], q) < d2(TOY.pts[tnn], q)) tnn = i; });
  const path = [entry]; let cur = entry;
  for (;;) {
    let best = cur;
    for (const j of TOY.nb[cur]) if (d2(TOY.pts[j], q) < d2(TOY.pts[best], q)) best = j;
    if (best === cur) break;
    cur = best; path.push(cur);
  }
  return { q, entry, tnn, path, end: cur };
}

/* ---------- navigation, tooltip, page setup */
const PAGES = [['index.html', 'Overview · accuracy'], ['live.html', 'Live race · real data'], ['how.html', 'How it works']];
function buildNav(here) {
  const links = PAGES.map(([h, n]) => `<a href="${h}" class="${h === here ? 'on' : ''}">${n}</a>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `<header class="top"><span class="brand">HNSW vs IVF-PQ</span><nav>${links}</nav><button class="ghost" id="theme" type="button"></button></header>`);
  const label = () => { $('theme').textContent = document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode'; };
  label();
  $('theme').addEventListener('click', () => {
    document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    label(); if (typeof window.onTheme === 'function') window.onTheme();
  });
}
function setupTooltip() {
  const tip = $('tip');
  document.addEventListener('mouseover', e => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (t) { tip.textContent = t.getAttribute('data-tip'); tip.hidden = false; } else tip.hidden = true;
  });
  document.addEventListener('mousemove', e => { tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });
}
function setupPage(id) {
  buildNav(id);
  setupTooltip();
  buildToy();
}
