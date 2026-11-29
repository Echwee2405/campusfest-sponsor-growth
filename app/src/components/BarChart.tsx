"use client";
// Single-series bar charts (one hue, so no legend). Hover shows a tooltip; a table view is offered beside.
import { useState } from "react";

export interface Bar { label: string; value: number; display: string; detail?: string; dim?: boolean }

export function HBarChart({ bars, title }: { bars: Bar[]; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const rowH = 30, labelW = 170, valueW = 70, W = 640, H = bars.length * rowH;
  const plotW = W - labelW - valueW;
  return (
    <div className="chart" role="img" aria-label={title}>
      <svg viewBox={`0 0 ${W} ${H}`}>
        {bars.map((b, i) => {
          const w = Math.max(b.value > 0 ? 4 : 0, (b.value / max) * plotW);
          const y = i * rowH + 6;
          return (
            <g key={b.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <text x={labelW - 8} y={y + 13} textAnchor="end" className="label-text">{b.label}</text>
              <rect x={labelW} y={y} width={w} height={18} rx={4} className={`bar${b.dim ? " dim" : ""}${hover === i ? " active" : ""}`} />
              <text x={labelW + w + 6} y={y + 13} className="label-text">{b.display}</text>
              <rect x={0} y={i * rowH} width={W} height={rowH} className="hit" />
            </g>
          );
        })}
      </svg>
      {hover !== null && bars[hover]?.detail && (
        <div className="tooltip" style={{ left: "50%", top: `${((hover * rowH) / H) * 100}%` }}>{bars[hover]!.detail}</div>
      )}
    </div>
  );
}

export function VBarChart({ bars, title, height = 160 }: { bars: Bar[]; title: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const W = 640, H = height, pad = 22, n = Math.max(1, bars.length);
  const slot = (W - 30) / n, bw = Math.max(4, Math.min(28, slot - 6));
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <div className="chart" role="img" aria-label={title}>
      <svg viewBox={`0 0 ${W} ${H + pad}`}>
        {ticks.map((t) => {
          const y = H - (t / max) * (H - 10);
          return <g key={t}><line x1={30} x2={W} y1={y} y2={y} className="grid-line" /><text x={24} y={y + 4} textAnchor="end" className="axis-text">{t}</text></g>;
        })}
        {bars.map((b, i) => {
          const h = (b.value / max) * (H - 10);
          const x = 30 + i * slot + (slot - bw) / 2;
          return (
            <g key={b.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x} y={H - h} width={bw} height={Math.max(0, h)} rx={3} className={`bar${hover === i ? " active" : ""}`} />
              {(i % Math.ceil(n / 8) === 0) && <text x={x + bw / 2} y={H + 15} textAnchor="middle" className="axis-text">{b.label}</text>}
              <rect x={30 + i * slot} y={0} width={slot} height={H} className="hit" />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: `${((30 + (hover + 0.5) * slot) / W) * 100}%`, top: "10%" }}>{bars[hover]!.detail ?? `${bars[hover]!.label}: ${bars[hover]!.display}`}</div>
      )}
    </div>
  );
}
