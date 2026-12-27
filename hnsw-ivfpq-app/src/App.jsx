import { useEffect, useRef, useState } from 'react';
import { HNSW, IVFPQ, makeDatasetDB, datasetMean, centerUnit, bruteTopK, project2D, projectVec } from './lib/engine';
import { embedUrl } from './lib/embedder';
import GraphCanvas, { drawEdges } from './components/GraphCanvas';
import Database from './components/Database';
import Results from './components/Results';
import Complexity from './components/Complexity';
import './App.css';

const K = 10;        // answers returned
const EF = 64;       // HNSW candidate list size (efSearch)
const NP = 8;        // IVF-PQ boxes opened (nprobe)
const SPEEDS = { Slow: 1, Normal: 2, Fast: 6 };   // steps shown per frame
const SIZES = [250, 500, 1000];
const MB = 1048576;
const BASE = '/dataset/cifar10/';
const tick = () => new Promise(r => setTimeout(r, 0));
const nlistFor = N => Math.max(8, Math.min(256, Math.round(Math.sqrt(N))));

/* Runs a search to the end, recording every step and the cumulative time at that step. */
function runFull(gen, st) {
  const events = []; let ms = 0, result = null;
  for (;;) {
    const t = performance.now();
    const x = gen.next();
    ms += performance.now() - t;
    if (x.done) { result = x.value; break; }
    events.push({ ...x.value, t: ms, ops: st.ops });
  }
  return { events, ms, result, ops: st.ops };
}

/* What one method looks like after `step` steps. */
function viewOf(r, step, kind) {
  const shown = Math.min(step, r.events.length);
  const v = kind === 'h'
    ? { visited: new Set(), expanded: new Set(), hops: [], start: null, result: null }
    : { boxes: new Set(), opened: [], scanned: new Set(), result: null };
  for (let s = 0; s < shown; s++) {
    const ev = r.events[s];
    if (kind === 'h') {
      if (ev.k === 'visit') v.visited.add(ev.n);
      else if (ev.k === 'expand') v.expanded.add(ev.n);
      else if (ev.k === 'hop') { v.hops.push(ev.n); if (s === 0) v.start = ev.n; }
    } else {
      if (ev.k === 'box') v.boxes.add(ev.n);
      else if (ev.k === 'open') v.opened.push(ev.n);
      else if (ev.k === 'scan') v.scanned.add(ev.n);
    }
  }
  if (step >= r.events.length) v.result = r.result;
  v.shown = shown;
  v.ms = shown ? r.events[shown - 1].t : 0;
  v.ops = shown ? r.events[shown - 1].ops : 0;
  v.done = step >= r.events.length;
  return v;
}

function phaseText(kind, v, nlist) {
  if (v.shown === 0) return 'Ready to start';
  if (v.done) return 'Finished';
  if (kind === 'h') return v.expanded.size === 0 ? 'Walking down to the bottom layer' : 'Exploring the bottom layer';
  if (v.boxes.size < nlist) return 'Checking the box centres';
  if (v.scanned.size === 0) return 'Choosing the nearest boxes';
  return 'Scanning pictures in the chosen boxes';
}

/* One readable line per step. */
function describe(kind, ev, idx, names, labels) {
  const d = ev.d !== undefined ? ev.d.toFixed(3) : '';
  if (kind === 'h') {
    if (ev.k === 'hop') return idx === 0 ? `Start at picture ${ev.n} (entry point), distance ${d}` : `Move to picture ${ev.n}, closer to your picture (distance ${d})`;
    if (ev.k === 'visit') return `Add picture ${ev.n} (${names[labels[ev.n]]}) to the candidate list`;
    if (ev.k === 'expand') return `Explore picture ${ev.n} (${names[labels[ev.n]]}), the closest unexplored candidate`;
    return '';
  }
  if (ev.k === 'box') return `Check box centre ${ev.n} (distance ${d})`;
  if (ev.k === 'open') return `Open box ${ev.n}`;
  if (ev.k === 'scan') return `Scan picture ${ev.n} (${names[labels[ev.n]]}) in an open box`;
  return '';
}

function loadFile(file) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('Could not read that file.'));
    im.src = URL.createObjectURL(file);
  });
}

