// Time complexity of each method, in terms of N (the number of pictures).
// Derived from the code in src/lib/engine.js: HNSW walks a layered graph, IVF-PQ opens about
// sqrt(N) boxes of about sqrt(N) pictures each. The fixed settings (M, efSearch, nprobe, code size)
// are left out of the expressions.
export default function Complexity({ prep, run }) {
  const f2 = v => v.toFixed(2) + ' ms';
  const f0 = v => Math.round(v).toLocaleString() + ' ms';
  return (
    <div>
      <table className="t cx">
        <thead>
          <tr><th>Time complexity</th><th className="h">HNSW</th><th className="i">IVF-PQ</th></tr>
        </thead>
        <tbody>
          <tr><td>Search (per query)</td><td><b>O(log N)</b></td><td><b>O(√N)</b></td></tr>
          <tr><td>Build (one-off)</td><td><b>O(N log N)</b></td><td><b>O(N √N)</b></td></tr>
        </tbody>
      </table>

      {prep && (
        <>
          <h3 className="sub">Measured in this session</h3>
          <table className="t cx">
            <thead>
              <tr><th>Time</th><th className="h">HNSW</th><th className="i">IVF-PQ</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Search (last run)</td>
                <td>{run ? f2(run.h.ms) : '—'}</td>
                <td>{run ? f2(run.i.ms) : '—'}</td>
              </tr>
              <tr>
                <td>Build ({prep.N.toLocaleString()} pictures)</td>
                <td>{f0(prep.buildH)}</td>
                <td>{f0(prep.buildI)}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <p className="small note">
        N is the number of pictures. Search time is for one query. Measured times are from this browser and
        only compare the two methods on this page, not on other machines.
      </p>
    </div>
  );
}
