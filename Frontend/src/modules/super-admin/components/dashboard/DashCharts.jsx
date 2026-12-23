import React, { useMemo, useRef, useState } from 'react';

/* Colours: the first slots of the validated categorical palette, always in this order (blue, orange, aqua, yellow).
   Every chart also writes its numbers out as text (legend values, labels, or a "table" view), so colour is never the only cue. */
export const C = { blue: '#257de0', orange: '#f47230', aqua: '#00b894', yellow: '#f2a600', ink: '#191919', muted: '#666666', grid: '#e8eaee', surface: '#ffffff', track: '#eef0f3' };

export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const inrCompact = (n) => {
  const v = Math.abs(Number(n) || 0);
  const sign = Number(n) < 0 ? '-' : '';
  if (v >= 1e7) return `${sign}₹${(v / 1e7).toFixed(v >= 1e8 ? 0 : 1)}Cr`;
  if (v >= 1e5) return `${sign}₹${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)}L`;
  if (v >= 1e3) return `${sign}₹${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}K`;
  return `${sign}₹${Math.round(v)}`;
};
export const num = (n) => Number(n || 0).toLocaleString('en-IN');

export const ChartCard = ({ title, subtitle, right, children, className = '', table }) => (
  <section className={`bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 min-w-0 ${className}`}>
    <div className="flex items-start justify-between gap-3 mb-3">
      <div className="min-w-0">
        <h3 className="m-0 text-[15px] font-extrabold text-slate-900">{title}</h3>
        {subtitle && <p className="m-0 mt-0.5 text-[12.5px] text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </div>
    {children}
    {table && (
      <details className="mt-3 text-[12.5px]">
        <summary className="cursor-pointer font-semibold text-slate-500 select-none">View as table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead><tr>{table.head.map((h) => <th key={h} className="py-1.5 pr-3 font-semibold text-slate-500 border-b border-slate-200">{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="py-1.5 pr-3 text-slate-800 border-b border-slate-100">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    )}
  </section>
);

export const Legend = ({ items }) => (
  <ul className="m-0 p-0 list-none flex flex-wrap gap-x-4 gap-y-1.5">
    {items.map((i) => (
      <li key={i.label} className="flex items-center gap-1.5 text-[12.5px] text-slate-700">
        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: i.color }} />{i.label}{i.value !== undefined && <b className="text-slate-900">{i.value}</b>}
      </li>
    ))}
  </ul>
);

export const Empty = ({ children = 'No data yet' }) => <div className="h-32 flex items-center justify-center text-[13px] text-slate-400">{children}</div>;

/** Line over time with a soft area, a few y gridlines, and a crosshair + tooltip that follows the pointer. */
export const TrendChart = ({ points, valueKey, format, color = C.blue, height = 210 }) => {
  const W = 640; const H = height; const L = 46; const R = 10; const T = 10; const B = 26;
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const vals = points.map((p) => Number(p[valueKey]) || 0);
  const max = Math.max(...vals, 0);
  const nice = (m) => { const p = 10 ** Math.floor(Math.log10(m)); const f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
  const top = max <= 0 ? (valueKey === 'revenue' ? 1000 : 4) : nice(max);
  const x = (i) => L + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(vals[i]).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${H - B} L${x(0)},${H - B} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(points.length - 1, Math.round(((px - L) / (W - L - R)) * (points.length - 1)))));
  };
  const hp = hover !== null ? points[hover] : null;
  const label = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const every = Math.ceil(points.length / 6);
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={`${valueKey} over the last ${points.length} days`} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (<g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={C.grid} strokeWidth="1" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.muted}>{format(t, true)}</text></g>))}
        {points.map((p, i) => (i % every === 0 || i === points.length - 1) && <text key={p.date} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={C.muted}>{label(p.date)}</text>)}
        <path d={area} fill={color} opacity="0.12" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {hp && <g><line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={C.muted} strokeDasharray="3 3" /><circle cx={x(hover)} cy={y(vals[hover])} r="5" fill={color} stroke={C.surface} strokeWidth="2" /></g>}
      </svg>
      {hp && (
        <div className="absolute pointer-events-none top-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-md text-[12px]" style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) > W * 0.7 ? '-105%' : '8px'})` }}>
          <div className="font-semibold text-slate-500">{label(hp.date)}</div>
          <div className="font-extrabold text-slate-900">{format(hp[valueKey])}</div>
          {valueKey === 'revenue' ? <div className="text-slate-500">{hp.orders} orders</div> : <div className="text-slate-500">{inr(hp.revenue)} revenue</div>}
        </div>
      )}
    </div>
  );
};

/** Ring with the total in the middle; the legend carries every value as text. */
export const Donut = ({ parts, center, sub }) => {
  const total = parts.reduce((t, p) => t + p.value, 0);
  const R = 50; const W = 17; const CIRC = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0" role="img" aria-label={`${center} ${sub}`}>
        <circle cx="70" cy="70" r={R} fill="none" stroke={C.track} strokeWidth={W} />
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
          const len = (p.value / total) * CIRC;
          const el = <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth={W} strokeDasharray={`${Math.max(0, len - 2.5)} ${CIRC}`} strokeDashoffset={-off} transform="rotate(-90 70 70)"><title>{`${p.label}: ${p.value}`}</title></circle>;
          off += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="24" fontWeight="800" fill={C.ink}>{center}</text>
        <text x="70" y="85" textAnchor="middle" fontSize="11" fill={C.muted}>{sub}</text>
      </svg>
      <ul className="m-0 p-0 list-none space-y-1.5 min-w-[140px] flex-1">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-3 text-[13px]">
            <span className="flex items-center gap-2 text-slate-700"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} />{p.label}</span>
            <span className="font-bold text-slate-900">{num(p.value)}{total > 0 && <span className="ml-1.5 font-medium text-slate-400">{Math.round((p.value / total) * 100)}%</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Horizontal bars with the value written at the end of each bar. */
export const HBars = ({ rows, color = C.blue, format = num }) => {
  const max = Math.max(...rows.map((r) => r.value), 1);
  if (!rows.length) return <Empty />;
  return (
    <ul className="m-0 p-0 list-none space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-[13px] mb-1"><span className="text-slate-700 truncate" title={r.label}>{r.label}</span><b className="text-slate-900 shrink-0">{format(r.value)}</b></div>
          <div className="h-2 rounded-full" style={{ background: C.track }}><div className="h-2 rounded-full" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.color || color }} /></div>
        </li>
      ))}
    </ul>
  );
};

/** One bar split into labelled parts (a share of a whole), with the numbers below. */
export const SplitBar = ({ parts }) => {
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div>
      <div className="flex h-3 rounded-full overflow-hidden gap-0.5" style={{ background: C.track }} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.value}`} />)}
      </div>
      <div className="mt-2.5"><Legend items={parts.map((p) => ({ label: `${p.label} `, color: p.color, value: num(p.value) }))} /></div>
    </div>
  );
};