export default function App() {
  const [dataset, setDataset] = useState(null);   // { names, items:[{img,label,url}] }
  const [input, setInput] = useState(null);       // { key, img, url, label, name }
  const [N, setN] = useState(1000);
  const [prep, setPrep] = useState(null);
  const [race, setRace] = useState(null);         // { h, i, total, summary, queryLabel }
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState('idle');     // idle | playing | paused | end
  const [speed, setSpeed] = useState('Slow');
  const [status, setStatus] = useState('Loading the dataset…');
  const [busy, setBusy] = useState(false);
  const raf = useRef(0);
  const stepRef = useRef(0);
  const speedRef = useRef(SPEEDS.Slow);
  const raceRef = useRef(null);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // load the CIFAR-10 pictures once
  useEffect(() => {
    let alive = true;
    (async () => {
      const m = await (await fetch(BASE + 'manifest.json')).json();
      const E = new Float32Array(await (await fetch(BASE + 'dino.bin')).arrayBuffer());
      const D = E.length / m.items.length;
const mean = datasetMean(m.items.map((it, n) => ({ emb: E.subarray(n * D, (n + 1) * D) })), D);
      const items = await Promise.all(m.items.map((it, n) => new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res({ img, label: it.label, url: BASE + it.file, emb: E.subarray(n * D, (n + 1) * D) });
        img.onerror = () => rej(new Error('Could not load ' + it.file));
        img.src = BASE + it.file;
      })));
      if (!alive) return;
      const ds = { names: m.labels, items, source: m.name, D, mean };
      setDataset(ds);
      const first = items.findIndex(it => it.label === 0);
      setInput({ key: 'data:' + first, img: items[first].img, url: items[first].url, label: items[first].label, name: m.labels[items[first].label] });
      setStatus(`Loaded ${items.length} labelled pictures. Pick a picture, or upload your own, then press Run.`);
    })().catch(e => alive && setStatus('Could not load the dataset: ' + e.message));
    return () => { alive = false; };
  }, []);

  function choose(next, msg) {
    setInput(next); setPrep(null); setRace(null); raceRef.current = null;
    cancelAnimationFrame(raf.current); stepRef.current = 0; setStep(0); setPhase('idle');
    setStatus(msg);
  }

  async function onUpload(e) {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const img = await loadFile(f);
      choose({ key: 'upload:' + f.name + ':' + f.size, img, url: URL.createObjectURL(f), label: null, name: f.name },
        `Using ${f.name} (no label, so the class check is skipped). Press Run.`);
    } catch (err) { setStatus(err.message); }
  }

  async function prepare() {
    const items = dataset.items.slice(0, N);
    setStatus(`Preparing ${items.length} pictures…`); await tick();
    const ds = makeDatasetDB(items, dataset.D, dataset.mean);
    ds.names = dataset.names;
    setStatus('Loading the image model in your browser (the first time downloads about 25 MB)…'); await tick();
    const onModel = e => { if (e.status === 'progress') setStatus(`Downloading the image model… ${Math.round(e.progress)}%`); };
    const Q = { q: centerUnit(await embedUrl(input.url, onModel), dataset.mean) };
    setStatus('Building the HNSW graph…'); await tick();
    const H = new HNSW(ds, 8, 24), buildH = H.build();
    setStatus('Building the IVF-PQ boxes and codes…'); await tick();
    const nlist = nlistFor(N);
    const I = new IVFPQ(ds, nlist), buildI = I.build();
    setStatus('Working out the exact answer (used only for grading)…'); await tick();
    const truth = bruteTopK(ds, Q.q, K);
    setStatus('Placing the pictures on the map…'); await tick();
    const proj = project2D(ds.F, N, ds.D);
    const qpos = projectVec(Q.q, proj.basis);
    const cxy = new Float32Array(nlist * 2);
    for (let c = 0; c < nlist; c++) {
      const p = projectVec(I.C.subarray(c * ds.D, (c + 1) * ds.D), proj.basis);
      cxy[c * 2] = p[0]; cxy[c * 2 + 1] = p[1];
    }
    const edgeCanvas = drawEdges(H, proj.xy);
    return {
      key: input.key + '|' + N, N, ds, H, I, Q, truth, nlist, buildH, buildI,
      memH: H.bytes(), memI: I.bytes(), xy: proj.xy, qpos, cxy, edgeCanvas,
    };
  }

  function play() {
    const R = raceRef.current;
    if (!R) return;
    if (stepRef.current >= R.total) { stepRef.current = 0; setStep(0); }
    setPhase('playing');
    const frame = () => {
      const s = Math.min(stepRef.current + speedRef.current, R.total);
      stepRef.current = s; setStep(s);
      if (s >= R.total) { setPhase('end'); return; }
      raf.current = requestAnimationFrame(frame);
    };
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(frame);
  }
  function pause() { cancelAnimationFrame(raf.current); setPhase('paused'); }
  function reset() {
    cancelAnimationFrame(raf.current);
    stepRef.current = 0; setStep(0); setPhase('idle');
    setStatus(raceRef.current ? 'Reset to the start. Press Start to replay.' : 'Pick a picture, then press Run.');
  }
  function scrub(v) {
    cancelAnimationFrame(raf.current);
    stepRef.current = v; setStep(v);
    setPhase(v >= (raceRef.current ? raceRef.current.total : 0) && v > 0 ? 'end' : 'paused');
  }

  async function run() {
    cancelAnimationFrame(raf.current);
    setBusy(true);
    let p = prep;
    if (!p || p.key !== input.key + '|' + N) { p = await prepare(); setPrep(p); }
    setStatus('Searching for real (both methods, full speed)…'); await tick();
    const stH = { ops: 0 }, stI = { ops: 0 };
    const h = runFull(p.H.searchGen(p.Q.q, K, EF, stH), stH);
    const i = runFull(p.I.searchGen(p.Q.q, K, NP, stI), stI);
    const total = Math.max(h.events.length, i.events.length);
    const summary = {
      h: { ms: h.ms, ops: h.ops, mem: p.memH, ids: h.result, match: h.result.filter(id => p.truth.includes(id)).length },
      i: { ms: i.ms, ops: i.ops, mem: p.memI, ids: i.result, match: i.result.filter(id => p.truth.includes(id)).length },
      buildH: p.buildH, buildI: p.buildI,
    };
    const R = { h, i, total, summary, queryLabel: input.label };
    raceRef.current = R;
    setRace(R);
    stepRef.current = 0; setStep(0);
    setBusy(false);
    setStatus(`Done searching in ${h.ms.toFixed(2)} ms (HNSW) and ${i.ms.toFixed(2)} ms (IVF-PQ). Now replaying every step.`);
    play();
  }

  const R = race;
  const views = R && prep ? { h: viewOf(R.h, step, 'h'), i: viewOf(R.i, step, 'i') } : null;
  const showResults = R && phase === 'end' && step >= R.total;
  const highlights = showResults ? [
    { ids: R.summary.h.ids, color: '#1F77B4' },
    { ids: R.summary.i.ids, color: '#E8772E', dash: [4, 3] },
  ] : [];
  const picks = dataset ? dataset.names.map((_, c) => dataset.items.findIndex(it => it.label === c)) : [];
  const inDb = input && input.key.startsWith('data:') ? +input.key.slice(5) < N : null;

  return (
    <div className="app">
      <header className="top">
        <h1>HNSW vs IVF-PQ</h1>
        <p className="sub-t">Both methods search the same CIFAR-10 pictures. Each step is shown as it happens.</p>
      </header>

      <section className="panel">
        <h2>Your picture</h2>
        {dataset && (
          <>
            <p className="small">One picture per class, or upload your own.</p>
            <div className="samples">
              {picks.map((idx, c) => (
                <button key={c} className={`sample ${input && input.key === 'data:' + idx ? 'on' : ''}`}
                  onClick={() => choose({ key: 'data:' + idx, img: dataset.items[idx].img, url: dataset.items[idx].url, label: c, name: dataset.names[c] },
                    `Using a ${dataset.names[c]} from the dataset. ${idx < N ? 'It is also in the database, so it should come back first.' : 'It is not in the first ' + N + ' pictures, so it is not in the database.'} Press Run.`)}>
                  <img src={dataset.items[idx].url} alt={dataset.names[c]} />
                  <span>{dataset.names[c]}</span>
                </button>
              ))}
              <label className={`sample upload ${input && input.key.startsWith('upload') ? 'on' : ''}`}>
                <span className="up-box">{input && input.key.startsWith('upload') ? <img src={input.url} alt="your picture" /> : 'Upload'}</span>
                <span>Your picture</span>
                <input type="file" accept="image/*" onChange={onUpload} />
              </label>
            </div>
          </>
        )}
        <div className="row">
          <label className="small">Database size&nbsp;
            <select value={N} onChange={e => { setN(+e.target.value); setPrep(null); setRace(null); raceRef.current = null; }}>
              {SIZES.map(s => <option key={s} value={s}>{s.toLocaleString()} pictures</option>)}
            </select>
          </label>
          <button className="primary" onClick={run} disabled={busy || phase === 'playing' || !input}>Run</button>
          <span className="status">{status}</span>
        </div>
        {inDb === false && <p className="small">Note: this picture is not in the database at this size, so the search may not find an exact match.</p>}
      </section>

      {prep && (
        <section className="panel">
          <h2>Database</h2>
          <p className="small">
            {prep.N.toLocaleString()} CIFAR-10 pictures. DINOv2 turns each one into a list of 768 numbers; similar pictures get similar lists.
          </p>
          <div className="db-wrap">
            <div className="query">
              <img src={input.url} alt="your picture" />
              <span>Your picture{input.name ? ` (${input.name})` : ''}</span>
            </div>
            <div className="db-scroll">
              <Database ds={prep.ds} highlights={highlights} />
            </div>
          </div>
          {showResults && <p className="small">Blue outline: HNSW's answer. Orange dashed outline: IVF-PQ's answer.</p>}
        </section>
      )}

      {R && prep && (
        <section className="panel">
          <h2>Search, step by step</h2>
          <p className="small">
            Each line is one step, with the time taken so far. Drag the slider to jump to any step.
          </p>
          <div className="race">
            <Side kind="h" prep={prep} view={views.h} R={R.h} step={step} names={prep.ds.names} labels={prep.ds.labels} />
            <Side kind="i" prep={prep} view={views.i} R={R.i} step={step} names={prep.ds.names} labels={prep.ds.labels} />
          </div>
          <div className="controls">
            <button onClick={play} disabled={phase === 'playing'}>
              {phase === 'end' ? 'Replay' : 'Start'}
            </button>
            <button className="ghost" onClick={pause} disabled={phase !== 'playing'}>Pause</button>
            <button className="ghost" onClick={reset} disabled={step === 0 && phase === 'idle'}>Reset</button>
            <label className="small">Speed&nbsp;
              <select value={speed} onChange={e => { setSpeed(e.target.value); speedRef.current = SPEEDS[e.target.value]; }}>
                {Object.keys(SPEEDS).map(s => <option key={s}>{s}</option>)}
              </select>
            </label>
            <span className="small step-label">Step {step} of {R.total}</span>
          </div>
          <input className="scrub" type="range" min={0} max={R.total} value={step}
            onChange={e => scrub(+e.target.value)} aria-label="step" />
        </section>
      )}

      {showResults && (
        <section className="panel">
          <h2>Result</h2>
          <Results s={R.summary} prep={prep} queryLabel={R.queryLabel} />
        </section>
      )}

      <section className="panel">
        <h2>Complexity</h2>
        <Complexity prep={prep} run={showResults ? R.summary : null} />
      </section>
    </div>
  );
}

