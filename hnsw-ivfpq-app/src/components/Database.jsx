import { useEffect, useRef } from 'react';

const COLS = 40, CELL = 18;

/* Shows every picture in the database (the real dataset pictures).
   highlights: [{ ids, color }] outlines pictures (used for the final answers). */
export default function Database({ ds, highlights }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !ds) return;
    const rows = Math.ceil(ds.N / COLS);
    c.width = COLS * CELL; c.height = rows * CELL;
    const g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true;
    for (let i = 0; i < ds.N; i++) {
      g.drawImage(ds.imgs[i], (i % COLS) * CELL + 1, Math.floor(i / COLS) * CELL + 1, CELL - 2, CELL - 2);
    }
    (highlights || []).forEach(h => {
      g.strokeStyle = h.color; g.lineWidth = 2; g.setLineDash(h.dash || []);
      h.ids.forEach(i => g.strokeRect((i % COLS) * CELL + 0.5, Math.floor(i / COLS) * CELL + 0.5, CELL - 1, CELL - 1));
      g.setLineDash([]);
    });
  }, [ds, highlights]);
  return <canvas ref={ref} className="db" aria-label="database pictures" />;
}
