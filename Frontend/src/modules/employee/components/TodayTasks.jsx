import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarCheck2, ChevronRight, ListChecks } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { Badge, Card, Notice, Spinner, fmtDate, todayIST } from './ui';

const dayOf = (d) => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
const CLOSED = ['Completed', 'Rejected'];
const DOT = { Urgent: 'bg-rose-500', High: 'bg-amber-500', Medium: 'bg-sky-500', Low: 'bg-slate-400' };

/** what a task needs today: due today, running today, or already late */
const whenText = (t, today) => {
  const due = dayOf(t.dueDate);
  if (t.isOverdue || due < today) return { text: `Overdue · was due ${fmtDate(t.dueDate)}`, cls: 'text-rose-600 font-semibold' };
  if (due === today) return { text: 'Due today', cls: 'text-amber-700 font-semibold' };
  const days = Math.round((new Date(`${due}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
  return { text: `Due ${fmtDate(t.dueDate)} · ${days} day${days === 1 ? '' : 's'} left`, cls: 'text-slate-500' };
};

export default function TodayTasks() {
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const today = todayIST();

  useEffect(() => {
    let alive = true;
    employeePortalService.tasks({ status: 'ALL', limit: 100 }).then((d) => alive && setTasks(d.tasks || [])).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, []);

  const open = (tasks || []).filter((t) => !CLOSED.includes(t.status));
  const late = open.filter((t) => t.isOverdue || dayOf(t.dueDate) < today);
  // today = due today, or started and not due yet (still running today). Late ones are listed first.
  const todays = open.filter((t) => !late.includes(t) && dayOf(t.startDate || t.createdAt) <= today && dayOf(t.dueDate) >= today);
  const list = [...late, ...todays];
  const shown = list.slice(0, 5);
  const doneToday = (tasks || []).filter((t) => t.status === 'Completed' && dayOf(t.completedAt || t.updatedAt) === today).length;

  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><ListChecks className="w-4 h-4 text-slate-500" /> Today&apos;s tasks</span>} action={<Link to="/employee/tasks" className="inline-block py-3 -my-3 pl-4 text-[13px] font-semibold text-emerald-700 no-underline">View all</Link>}>
      {error ? <Notice type="error">{error}</Notice> : !tasks ? <Spinner /> : list.length === 0 ? (
        <div className="text-center py-4" data-testid="today-empty">
          <span className="mx-auto w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><CalendarCheck2 className="w-5 h-5" /></span>
          <p className="m-0 mt-2 text-sm font-semibold text-slate-900">Nothing on your plate today</p>
          <p className="m-0 mt-0.5 text-xs text-slate-500">{doneToday ? `${doneToday} task${doneToday === 1 ? '' : 's'} completed today.` : 'You have no open tasks for today.'}</p>
        </div>
      ) : (
        <div data-testid="today-tasks">
          <p className="m-0 mb-2 text-xs text-slate-500">
            <strong className="text-slate-900 text-sm">{list.length}</strong> to do{late.length > 0 && <> · <span className="text-rose-600 font-semibold inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{late.length} overdue</span></>}{doneToday > 0 && <> · {doneToday} done today</>}
          </p>
          <ul className="m-0 p-0 list-none divide-y divide-slate-100">
            {shown.map((t) => {
              const w = whenText(t, today);
              return (
                <li key={t._id}>
                  <Link to={`/employee/tasks/${t._id}`} data-testid="today-task" className="flex items-center gap-3 py-2.5 no-underline text-slate-900 active:bg-slate-50">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[t.priority] || 'bg-slate-300'}`} title={`${t.priority} priority`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug break-words">{t.title}</span>
                      <span className={`block text-xs mt-0.5 ${w.cls}`}>{w.text}</span>
                    </span>
                    <span className="shrink-0 hidden min-[400px]:block"><Badge status={t.isOverdue ? 'Overdue' : t.status} /></span>
                    <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {list.length > shown.length && <Link to="/employee/tasks" className="block mt-2 text-center text-[13px] font-semibold text-emerald-700 no-underline">+ {list.length - shown.length} more</Link>}
        </div>
      )}
    </Card>
  );
}