/** Stacked columns per month with a hover tooltip; heights are the sum of the series. */
export const StackedColumns = ({ rows, series, format }) => {
  const W = 560; const H = 210; const L = 48; const T = 8; const B = 26;
  const [hover, setHover] = useState(null);
  const totals = rows.map((r) => series.reduce((t, s) => t + (r[s.key] || 0), 0));
  const max = Math.max(...totals, 1);
  const p = 10 ** Math.floor(Math.log10(max)); const f = max / p;
  const top = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  const slot = (W - L - 8) / rows.length; const bw = Math.min(46, slot * 0.6);
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const mlabel = (k) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Purchases by month" onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((f2) => (<g key={f2}><line x1={L} x2={W - 8} y1={y(f2 * top)} y2={y(f2 * top)} stroke={C.grid} /><text x={L - 6} y={y(f2 * top) + 4} textAnchor="end" fontSize="11" fill={C.muted}>{format(f2 * top, true)}</text></g>))}
        {rows.map((r, i) => {
          const cx = L + slot * i + slot / 2; let acc = 0;
          return (
            <g key={r.month} onMouseEnter={() => setHover(i)}>
              <rect x={cx - slot / 2} y={T} width={slot} height={H - T - B} fill="transparent" />
              {series.map((s) => { const v = r[s.key] || 0; if (!v) return null; const y1 = y(acc + v); const h = y(acc) - y1; acc += v; return <rect key={s.key} x={cx - bw / 2} y={y1} width={bw} height={Math.max(0, h - 2)} rx="3" fill={s.color} />; })}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill={C.muted}>{mlabel(r.month)}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="absolute pointer-events-none top-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-md text-[12px]" style={{ left: `${((L + slot * hover + slot / 2) / W) * 100}%`, transform: `translateX(${hover > rows.length / 2 ? '-105%' : '10px'})` }}>
          <div className="font-semibold text-slate-500">{new Date(`${rows[hover].month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</div>
          {series.map((s) => <div key={s.key} className="flex justify-between gap-4"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: s.color }} />{s.label}</span><b>{format(rows[hover][s.key] || 0)}</b></div>)}
          <div className="mt-1 pt-1 border-t border-slate-100 flex justify-between gap-4"><span>Total</span><b>{format(totals[hover])}</b></div>
        </div>
      )}
    </div>
  );
};

export const Kpi = ({ icon: Icon, label, value, hint, tone = 'bg-sky-50 text-sky-700', onClick }) => (
  <button type="button" onClick={onClick} disabled={!onClick} className={`text-left bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 min-w-0 ${onClick ? 'cursor-pointer hover:border-slate-300 hover:shadow-sm' : 'cursor-default'} transition`}>
    <span className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center ${tone}`}><Icon className="w-5 h-5" /></span>
    <span className="min-w-0">
      <span className="block text-[12px] font-semibold uppercase tracking-wide text-slate-500 truncate">{label}</span>
      <span className="block text-[22px] leading-tight font-extrabold text-slate-900 truncate">{value}</span>
      {hint && <span className="block text-[12px] text-slate-500 truncate">{hint}</span>}
    </span>
  </button>
);

export const useSeriesTotals = (series, key) => useMemo(() => series.reduce((t, d) => t + (Number(d[key]) || 0), 0), [series, key]);

/** Smooth line with markers for a few labelled points (e.g. months). rows: [{label, value}] */
export const LineMonths = ({ rows, format = inrCompact, color = C.aqua, height = 220 }) => {
  const [hover, setHover] = useState(null);
  const W = 640; const H = height; const L = 52; const R = 18; const T = 14; const B = 28;
  const vals = rows.map((r) => Number(r.value) || 0);
  const max = Math.max(...vals, 0);
  const nice = (m) => { if (m <= 0) return 100; const p = 10 ** Math.floor(Math.log10(m)); const f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
  const top = nice(max);
  const x = (i) => L + (rows.length <= 1 ? (W - L - R) / 2 : (i / (rows.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const pts = rows.map((r, i) => [x(i), y(vals[i])]);
  // smooth path (catmull-rom -> bezier)
  const path = pts.map((p, i) => {
    if (!i) return `M${p[0]},${p[1]}`;
    const p0 = pts[i - 2] || pts[i - 1]; const p1 = pts[i - 1]; const p3 = pts[i + 1] || p;
    const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6]; const c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
    return `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  }).join(' ');
  const area = `${path} L${pts[pts.length - 1][0]},${H - B} L${pts[0][0]},${H - B} Z`;
  const gid = `lm-${color.replace('#', '')}`;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Monthly values" onMouseLeave={() => setHover(null)}>
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.28" /><stop offset="100%" stopColor={color} stopOpacity="0.02" /></linearGradient></defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t * top)} y2={y(t * top)} stroke={C.grid} strokeDasharray={t ? '3 4' : ''} /><text x={L - 8} y={y(t * top) + 4} textAnchor="end" fontSize="11" fill={C.muted}>{format(t * top)}</text></g>)}
        <path d={area} fill={`url(#${gid})`} />
        <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {rows.map((r, i) => (
          <g key={r.label} onMouseEnter={() => setHover(i)}>
            <rect x={x(i) - (W - L - R) / rows.length / 2} y={T} width={(W - L - R) / rows.length} height={H - T - B} fill="transparent" />
            {hover === i && <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} stroke={C.muted} strokeDasharray="3 3" />}
            <circle cx={x(i)} cy={y(vals[i])} r={hover === i ? 6 : 4.5} fill={C.surface} stroke={color} strokeWidth="2.5" />
            <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11.5" fill={C.muted}>{r.label}</text>
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="absolute pointer-events-none top-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-md text-[12px]" style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) > W * 0.7 ? '-105%' : '8px'})` }}>
          <div className="font-semibold text-slate-500">{rows[hover].label}</div>
          <div className="font-extrabold text-slate-900">{inr(vals[hover])}</div>
        </div>
      )}
    </div>
  );
};
