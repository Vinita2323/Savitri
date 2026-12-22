import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarDays, LogIn, LogOut } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { useEmployeeAuth } from '../context/EmployeeAuthContext';
import { SelfieSummaryCard } from '../components/SelfieWidgets';
import OvertimeModal from '../components/OvertimeModal';
import { AttendanceReport, SalaryReport, TaskReport } from '../components/DashboardCharts';
import TodayTasks from '../components/TodayTasks';
import { Badge, Card, Empty, Notice, Spinner, fmtClock, fmtDate, fmtDuration, fmtShort, fmtTime } from '../components/ui';

export default function PortalDashboard() {
  const { employee } = useEmployeeAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(null); // what "start late work" was opened with

  const load = useCallback(() => employeePortalService.dashboard().then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  if (error && !data) return <Notice type="error">{error}</Notice>;
  if (!data) return <Spinner />;

  const { today, tasks, rules } = data;
  const work = data.work || {};
  const act = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const role = [employee?.designation, employee?.department].filter((v) => v && v !== 'NA').join(' · ');

  return (
    <div className="space-y-3 sm:space-y-6">
      <div>
        <h1 className="text-lg sm:text-2xl font-bold text-slate-900 m-0 leading-tight">Hi, {employee?.fullName?.split(' ')[0]} 👋</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 mb-0">{[employee?.employeeId, role].filter(Boolean).join(' · ')}</p>
      </div>

      {error && <Notice type="error">{error}</Notice>}

      <div className="grid gap-3 sm:gap-6 lg:grid-cols-3 lg:items-start [&>*]:min-w-0">
      <div className="space-y-3 sm:space-y-6 min-w-0">
      <SelfieSummaryCard />

      {/* Today's attendance: the main action, big and thumb-friendly */}
      <section className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-slate-900 m-0">Today</p>
          <Badge status={today.status} />
        </div>

        <div className="grid grid-cols-2 gap-2 mt-2.5">
          <div className="bg-slate-50 rounded-xl px-3 py-2">
            <p className="text-[10px] font-semibold text-slate-500 m-0 sm:uppercase sm:tracking-wide">First login</p>
            <p className="text-base font-bold text-slate-900 mt-0.5 mb-0">{fmtTime(today.firstLogin)}</p>
          </div>
          <div className="bg-slate-50 rounded-xl px-3 py-2">
            <p className="text-[10px] font-semibold text-slate-500 m-0 sm:uppercase sm:tracking-wide">Working time</p>
            <p className="text-base font-bold text-slate-900 mt-0.5 mb-0">{fmtDuration(today.workedMinutes)}</p>
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-2 mb-0 leading-snug">
          {today.isCheckedIn ? <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700"><span className="w-2 h-2 rounded-full bg-emerald-500" /> You are checked in</span> : today.lastLogout ? `Checked out at ${fmtTime(today.lastLogout)}${today.autoCheckedOut ? ' (automatic)' : ''}` : 'You have not checked in yet'}
        </p>
        {today.lateMinutes > 0 && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5 mt-2 mb-0 leading-snug">
            You arrived <strong>{fmtShort(today.lateMinutes)}</strong> after office time ({fmtClock(rules.officeStartTime, Number(rules.graceMinutes) || 0)}).
          </p>
        )}

        {work.active && today.isCheckedIn && (
          <p data-testid="work-until" className="text-xs text-slate-500 mt-1 mb-0">Automatic check-out at {fmtTime(work.overtime ? work.overtime.limitAt : work.closingAt)}</p>
        )}

        {today.isCheckedIn ? (
          <button type="button" disabled={busy} onClick={() => act(() => employeePortalService.checkOut())} className="mt-2.5 w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-bold text-slate-800 bg-white border-2 border-slate-300 rounded-xl active:bg-slate-50 disabled:opacity-60 cursor-pointer">
            <LogOut className="w-4 h-4" /> Check out
          </button>
        ) : work.blocked === 'TOO_EARLY' ? (
          <p data-testid="work-early" className="mt-2.5 mb-0 text-sm font-semibold text-slate-600 text-center">You can check in from {fmtTime(work.earliestAt)}.</p>
        ) : work.blocked === 'BREAK' ? (
          <p data-testid="work-break" className="mt-2.5 mb-0 text-sm font-semibold text-slate-600 text-center">Break between shifts. You can check in from {fmtTime(work.earliestAt)}.</p>
        ) : work.blocked && !work.overtimeUntil ? (
          <p data-testid="work-limit" className="mt-2.5 mb-0 text-sm font-semibold text-slate-600 text-center">The late-work limit for today has been reached.</p>
        ) : work.blocked ? (
          <button type="button" data-testid="ot-start" onClick={() => setStarting(work)} className="mt-2.5 w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-amber-600 active:bg-amber-700 rounded-xl cursor-pointer border-0">
            <LogIn className="w-4 h-4" /> {work.blocked === 'OFF_DAY' ? 'Start work on a day off' : 'Start late work'}
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => act(() => employeePortalService.checkIn())} className="mt-2.5 w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-emerald-600 active:bg-emerald-700 rounded-xl disabled:opacity-60 cursor-pointer border-0">
            <LogIn className="w-4 h-4" /> Check in
          </button>
        )}

        <p className="text-[11px] text-slate-400 mt-2 mb-0 text-center">Office opens {fmtClock(rules.officeStartTime)} · on time until {fmtClock(rules.officeStartTime, Number(rules.graceMinutes) || 0)}</p>
      </section>

      {starting && <OvertimeModal work={starting} onClose={() => setStarting(null)} onStarted={() => { setStarting(null); load(); }} />}

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2">
        <Link to="/employee/leaves" className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 h-11 no-underline text-slate-800 active:bg-slate-50">
          <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0"><CalendarCheck className="w-4 h-4" /></span>
          <span className="text-[13px] font-bold leading-tight whitespace-nowrap">Apply leave</span>
        </Link>
        <Link to="/employee/holidays" className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 h-11 no-underline text-slate-800 active:bg-slate-50">
          <span className="w-7 h-7 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0"><CalendarDays className="w-4 h-4" /></span>
          <span className="text-[13px] font-bold leading-tight">Holidays</span>
        </Link>
      </div>

      </div>

      <div className="space-y-3 sm:space-y-6 min-w-0 lg:col-span-2">
      <TodayTasks />

      <div className="grid gap-3 sm:gap-6 xl:grid-cols-2 xl:items-start [&>*]:min-w-0">
      <AttendanceReport />
      <TaskReport tasks={tasks} />
      <SalaryReport />
      <Card title="Upcoming holidays" action={<Link to="/employee/holidays" className="inline-block py-3 -my-3 pl-4 text-[13px] font-semibold text-emerald-700 no-underline">View all</Link>}>
        {!data.upcomingHolidays?.length ? (
          <Empty>No upcoming holidays announced yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 list-none p-0 m-0 -my-1">
            {data.upcomingHolidays.map((h) => (
              <li key={h._id} className="py-2 flex items-center justify-between gap-3">
                <span className="text-[13px] font-semibold text-slate-900 min-w-0 break-words">{h.name}{h.isOptional && <span className="ml-1.5 text-xs font-medium text-slate-400">(optional)</span>}</span>
                <span className="text-xs text-slate-600 whitespace-nowrap">{fmtDate(`${h.dateString}T12:00:00+05:30`)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      </div>
      </div>
      </div>
    </div>
  );
}
