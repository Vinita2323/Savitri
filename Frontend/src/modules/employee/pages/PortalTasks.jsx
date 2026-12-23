import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, MessageSquareText, Pencil, ChevronRight, CircleDot, ClipboardList, Hourglass, Search, Send, XCircle } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { Badge, Card, Empty, Notice, Spinner, btnPrimary, fmtDate, inputCls } from '../components/ui';
import { SelfTaskForm } from '../components/DailyTaskBrief';

// every task gets its own solid colour (stable per task, so it does not change when you filter)
const PALETTE = [
  { card: 'bg-rose-100 border-rose-300', tile: 'bg-rose-500', bar: 'bg-rose-500', track: 'bg-rose-200' },
  { card: 'bg-amber-100 border-amber-300', tile: 'bg-amber-500', bar: 'bg-amber-500', track: 'bg-amber-200' },
  { card: 'bg-violet-100 border-violet-300', tile: 'bg-violet-500', bar: 'bg-violet-500', track: 'bg-violet-200' },
  { card: 'bg-sky-100 border-sky-300', tile: 'bg-sky-500', bar: 'bg-sky-500', track: 'bg-sky-200' },
  { card: 'bg-emerald-100 border-emerald-300', tile: 'bg-emerald-500', bar: 'bg-emerald-500', track: 'bg-emerald-200' },
  { card: 'bg-orange-100 border-orange-300', tile: 'bg-orange-500', bar: 'bg-orange-500', track: 'bg-orange-200' },
  { card: 'bg-teal-100 border-teal-300', tile: 'bg-teal-500', bar: 'bg-teal-500', track: 'bg-teal-200' },
  { card: 'bg-fuchsia-100 border-fuchsia-300', tile: 'bg-fuchsia-500', bar: 'bg-fuchsia-500', track: 'bg-fuchsia-200' },
];
const toneOf = (t) => {
  const key = String(t.taskId || t._id || '');
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
const ICON = { Overdue: Hourglass, Pending: ClipboardList, 'In Progress': CircleDot, 'Submitted for Review': Send, Completed: CheckCircle2, Rejected: XCircle };

const WEEK = 7 * 86400000;
const when = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
/** What the admin last did to this task, if it is worth the employee's attention */
const adminNote = (t) => {
  if (t.status === 'Reopened') return { kind: 'changes', title: 'Changes requested', text: t.reviewNotes || 'The admin asked for changes. Open the task to see the details.', at: t.reviewedBy?.reviewedAt || t.adminChange?.at, by: t.reviewedBy?.name || t.adminChange?.by };
  const recent = (d) => d && Date.now() - new Date(d).getTime() < WEEK;
  const c = t.adminChange;
  const cm = t.lastAdminComment;
  if (c?.at && recent(c.at) && (!cm || new Date(c.at) >= new Date(cm.at))) return { kind: 'update', title: c.summary, text: t.status === 'Rejected' || t.status === 'Completed' ? t.reviewNotes : '', at: c.at, by: c.by };
  if (cm && recent(cm.at)) return { kind: 'comment', title: 'New comment', text: cm.text, at: cm.at, by: cm.by };
  return null;
};
const NOTE_TONE = {
  changes: 'bg-amber-50 border-amber-300 text-amber-900',
  update: 'bg-white/80 border-sky-300 text-sky-900',
  comment: 'bg-white/80 border-slate-300 text-slate-800',
};

const FILTERS = ['ALL', 'Pending', 'In Progress', 'Under Review', 'Completed', 'Overdue', 'Rejected'];

export default function PortalTasks() {
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let alive = true;
    setData(null);
    employeePortalService.tasks({ status, search: q || undefined, limit: 100 }).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [status, q, version]);

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex items-start justify-between gap-3"><div>
        <h1 className="text-lg sm:text-2xl font-bold text-slate-900 m-0 leading-tight">My Tasks</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1 mb-0"><span className="sm:hidden">Open a task to start it and report progress.</span><span className="hidden sm:inline">Tasks assigned to you. Open a task to start it, report progress and submit it for review.</span></p>
      </div>
      <button type="button" className={`${btnPrimary} shrink-0 !px-3 !py-2`} onClick={() => setAdding(true)} data-testid="add-self-task">+ My task</button></div>
      {adding && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50" role="dialog">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 sm:p-5"><p className="m-0 mb-3 text-base font-bold text-slate-900">Add my task</p><SelfTaskForm onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); setVersion((n) => n + 1); }} /></div>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:gap-3 items-center">
        <div className="relative w-full sm:flex-1 sm:min-w-52 sm:max-w-sm">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${inputCls} pl-10 !py-2 sm:!py-2.5`} placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-1.5 sm:gap-2 overflow-x-auto sm:flex-wrap -mx-4 px-4 sm:mx-0 sm:px-0 w-[calc(100%+2rem)] sm:w-auto [&::-webkit-scrollbar]:hidden">
          {FILTERS.map((f) => (
            <button key={f} type="button" onClick={() => setStatus(f)} className={`shrink-0 whitespace-nowrap px-3 py-1.5 sm:px-4 sm:py-2.5 rounded-full text-xs sm:text-[13px] font-semibold border cursor-pointer ${status === f ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}>
              {f === 'ALL' ? 'All' : f}
            </button>
          ))}
        </div>
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (data.tasks.length === 0 ? (
        <Card><Empty>No tasks found.</Empty></Card>
      ) : (
        <div className="grid gap-2.5 sm:gap-3 md:grid-cols-2">
          {[...data.tasks].sort((a, b) => (b.status === 'Reopened') - (a.status === 'Reopened')).map((t) => {
            const note = adminNote(t);
            const tone = toneOf(t);
            const StatusIcon = ICON[t.isOverdue ? 'Overdue' : t.status] || ClipboardList;
            const pct = t.progressPercent || 0;
            return (
              <Link key={t._id} to={`/employee/tasks/${t._id}`} data-testid="task-card" className={`block no-underline ${tone.card} border rounded-xl p-3 sm:p-4 hover:shadow-md transition`}>
                <div className="flex items-start gap-2.5">
                  <span className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-white ${tone.tile}`}><StatusIcon className="w-[18px] h-[18px]" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-slate-500 m-0 truncate">{t.taskId} · {t.category}</p>
                    <h3 className="text-[15px] font-semibold text-slate-900 mt-0.5 mb-0 leading-snug break-words">{t.title}</h3>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge status={t.priority} />
                  <Badge status={t.isOverdue ? 'Overdue' : t.status} />
                </div>
                <div className="mt-2.5 flex items-center gap-2.5">
                  <div className={`flex-1 h-1.5 ${tone.track} rounded-full overflow-hidden`}><div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} /></div>
                  <span className="text-[11px] font-bold text-slate-700 tabular-nums">{pct}%</span>
                </div>
                {note && (
                  <div data-testid="admin-note" className={`mt-2.5 rounded-lg border px-3 py-2 ${NOTE_TONE[note.kind]}`}>
                    <p className="m-0 flex items-center gap-1.5 text-xs font-bold">
                      {note.kind === 'comment' ? <MessageSquareText className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                      {note.title}
                      <span className="ml-auto font-medium opacity-70">{note.by ? `${note.by} · ` : ''}{note.at ? when(note.at) : ''}</span>
                    </p>
                    {note.text && <p className="m-0 mt-1 text-[13px] leading-snug break-words line-clamp-2">{note.text}</p>}
                  </div>
                )}
                <p className={`flex items-center gap-1 text-xs mt-2 mb-0 ${t.isOverdue ? 'text-rose-700 font-bold' : 'text-slate-700 font-medium'}`}><CalendarClock className="w-3.5 h-3.5" />Due {fmtDate(t.dueDate)}</p>
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}
