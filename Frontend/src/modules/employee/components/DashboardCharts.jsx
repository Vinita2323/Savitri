import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ClipboardList, Wallet } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { fmtMoney } from '../../admin/employees/payroll/payrollUi';
import { Card, Notice, Spinner, fmtDuration, todayIST } from './ui';

/* Colours: validated as a set (colour-blind safe, in this order). Every value is also written out as text. */
const C = { onTime: '#008a17', late: '#f2a600', leave: '#257de0', absent: '#dc3c3d', half: '#6a4ce2', ink: '#191919', muted: '#666666', grid: '#e5e7eb' };
const PARTS = [
  { key: 'onTime', label: 'On time', color: C.onTime },
  { key: 'late', label: 'Late', color: C.late },
  { key: 'leave', label: 'Leave', color: C.leave },
  { key: 'absent', label: 'Absent', color: C.absent },
  { key: 'half', label: 'Half day', color: C.half },
];
/** counts.present already includes late days, so "on time" is what is left */
const partsOf = (c) => ({ onTime: Math.max(0, (c.present || 0) - (c.late || 0)), late: c.late || 0, leave: c.leave || 0, absent: c.absent || 0, half: c.halfDay || 0 });

const monthsBack = () => {
  const [y, m] = todayIST().slice(0, 7).split('-').map(Number);
  return [0, 1, 2].map((back) => {
    const d = new Date(Date.UTC(y, m - 1 - back, 1));
    return { value: d.toISOString().slice(0, 7), label: d.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }), short: d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }) };
  });
};

/** ring chart: segments with a 2px surface gap, the headline number in the middle */
const Donut = ({ parts, center, sub }) => {
  const total = PARTS.reduce((t, p) => t + parts[p.key], 0);
  const R = 52; const W = 16; const CIRC = 2 * Math.PI * R;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0" role="img" aria-label={`${center} ${sub}`}>
      <circle cx="70" cy="70" r={R} fill="none" stroke={C.grid} strokeWidth={W} />
      {total > 0 && PARTS.filter((p) => parts[p.key] > 0).map((p) => {
        const len = (parts[p.key] / total) * CIRC;
        const seg = <circle key={p.key} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth={W} strokeDasharray={`${Math.max(0, len - 2)} ${CIRC}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)"><title>{`${p.label}: ${parts[p.key]} day${parts[p.key] === 1 ? '' : 's'}`}</title></circle>;
        offset += len;
        return seg;
      })}
      <text x="70" y="68" textAnchor="middle" fontSize="28" fontWeight="700" fill={C.ink}>{center}</text>
      <text x="70" y="86" textAnchor="middle" fontSize="10" fill={C.muted}>{sub}</text>
    </svg>
  );
};

/** one stacked bar per month, same scale for all months */
const MonthBars = ({ rows, max }) => (
  <div className="space-y-2.5" data-testid="chart-trend">
    {rows.map((r) => {
      const total = PARTS.reduce((t, p) => t + r.parts[p.key], 0);
      return (
        <div key={r.value} className="flex items-center gap-2.5">
          <span className="w-8 shrink-0 text-xs font-semibold text-slate-600">{r.short}</span>
          <div className="flex-1 h-5 flex gap-0.5 rounded-md overflow-hidden bg-slate-100" role="img" aria-label={`${r.label}: ${PARTS.map((p) => `${r.parts[p.key]} ${p.label}`).join(', ')}`}>
            {PARTS.filter((p) => r.parts[p.key] > 0).map((p) => <div key={p.key} style={{ width: `${(r.parts[p.key] / max) * 100}%`, background: p.color }} title={`${r.label} · ${p.label}: ${r.parts[p.key]}`} />)}
          </div>
          <span className="w-9 shrink-0 text-right text-xs font-bold text-slate-800 tabular-nums">{total}<span className="font-medium text-slate-400"> d</span></span>
        </div>
      );
    })}
  </div>
);

export const AttendanceReport = () => {
  const months = useMemo(monthsBack, []);
  const [sel, setSel] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all(months.map((m) => employeePortalService.attendanceMonth(m.value))).then((r) => alive && setData(r)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [months]);

  const rows = data ? months.map((m, i) => ({ ...m, parts: partsOf(data[i].counts || {}) })).reverse() : [];
  const max = Math.max(1, ...rows.map((r) => PARTS.reduce((t, p) => t + r.parts[p.key], 0)));
  const cur = data?.[sel];
  const parts = cur ? partsOf(cur.counts || {}) : null;
  const total = parts ? PARTS.reduce((t, p) => t + parts[p.key], 0) : 0;

  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><BarChart3 className="w-4 h-4 text-slate-500" /> Attendance report</span>} action={<Link to="/employee/attendance" className="inline-block py-3 -my-3 pl-4 text-[13px] font-semibold text-emerald-700 no-underline">Details</Link>}>
      <div className="flex gap-1.5 mb-4" role="tablist" aria-label="Month">
        {months.map((m, i) => (
          <button key={m.value} type="button" role="tab" aria-selected={sel === i} data-testid={`rep-month-${i}`} onClick={() => setSel(i)} className={`flex-1 min-w-0 truncate rounded-full border px-2 py-1.5 text-xs font-semibold cursor-pointer ${sel === i ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'}`}>{i === 0 ? 'This month' : m.label.split(' ')[0]}</button>
        ))}
      </div>
      {error ? <Notice type="error">{error}</Notice> : !data ? <Spinner /> : (
        <div className="space-y-5">
          <div className="flex flex-col min-[380px]:flex-row items-center gap-3 min-[380px]:gap-4 sm:gap-6">
            <Donut parts={parts} center={cur.counts.present || 0} sub={cur.counts.present === 1 ? 'day present' : 'days present'} />
            <ul className="m-0 p-0 list-none w-full min-[380px]:w-auto flex-1 min-w-0 space-y-1.5" data-testid="chart-legend">
              {PARTS.map((p) => (
                <li key={p.key} className="flex items-center gap-2 text-[13px]">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} />
                  <span className="text-slate-600 flex-1 truncate">{p.label}</span>
                  <span className="font-bold text-slate-900 tabular-nums">{parts[p.key]}</span>
                  <span className="w-9 text-right text-xs text-slate-400 tabular-nums">{total ? `${Math.round((parts[p.key] / total) * 100)}%` : '0%'}</span>
                </li>
              ))}
              <li className="pt-1.5 mt-1 border-t border-slate-100 text-xs text-slate-500">Worked <strong className="text-slate-800">{fmtDuration(cur.totalWorkedMinutes)}</strong></li>
            </ul>
          </div>
          <div>
            <p className="m-0 mb-2 text-xs font-semibold text-slate-500">Last 3 months</p>
            <MonthBars rows={rows} max={max} />
          </div>
        </div>
      )}
    </Card>
  );
};

