import React, { useEffect, useState } from 'react';
import { CalendarDays, Search } from 'lucide-react';
import payrollService from '../../../../services/payrollService';
import { Card, Empty, Notice, Spinner, btnGhost, btnPrimary, fmtDate, inputCls } from '../../../employee/components/ui';
import { TYPE_LABEL, today } from './payrollUi';

const MAX_PERIOD_DAYS = 93; // the server refuses longer periods
const addDays = (ds, n) => new Date(new Date(`${ds}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const dayCount = (from, to) => Math.round((new Date(`${to}T12:00:00Z`) - new Date(`${from}T12:00:00Z`)) / 86400000) + 1;
const range = (from, to) => (from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`);

/** The ready-made periods: the last month, week (Mon to Sun) and day that are completely over. */
const presets = () => {
  const now = today();
  const monthEnd = addDays(`${now.slice(0, 7)}-01`, -1);
  const monday = addDays(now, -((new Date(`${now}T12:00:00Z`).getUTCDay() + 6) % 7));
  const yesterday = addDays(now, -1);
  return [
    { id: 'month', label: 'Last month', from: `${monthEnd.slice(0, 7)}-01`, to: monthEnd },
    { id: 'week', label: 'Last week', from: addDays(monday, -7), to: addDays(monday, -1) },
    { id: 'day', label: 'Yesterday', from: yesterday, to: yesterday },
  ];
};

const periodProblem = (from, to) => {
  if (!from || !to) return 'Choose both the "From" and "To" dates.';
  if (from > to) return `The "From" date (${fmtDate(from)}) is after the "To" date (${fmtDate(to)}). Swap or change them.`;
  if (to >= today()) return `The "To" date can be ${fmtDate(addDays(today(), -1))} at the latest, because payroll needs completed days.`;
  if (dayCount(from, to) > MAX_PERIOD_DAYS) return `A payroll period can be at most ${MAX_PERIOD_DAYS} days.`;
  return '';
};

/** Why this employee cannot be paid for the period (empty = can be paid). The server checks again. */
const blocker = (e, from, to) => {
  const s = e.salary;
  if (e.joiningDate && e.joiningDate > to) return `Joined on ${fmtDate(e.joiningDate)}, after this period`;
  // With a single salary version nothing earlier exists; a revised salary may have an earlier version covering the period.
  if (s.version === 1 && s.effectiveFrom > to) return `Salary starts on ${fmtDate(s.effectiveFrom)}, after this period`;
  if (s.effectiveTo && s.effectiveTo < from) return `Salary ended on ${fmtDate(s.effectiveTo)}`;
  return '';
};
const isFullMonths = (from, to) => from.endsWith('-01') && addDays(to, 1).endsWith('-01');
const weekday = (ds) => new Date(`${ds}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

/** True when a monthly salary paid on working days has only weekly offs to pay in the period, so it comes to nothing. */
const earnsNothing = (e, from, to) => {
  if (e.salary.monthlyBasis === 'CALENDAR_DAYS') return false;
  const offs = e.salary.weeklyOffDays || [];
  let day = [from, e.joiningDate, e.salary.version === 1 ? e.salary.effectiveFrom : null].filter(Boolean).sort().pop();
  const end = e.salary.effectiveTo && e.salary.effectiveTo < to ? e.salary.effectiveTo : to;
  for (; day <= end; day = addDays(day, 1)) if (!offs.includes(weekday(day))) return false;
  return true;
};

const partial = (e, from) => {
  const starts = [e.joiningDate, e.salary.version === 1 ? e.salary.effectiveFrom : null].filter((d) => d && d > from).sort().pop();
  return starts ? `Paid only from ${fmtDate(starts)}` : '';
};

const Step = ({ n, title, children }) => (
  <section className="flex gap-3">
    <span className="shrink-0 w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center">{n}</span>
    <div className="flex-1 min-w-0 flex flex-col gap-3">
      <h4 className="m-0 pt-1 text-sm font-extrabold text-slate-900">{title}</h4>
      {children}
    </div>
  </section>
);

export default function RunPayrollCard({ brandId, onDone, onOpenSetup }) {
  const [mode, setMode] = useState('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [emps, setEmps] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [dept, setDept] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    let live = true;
    setEmps(null); setSel(new Set()); setDept(''); setResult(null); setError('');
    payrollService.salaryList(brandId, { configured: 'YES', limit: 200 })
      .then((r) => { if (live) setEmps(r.employees); })
      .catch((e) => { if (live) { setEmps([]); setError(e.message); } });
    return () => { live = false; };
  }, [brandId]);

  const quick = presets();
  const chosen = quick.find((p) => p.id === mode);
  const { from, to } = chosen || custom;
  const problem = periodProblem(from, to);
  const reset = () => { setResult(null); setError(''); };

  const pick = (id) => {
    if (id === 'custom' && mode !== 'custom') setCustom({ from, to }); // start from what is on screen
    setMode(id); reset();
  };

  const list = (emps || []).map((e) => ({ ...e, blocked: problem ? '' : blocker(e, from, to), note: problem ? '' : partial(e, from) }));
  const depts = [...new Set(list.map((e) => e.department).filter(Boolean))].sort();
  const q = search.trim().toLowerCase();
  const shown = list
    .filter((e) => (!dept || e.department === dept) && (!q || `${e.name} ${e.employeeId}`.toLowerCase().includes(q)))
    .sort((a, b) => Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)));
  const selectable = shown.filter((e) => !e.blocked);
  const selected = list.filter((e) => !e.blocked && sel.has(e.id));
  const hidden = selected.filter((e) => !shown.some((s) => s.id === e.id)).length;
  const blockedCount = list.filter((e) => e.blocked).length;
  const allOn = selectable.length > 0 && selectable.every((e) => sel.has(e.id));
  const partMonth = problem || isFullMonths(from, to) ? [] : selected.filter((e) => e.salary.salaryType === 'MONTHLY');
  const unpaid = partMonth.filter((e) => earnsNothing(e, from, to));

  const toggle = (id) => { reset(); setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const toggleAll = () => { reset(); setSel((s) => { const n = new Set(s); selectable.forEach((e) => (allOn ? n.delete(e.id) : n.add(e.id))); return n; }); };

  const go = async () => {
    setBusy(true); reset();
    try {
      const r = await payrollService.generate(brandId, { employeeIds: selected.map((e) => e.id), periodFrom: from, periodTo: to });
      setResult(r); setSel(new Set()); onDone();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const chip = (on) => `text-left px-4 py-2.5 rounded-xl border cursor-pointer transition-colors ${on ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20' : 'border-slate-200 bg-white hover:bg-slate-50'}`;
  const setupButton = onOpenSetup && <button type="button" className={`${btnGhost} !px-3 !py-1.5 !text-xs`} onClick={onOpenSetup}>Open Salary setup</button>;
  const hint = problem ? 'Fix the dates in step 1.' : selected.length === 0 ? 'Select at least one employee in step 2.' : '';

  return (
    <Card title="Run payroll">
      <div className="space-y-6" data-testid="gen">
        <Step n={1} title="Which period are you paying for?">
          <div className="flex flex-wrap gap-2" data-testid="gen-freq">
            {quick.map((p) => (
              <button key={p.id} type="button" aria-pressed={mode === p.id} className={chip(mode === p.id)} onClick={() => pick(p.id)}>
                <span className="block text-sm font-bold text-slate-900">{p.label}</span>
                <span className="block text-xs text-slate-500">{range(p.from, p.to)}</span>
              </button>
            ))}
            <button type="button" aria-pressed={mode === 'custom'} className={chip(mode === 'custom')} onClick={() => pick('custom')}>
              <span className="block text-sm font-bold text-slate-900">Custom dates</span>
              <span className="block text-xs text-slate-500">Choose your own</span>
            </button>
          </div>
          {mode === 'custom' && (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-slate-500">From<input data-testid="gen-from" type="date" className={`${inputCls} mt-1`} value={custom.from} max={addDays(today(), -1)} onChange={(e) => { setCustom({ ...custom, from: e.target.value }); reset(); }} /></label>
              <label className="text-xs font-semibold text-slate-500">To<input data-testid="gen-to" type="date" className={`${inputCls} mt-1`} value={custom.to} min={custom.from || undefined} max={addDays(today(), -1)} onChange={(e) => { setCustom({ ...custom, to: e.target.value }); reset(); }} /></label>
            </div>
          )}
          {problem
            ? <Notice type="error">{problem}</Notice>
            : <p className="m-0 flex items-center gap-2 text-sm text-slate-700"><CalendarDays className="w-4 h-4 text-emerald-600" /> Paying for <strong>{range(from, to)}</strong> ({dayCount(from, to)} {dayCount(from, to) === 1 ? 'day' : 'days'})</p>}
        </Step>

        <Step n={2} title="Who should be paid?">
          {emps === null ? <Spinner /> : emps.length === 0 ? (
            <Empty><span className="block mb-3">No employee has a salary set up yet.</span>{setupButton}</Empty>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input aria-label="Search employee" className={`${inputCls} !pl-9`} placeholder="Search by name or employee ID" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <select aria-label="Department" data-testid="gen-dept" className={`${inputCls} !w-auto min-w-[180px]`} value={dept} onChange={(e) => setDept(e.target.value)}><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
              </div>
              {blockedCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl border bg-amber-50 border-amber-200 text-amber-800 text-sm">
                  <span>{blockedCount} employee(s) cannot be paid for this period. The reason is shown beside each name.</span>
                  {setupButton}
                </div>
              )}
              <div className="rounded-xl border border-slate-200 max-h-72 overflow-y-auto">
                <label className="flex items-center gap-3 px-3 py-2.5 bg-slate-50 text-xs font-bold text-slate-700 sticky top-0 border-b border-slate-200 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-emerald-600" data-testid="gen-all" checked={allOn} disabled={selectable.length === 0} onChange={toggleAll} />
                  Select all who can be paid ({selectable.length})
                  <span className="ml-auto text-emerald-700">{selected.length} selected{hidden ? ` (${hidden} hidden by search)` : ''}</span>
                </label>
                {shown.length === 0 && <Empty>No employee matches your search.</Empty>}
                {shown.map((e) => {
                  const on = !e.blocked && sel.has(e.id);
                  return (
                    <label key={e.id} data-testid="gen-emp" className={`flex items-center gap-3 px-3 py-2.5 border-t border-slate-100 ${e.blocked ? 'bg-slate-50/60 cursor-not-allowed' : `cursor-pointer hover:bg-slate-50 ${on ? '!bg-emerald-50/60' : ''}`}`}>
                      <input type="checkbox" className="w-4 h-4 accent-emerald-600" checked={on} disabled={Boolean(e.blocked)} onChange={() => toggle(e.id)} />
                      <span className="flex-1 min-w-0">
                        <span className={`block text-sm font-semibold ${e.blocked ? 'text-slate-400' : 'text-slate-900'}`}>{e.name}</span>
                        <span className="block text-xs text-slate-400">{[e.employeeId, e.department, TYPE_LABEL[e.salary.salaryType]].filter(Boolean).join(' · ')}</span>
                      </span>
                      {(e.blocked || e.note) && <span className="text-xs font-semibold text-amber-700 text-right">{e.blocked || e.note}</span>}
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </Step>

        <Step n={3} title="Calculate and review">
          <p className="m-0 text-xs text-slate-500">This only calculates salaries from attendance and approved leave. No money is paid: open each payroll below to check and approve it. A working day without attendance may be deducted as absent.</p>
          {partMonth.length > 0 && (
            <div role="alert" data-testid="gen-part-month">
              <Notice type="warn">
                <p className="m-0 font-bold">{partMonth.length} monthly {partMonth.length === 1 ? 'employee is' : 'employees are'} selected, but this period is not a full month.</p>
                <p className="m-0 mt-1 text-xs">Pay will cover only these days. A later payroll that includes any of them, such as the full month, will skip {partMonth.length === 1 ? 'this employee' : 'these employees'} unless this one is cancelled first.</p>
                {unpaid.length > 0 && <p className="m-0 mt-1 text-xs font-bold">Only weekly offs in this period, so pay would be ₹0 for: {unpaid.map((e) => e.name).join(', ')}.</p>}
              </Notice>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" data-testid="gen-go" data-perm="payroll.create" className={btnPrimary} disabled={busy || Boolean(hint)} onClick={go}>
              {busy ? 'Calculating…' : selected.length ? `Calculate payroll for ${selected.length} ${selected.length === 1 ? 'employee' : 'employees'}` : 'Calculate payroll'}
            </button>
            {hint && <span className="text-xs font-semibold text-slate-500">{hint}</span>}
          </div>
          {error && <Notice type="error">{error}</Notice>}
          {result && (
            <div data-testid="gen-result" className="space-y-2">
              {result.created > 0 && <Notice type="success">{result.created} payroll(s) calculated. Open them in the list below to review.</Notice>}
              {result.skipped > 0 && (
                <Notice type="warn">
                  <p className="m-0 font-bold">{result.skipped} employee(s) skipped</p>
                  {result.results.filter((r) => !r.ok).map((r) => <p key={r.employee} className="m-0 mt-1 text-xs" data-testid="gen-skip">{r.name}: {r.reason}</p>)}
                </Notice>
              )}
            </div>
          )}
        </Step>
      </div>
    </Card>
  );
}
