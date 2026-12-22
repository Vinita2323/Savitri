import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarCheck, ChevronRight, Plus, X } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { Notice, btnGhost, btnPrimary, fmtDate, inputCls, todayIST } from './ui';

const PRIO = { Low: 'bg-slate-100 text-slate-600', Medium: 'bg-sky-100 text-sky-700', High: 'bg-amber-100 text-amber-800', Urgent: 'bg-rose-100 text-rose-700' };
const addDaysStr = (ds, n) => new Date(new Date(`${ds}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

/** The employee adds a task for themself. Admins see it on their Tasks page marked "Added by employee". */
export function SelfTaskForm({ onSaved, onCancel, compact = false }) {
  const [f, setF] = useState({ title: '', priority: 'Medium', dueDate: todayIST() });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (f.title.trim().length < 3) return setError('Write what you will work on.');
    setBusy(true);
    try { const r = await employeePortalService.addSelfTask(f); onSaved(r.task); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className={`flex flex-col gap-3 ${compact ? '' : 'p-1'}`} data-testid="self-task-form">
      {error && <Notice type="error">{error}</Notice>}
      <label className="block"><span className="block text-xs font-semibold text-slate-600 mb-1.5">What will you work on today? *</span>
        <input className={inputCls} value={f.title} onChange={set('title')} maxLength={150} placeholder="e.g. Collect dung from Rampur farmers" data-testid="self-title" autoFocus /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="block text-xs font-semibold text-slate-600 mb-1.5">Priority</span>
          <select className={inputCls} value={f.priority} onChange={set('priority')}>{Object.keys(PRIO).map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="block"><span className="block text-xs font-semibold text-slate-600 mb-1.5">Finish by</span>
          <input type="date" className={inputCls} value={f.dueDate} min={todayIST()} max={addDaysStr(todayIST(), 7)} onChange={set('dueDate')} /></label>
      </div>
      <p className="m-0 text-xs text-slate-500">Your admin and super admin will see this task and that you added it yourself.</p>
      <div className="flex gap-2">
        {onCancel && <button type="button" className={`${btnGhost} flex-1`} onClick={onCancel}>Cancel</button>}
        <button type="submit" className={`${btnPrimary} flex-1`} disabled={busy} data-testid="self-save">{busy ? 'Adding…' : 'Add task'}</button>
      </div>
    </form>
  );
}

const Row = ({ t, onOpen }) => (
  <button type="button" onClick={() => onOpen(t)} className="w-full text-left flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 py-2.5 cursor-pointer hover:border-emerald-300" data-testid="brief-task">
    <div className="min-w-0 flex-1">
      <p className="m-0 text-sm font-semibold text-slate-900 truncate">{t.title}</p>
      <p className="m-0 text-xs text-slate-500 truncate">
        {t.source === 'SELF' ? 'Added by you' : `Assigned by ${t.assignedBy}`} · {t.daysLate > 0 ? <b className="text-rose-600">{t.daysLate === 1 ? 'was due yesterday' : `${t.daysLate} days late`}</b> : `due ${fmtDate(t.dueDate)}`}
      </p>
    </div>
    <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full ${PRIO[t.priority] || PRIO.Medium}`}>{t.priority}</span>
    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
  </button>
);

/** Shown once after login: what is still pending from earlier days and what is planned for today. */
export default function DailyTaskBrief({ employeeKey }) {
  const key = `emp_brief_${employeeKey}_${todayIST()}`;
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!employeeKey || sessionStorage.getItem(key)) return undefined;
    let alive = true;
    employeePortalService.taskBrief().then((d) => { if (alive) { setData(d); setOpen(true); } }).catch(() => {});
    return () => { alive = false; };
  }, [employeeKey, key]);

  const close = () => { sessionStorage.setItem(key, '1'); setOpen(false); };
  const openTask = (t) => { close(); navigate(`/employee/tasks/${t._id}`); };
  const onSaved = (t) => { setData((d) => ({ ...d, today: [...d.today, t] })); setAdding(false); };
  if (!open || !data) return null;
  const mineToday = data.today;

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60" role="dialog" aria-label="Your tasks" data-testid="task-brief">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-100">
          <div><p className="m-0 text-base font-bold text-slate-900">Your tasks</p><p className="m-0 text-xs text-slate-500">{fmtDate(`${data.date}T12:00:00+05:30`)}</p></div>
          <button type="button" onClick={close} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
          {data.pending.length > 0 && (
            <section data-testid="brief-pending">
              <p className="m-0 mb-2 text-[13px] font-bold text-rose-700 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Not finished from before ({data.pending.length})</p>
              <div className="flex flex-col gap-2">{data.pending.map((t) => <Row key={t._id} t={t} onOpen={openTask} />)}</div>
            </section>
          )}
          <section data-testid="brief-today">
            <p className="m-0 mb-2 text-[13px] font-bold text-emerald-800 flex items-center gap-1.5"><CalendarCheck className="w-4 h-4" /> Today&apos;s tasks ({mineToday.length})</p>
            {mineToday.length > 0 ? <div className="flex flex-col gap-2">{mineToday.map((t) => <Row key={t._id} t={t} onOpen={openTask} />)}</div> : <p className="m-0 text-sm text-slate-500">No task is planned for today yet.</p>}
          </section>
          {!data.hasAdminTask && mineToday.length === 0 && !adding && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3" data-testid="brief-none">
              <p className="m-0 text-sm font-semibold text-amber-900">Your admin has not given you a task today.</p>
              <p className="m-0 mt-0.5 text-xs text-amber-800">Add what you will work on, so your admin knows what you are doing.</p>
              <button type="button" className={`${btnPrimary} mt-2.5`} onClick={() => setAdding(true)} data-testid="brief-add"><Plus className="w-4 h-4" /> Add my task</button>
            </div>
          )}
          {adding && <div className="rounded-xl border border-slate-200 p-3"><SelfTaskForm compact onSaved={onSaved} onCancel={() => setAdding(false)} /></div>}
          {(data.hasAdminTask || mineToday.length > 0) && !adding && <button type="button" className="self-start text-xs font-semibold text-emerald-700 bg-transparent border-0 cursor-pointer p-0" onClick={() => setAdding(true)}>+ Add another task of my own</button>}
        </div>
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100"><button type="button" className={`${btnPrimary} w-full`} onClick={close} data-testid="brief-close">Start my day</button></div>
      </div>
    </div>
  );
}