/** horizontal bars, one per task state, value written at the end of the bar */
export const TaskReport = ({ tasks }) => {
  const rows = [
    { label: 'Pending', value: tasks.pending || 0, color: C.late },
    { label: 'In progress', value: tasks.inProgress || 0, color: C.half },
    { label: 'In review', value: tasks.underReview || 0, color: C.leave },
    { label: 'Done', value: tasks.completed || 0, color: C.onTime },
    { label: 'Overdue', value: tasks.overdue || 0, color: C.absent },
  ];
  const max = Math.max(1, ...rows.map((r) => r.value));
  const done = tasks.total ? Math.round(((tasks.completed || 0) / tasks.total) * 100) : 0;
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><ClipboardList className="w-4 h-4 text-slate-500" /> Task report</span>} action={<Link to="/employee/tasks" className="inline-block py-3 -my-3 pl-4 text-[13px] font-semibold text-emerald-700 no-underline">View all</Link>}>
      {tasks.total === 0 ? <p className="m-0 text-sm text-slate-500 text-center py-4">No tasks assigned yet.</p> : (
        <>
          <div className="flex items-baseline justify-between mb-3">
            <p className="m-0 text-xs text-slate-500">{tasks.total} assigned</p>
            <p className="m-0 text-xs text-slate-500"><strong className="text-slate-900 text-sm">{done}%</strong> completed</p>
          </div>
          <div className="space-y-2.5" data-testid="chart-tasks">
            {rows.map((r) => (
              <div key={r.label} className="flex items-center gap-2.5">
                <span className="w-[74px] shrink-0 text-xs font-semibold text-slate-600">{r.label}</span>
                <div className="flex-1 h-4 rounded-md bg-slate-100 overflow-hidden"><div className="h-full rounded-md" style={{ width: r.value ? `${Math.max(4, (r.value / max) * 100)}%` : 0, background: r.color }} title={`${r.label}: ${r.value}`} /></div>
                <span className="w-6 shrink-0 text-right text-xs font-bold text-slate-800 tabular-nums">{r.value}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
};

/** net pay of the latest salary slips as columns */
export const SalaryReport = () => {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    employeePortalService.salaryPayrolls().then((r) => alive && setRows((r.payrolls || []).filter((p) => p.netPaise > 0).slice(0, 6).reverse())).catch(() => alive && setRows([]));
    return () => { alive = false; };
  }, []);
  if (!rows || rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.netPaise));
  const compact = (p) => { const n = p / 100; return n >= 100000 ? `₹${(n / 100000).toFixed(1).replace(/\.0$/, '')}L` : n >= 1000 ? `₹${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `₹${Math.round(n)}`; };
  const monthOf = (p) => new Date(`${(p.periodTo || p.periodFrom).slice(0, 7)}-01T12:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><Wallet className="w-4 h-4 text-slate-500" /> Salary report</span>} action={<Link to="/employee/salary" className="inline-block py-3 -my-3 pl-4 text-[13px] font-semibold text-emerald-700 no-underline">Details</Link>}>
      <p className="m-0 mb-2 text-xs text-slate-500">Net pay, last {rows.length} salary slip{rows.length === 1 ? '' : 's'}</p>
      <div className="flex items-end gap-2 h-36" data-testid="chart-salary">
        {rows.map((r) => (
          <div key={r.id} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1" title={`${monthOf(r)}: ${fmtMoney(r.netPaise)}`}>
            <span className="text-[11px] font-bold text-slate-800 tabular-nums">{compact(r.netPaise)}</span>
            <div className="w-full max-w-[44px] rounded-t-md" style={{ height: `${Math.max(6, (r.netPaise / max) * 100)}%`, background: C.onTime }} />
            <span className="text-[11px] text-slate-500">{monthOf(r)}</span>
          </div>
        ))}
      </div>
    </Card>
  );
};
