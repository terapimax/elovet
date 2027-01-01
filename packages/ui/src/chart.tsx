import { useLayoutEffect, useRef, useState } from 'react';
import { kg, plainDate } from './format.ts';

type P = { kg: number; measured_on: string; source: string };
/** Evolução do peso: uma série, com leitura por toque, mouse ou teclado. */
export function WeightChart({ data }: { data: P[] }) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null); const [W, setW] = useState(600); const few = data.length < 2;
  // O desenho usa a largura real, para o texto ter o mesmo tamanho no celular e no computador.
  useLayoutEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => setW(Math.max(240, el.clientWidth))); o.observe(el); setW(Math.max(240, el.clientWidth)); return () => o.disconnect(); }, [few]);
  if (few) return null;
  const H = 220, L = 44, R = 16, T = 20, B = 30;
  const t = data.map((d) => Date.parse(d.measured_on)); const v = data.map((d) => d.kg);
  const lo = Math.min(...v), hi = Math.max(...v); const raw = Math.max(hi - lo, hi * 0.08) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const y0 = Math.max(0, Math.floor((lo - step * 0.3) / step) * step), y1 = Math.ceil((hi + step * 0.3) / step) * step;
  const span = t.at(-1)! - t[0]!;
  const x = (i: number) => L + (span ? (t[i]! - t[0]!) / span : i / (data.length - 1)) * (W - L - R); const y = (k: number) => T + (1 - (k - y0) / (y1 - y0)) * (H - T - B);
  const ticks = Array.from({ length: Math.round((y1 - y0) / step) + 1 }, (_, i) => y0 + i * step);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.kg).toFixed(1)}`).join('');
  const i = at ?? data.length - 1; const p = data[i]!;
  const near = (px: number) => data.reduce((b, _, j) => (Math.abs(x(j) - px) < Math.abs(x(b) - px) ? j : b), 0);
  return (
    <figure className="chart" ref={box}>
      <figcaption><strong>{kg(p.kg)}</strong><span>{plainDate(p.measured_on)}{p.source === 'tutor' ? ', medido em casa' : ', medido na clínica'}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`Peso de ${kg(v[0]!)} em ${plainDate(data[0]!.measured_on)} até ${kg(v.at(-1)!)} em ${plainDate(data.at(-1)!.measured_on)}`}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(near(((e.clientX - r.left) / r.width) * W)); }} onPointerLeave={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') setAt(Math.max(0, i - 1)); if (e.key === 'ArrowRight') setAt(Math.min(data.length - 1, i + 1)); }}>
        {ticks.map((k) => <g key={k}><line className="grid" x1={L} x2={W - R} y1={y(k)} y2={y(k)} /><text x={L - 8} y={y(k) + 4} textAnchor="end">{k.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</text></g>)}
        <text x={L} y={H - 8}>{plainDate(data[0]!.measured_on)}</text><text x={W - R} y={H - 8} textAnchor="end">{plainDate(data.at(-1)!.measured_on)}</text>
        {at !== null && <line className="cross" x1={x(i)} x2={x(i)} y1={T} y2={H - B} />}
        <path d={line} /><circle cx={x(i)} cy={y(p.kg)} r="5.5" />
      </svg>
    </figure>
  );
}
