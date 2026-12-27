const fmtMB = b => (b / 1048576).toFixed(2) + ' MB';
const fmtInt = n => Math.round(n).toLocaleString();

/* one pair of horizontal bars; lower is better unless `higherBetter` */
function Bars({ title, unit, a, b, fmt }) {
  const mx = Math.max(a, b, 1e-9);
  const row = (label, v, cls) => (
    <div className="barrow">
      <span>{label}</span>
      <div className="bar"><i className={cls} style={{ width: `${(v / mx * 100).toFixed(1)}%` }} /></div>
      <b>{fmt(v)}</b>
    </div>
  );
  const better = a === b ? 'Tie' : (a < b ? 'HNSW' : 'IVF-PQ');
  return (
    <div className="chart">
      <h3>{title}</h3>
      {row('HNSW', a, 'f-h')}
      {row('IVF-PQ', b, 'f-i')}
      <p className="small">Better: <b>{better}</b>{unit ? ` (${unit})` : ''}</p>
    </div>
  );
}

function Answers({ prep, ids, truth, queryLabel }) {
  return (
    <div className="thumbs">
      {ids.map((id, k) => {
        return (
          <figure key={k} className={truth.includes(id) ? 'hit' : 'miss'}>
            <img src={prep.ds.urls[id]} alt="" />
            <figcaption>
              {prep.ds.names[prep.ds.labels[id]]}
              {!truth.includes(id) && <span className="missnote"><br />not in exact top 10</span>}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

export default function Results({ s, prep, queryLabel }) {
  const truth = prep.truth;
  const hasLabel = queryLabel !== null;
  const sameKind = ids => ids.filter(id => prep.ds.labels[id] === queryLabel).length;
  const rows = [
    ['Search time (total)', s.h.ms.toFixed(2) + ' ms', s.i.ms.toFixed(2) + ' ms', s.h.ms < s.i.ms ? 'HNSW' : s.i.ms < s.h.ms ? 'IVF-PQ' : 'Tie'],
    ['Memory (index size)', fmtMB(s.h.mem), fmtMB(s.i.mem), s.h.mem < s.i.mem ? 'HNSW' : s.i.mem < s.h.mem ? 'IVF-PQ' : 'Tie'],
    ['Operations (distance checks)', fmtInt(s.h.ops), fmtInt(s.i.ops), s.h.ops < s.i.ops ? 'HNSW' : s.i.ops < s.h.ops ? 'IVF-PQ' : 'Tie'],
    ['Answers matching exact top 10', `${s.h.match} / 10`, `${s.i.match} / 10`, s.h.match > s.i.match ? 'HNSW' : s.i.match > s.h.match ? 'IVF-PQ' : 'Tie'],
    ['Build time (one-off)', s.buildH.toFixed(0) + ' ms', s.buildI.toFixed(0) + ' ms', s.buildH < s.buildI ? 'HNSW' : s.buildI < s.buildH ? 'IVF-PQ' : 'Tie'],
  ];
  if (hasLabel) {
    const a = sameKind(s.h.ids), b = sameKind(s.i.ids);
    rows.splice(4, 0, ['Same class as your picture', `${a} / 10`, `${b} / 10`, a > b ? 'HNSW' : b > a ? 'IVF-PQ' : 'Tie']);
  }
  return (
    <div>
      <table className="t">
        <thead><tr><th>Metric</th><th className="h">HNSW</th><th className="i">IVF-PQ</th><th>Better</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td><b>{r[3]}</b></td></tr>
          ))}
        </tbody>
      </table>

      <div className="charts">
        <Bars title="Search time" unit="ms, lower is better" a={s.h.ms} b={s.i.ms} fmt={v => v.toFixed(2) + ' ms'} />
        <Bars title="Memory" unit="MB, lower is better" a={s.h.mem} b={s.i.mem} fmt={fmtMB} />
        <Bars title="Operations" unit="lower is better" a={s.h.ops} b={s.i.ops} fmt={fmtInt} />
      </div>

      <h3 className="sub">Final output: top 10 pictures found</h3>
      <p className="small">
        The exact answer (a full check of every picture) comes first, then each method's answer.
        Faded pictures are not in the exact top 10.
      </p>
      <h4 className="sub-s">Exact</h4>
      <Answers prep={prep} ids={truth} truth={truth} queryLabel={queryLabel} />
      <h4 className="sub-s h">HNSW</h4>
      <Answers prep={prep} ids={s.h.ids} truth={truth} queryLabel={queryLabel} />
      <h4 className="sub-s i">IVF-PQ</h4>
      <Answers prep={prep} ids={s.i.ids} truth={truth} queryLabel={queryLabel} />
    </div>
  );
}
