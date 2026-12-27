import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const base = 'C:\\Users\\tahaz\\AppData\\Local\\Temp\\claude\\s\\509048291169\\scratchpad\\report\\';
const out = base + 'shots\\';
mkdirSync(out, { recursive: true });
const prof = base + 'prof_' + Date.now();
const port = 9777;
const p = spawn(edge, ['--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, '--window-size=1280,900', 'http://127.0.0.1:5173/']);
await new Promise(r => setTimeout(r, 3000));
let pages = [];
for (let k = 0; k < 20 && !pages.length; k++) { try { pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(t => t.type === 'page' && t.url.includes('5173')); } catch {} if (!pages.length) await new Promise(r => setTimeout(r, 500)); }
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.result.value;
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
for (let w = 0; w < 60 && !(await ev(`!!document.querySelector('.samples')`)); w++) await sleep(500);
await ev("window.__e='none';window.addEventListener('error',e=>window.__e=e.message);window.addEventListener('unhandledrejection',e=>window.__e='REJ '+(e.reason&&e.reason.message||e.reason))");
await sleep(500);
// choose the truck sample
await ev(`[...document.querySelectorAll('.sample')].find(b => b.querySelector('span') && b.querySelector('span').textContent === 'truck').click()`);
await sleep(400);
// elements screenshot: rect of an element relative to document
const shot = async (name, selector, pad = 8) => {
  const r = await ev(`(() => { const el = ${selector}; el.scrollIntoView({block:'start'}); const b = el.getBoundingClientRect(); return {x:b.left, y:b.top + window.scrollY, w:b.width, h:b.height}; })()`);
  await sleep(250);
  const r2 = await ev(`(() => { const el = ${selector}; const b = el.getBoundingClientRect(); return {x:b.left, y:b.top + window.scrollY, w:b.width, h:b.height}; })()`);
  const clip = { x: Math.max(0, r2.x - pad), y: Math.max(0, r2.y - pad), width: Math.min(1280, r2.w + 2 * pad), height: r2.h + 2 * pad, scale: 1 };
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
  writeFileSync(out + name, Buffer.from(res.result.data, 'base64'));
  console.log('shot', name, JSON.stringify(clip));
};
await shot('01_pick_truck.png', `document.querySelectorAll('section.panel')[0]`);
// run
await ev(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Run').click()`);
for (let t = 0; t < 240 && !(await ev(`!!document.querySelector('.race')`)); t++) await sleep(500);
console.log('status at race', await ev(`document.querySelector('.status').textContent`));
await sleep(500);
await shot('02_database.png', `document.querySelectorAll('section.panel')[1]`);
// pause part-way through the replay
let paused = false;
for (let t = 0; t < 400 && !paused; t++) {
  const s = await ev(`(document.querySelector('.step-label')||{}).textContent || ''`);
  const m = s.match(/Step (\d+) of (\d+)/);
  if (m && +m[1] >= 0.3 * +m[2]) { await ev(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Pause').click()`); paused = true; console.log('paused at', s); }
  else await sleep(200);
}
await sleep(300);
await shot('03_race_midway.png', `document.querySelector('.race')`, 6);
// let it finish
await ev(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Start') && [...document.querySelectorAll('button')].find(b => b.textContent === 'Start').click()`);
let done = false;
for (let t = 0; t < 600 && !done; t++) { await sleep(500); done = await ev(`!!document.querySelector('table.t')`); }
console.log('results shown', done, 'errors', await ev(`window.__e`));
await sleep(800);
const table = await ev(`[...document.querySelectorAll('table.t tbody tr')].map(r=>[...r.children].map(c=>c.textContent))`);
const logs = await ev(`[...document.querySelectorAll('.log')].map(l => [...l.querySelectorAll('li')].map(li => li.innerText.replace(/\\n/g,' | ')))`);
const captions = await ev(`[...document.querySelectorAll('.thumbs')].map(t => [...t.querySelectorAll('figcaption')].map(f => f.innerText.replace(/\\n/g,' ')))`);
const phases = await ev(`[...document.querySelectorAll('.phase')].map(x=>x.textContent)`);
const steps = await ev(`(document.querySelector('.step-label')||{}).textContent`);
writeFileSync(base + 'run_data.json', JSON.stringify({ table, logs, captions, phases, steps }, null, 1));
await shot('04_race_end.png', `document.querySelector('.race')`, 6);
await shot('05_results_table.png', `document.querySelectorAll('section.panel')[3]`);
await shot('06_complexity.png', `document.querySelectorAll('section.panel')[document.querySelectorAll('section.panel').length - 1]`);
await shot('07_database_end.png', `document.querySelectorAll('section.panel')[1]`);
ws.close(); p.kill();
console.log('done');