function Side({ kind, prep, view, R, step, names, labels }) {
  const name = kind === 'h' ? 'HNSW' : 'IVF-PQ';
  const logLines = [];
  const upto = Math.min(step, R.events.length);
  for (let s = 0; s < upto; s++) {
    logLines.push({ n: s + 1, t: R.events[s].t, text: describe(kind, R.events[s], s, names, labels) });
  }
  if (view.done) logLines.push({ n: 'end', t: R.ms, text: `Done: ${K} pictures returned` });
  const mem = kind === 'h' ? prep.memH : prep.memI;
  return (
    <div className={`side ${kind}`}>
      <div className="side-head">
        <span className="name">{name}</span>
        <span className="phase">{phaseText(kind, view, prep.nlist)}</span>
      </div>
      <GraphCanvas kind={kind} prep={prep} view={view} />
      <div className="metrics">
        <Metric label="Time so far" value={view.ms.toFixed(3) + ' ms'} />
        <Metric label="Memory (index)" value={(mem / MB).toFixed(2) + ' MB'} />
        <Metric label="Operations" value={Math.round(view.ops).toLocaleString()} />
      </div>
      <h3 className="log-h">Steps</h3>
      <Log lines={logLines} />
    </div>
  );
}

function Log({ lines }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [lines.length]);
  return (
    <ol className="log" ref={ref}>
      {lines.length === 0 && <li className="empty">Press Start to see the steps.</li>}
      {lines.map((l, k) => (
        <li key={k}>
          <span className="ls">{l.n}</span>
          <span className="lt">{l.t.toFixed(3)} ms</span>
          <span className="lx">{l.text}</span>
        </li>
      ))}
    </ol>
  );
}

function Metric({ label, value }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
