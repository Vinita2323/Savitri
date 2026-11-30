import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, FileSpreadsheet } from 'lucide-react';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { employeeManagementService } from '../../../../services/employeeService';
import { Badge, Card, Empty, Notice, Spinner, btnGhost, fmtDate, fmtDuration, fmtTime, inputCls, todayIST } from '../../../employee/components/ui';

export const EmployeeWorkSummaryPage = ({ onNavigate }) => {
  const { activeBrandId } = useEmployee();
  const [from, setFrom] = useState(''); // empty = since the first record
  const [to, setTo] = useState(todayIST());
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [detail, setDetail] = useState(null); // dates worked by one employee
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null); // { url, name } of the PDF shown on screen
  const [busy, setBusy] = useState('');
  const seq = useRef(0); // only the latest request may update the table

  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    const my = ++seq.current;
    setError('');
    try {
      const res = await employeeManagementService.workSummary({ from: from || undefined, to, search: q || undefined, page, limit: 50 });
      if (my === seq.current) setData(res);
    } catch (e) { if (my === seq.current) setError(e.message); }
  }, [from, to, q, page]);
  useEffect(() => { setData(null); load(); }, [load, activeBrandId]);

  const openEmployee = async (emp) => {
    setError('');
    try { setDetail(await employeeManagementService.employeeWorkDays(emp._id, { from: from || undefined, to })); } catch (e) { setError(e.message); }
  };

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const save = (url, name) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  /** action: 'view' | 'pdf' | 'xlsx'. Without an employee it covers every employee matching the filters. */
  const report = async (action, emp) => {
    const format = action === 'xlsx' ? 'xlsx' : 'pdf';
    setError(''); setBusy(`${action}:${emp?._id || ''}`);
    try {
      const blob = await employeeManagementService.workReportFile(emp?._id, { format, from: from || undefined, to, search: emp ? undefined : q || undefined });
      const name = emp ? `work-report_${emp.employeeId}_${to}.${format}` : `work-summary_${from || 'start'}_${to}.${format}`;
      const url = URL.createObjectURL(blob);
      if (action === 'view') setPreview({ url, name });
      else { save(url, name); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch (e) { setError(e.message); setDetail(null); } finally { setBusy(''); }
  };

  const reportButtons = (emp) => (
    <div className="flex flex-wrap gap-2">
      {[['view', 'View report', Eye], ['pdf', 'Download PDF', Download], ['xlsx', 'Download Excel', FileSpreadsheet]].map(([action, label, Icon]) => (
        <button key={action} data-perm="attendance.export" type="button" className={btnGhost} disabled={Boolean(busy)} onClick={() => report(action, emp)}>
          <Icon className="w-4 h-4" /> {busy === `${action}:${emp?._id || ''}` ? 'Preparing…' : label}
        </button>
      ))}
    </div>
  );

  const period = from ? `${fmtDate(from)} to ${fmtDate(to)}` : `Till ${fmtDate(to)}`;

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EmployeeHeader activeTabName="work-summary" onNavigate={onNavigate} />
      <div className="px-6 pt-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 m-0">Days &amp; hours worked</h2>
            <p className="text-sm text-slate-500 m-0 mt-1">{period}. Click an employee to see each date.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">From
              <input type="date" className={`${inputCls} !w-auto`} value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">To
              <input type="date" className={`${inputCls} !w-auto`} value={to} min={from || undefined} max={todayIST()} onChange={(e) => { if (e.target.value) { setTo(e.target.value); setPage(1); } }} />
            </label>
            <button type="button" className={btnGhost} disabled={!from && to === todayIST()} onClick={() => { setFrom(''); setTo(todayIST()); setPage(1); }}>Till date</button>
            <input className={`${inputCls} !w-52`} placeholder="Search employee" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="flex justify-end">{reportButtons(null)}</div>

        {error && <Notice type="error">{error}</Notice>}
        {!data && !error && <Spinner />}

        {data && (
          <Card>
            {data.rows.length === 0 ? <Empty>No employees match.</Empty> : (
              <div className="overflow-x-auto -mx-5 -my-5">
                <table className="w-full text-sm">
                  <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-5 py-3 font-semibold">Employee</th><th className="px-3 py-3 font-semibold">In system since</th><th className="px-3 py-3 font-semibold">Days worked</th><th className="px-3 py-3 font-semibold">Full days</th><th className="px-3 py-3 font-semibold">Half days</th><th className="px-3 py-3 font-semibold">Late days</th><th className="px-3 py-3 font-semibold">Total hours</th><th className="px-3 py-3 font-semibold">No check-out</th><th className="px-3 py-3 font-semibold">Last worked</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((r) => (
                      <tr key={r.employee._id} className="hover:bg-slate-50/60 cursor-pointer" onClick={() => openEmployee(r.employee)}>
                        <td className="px-5 py-3"><button type="button" className="text-left bg-transparent border-0 p-0 cursor-pointer"><span className="block font-semibold text-slate-900">{r.employee.fullName}</span><span className="block text-xs text-slate-500">{r.employee.employeeId} · {r.employee.department}</span></button></td>
                        <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{r.since ? fmtDate(r.since) : '—'}</td>
                        <td className="px-3 py-3 font-extrabold text-emerald-700">{r.daysWorked}</td>
                        <td className="px-3 py-3 text-slate-700">{r.fullDays}</td>
                        <td className="px-3 py-3 text-slate-700">{r.halfDays}</td>
                        <td className="px-3 py-3 text-amber-600">{r.lateDays}</td>
                        <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">{fmtDuration(r.workedMinutes)}</td>
                        <td className={`px-3 py-3 ${r.missingCheckout ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>{r.missingCheckout || '—'}</td>
                        <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{r.lastWorked ? fmtDate(r.lastWorked) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}
        {data && (
          <p className="text-xs text-slate-500 m-0">Days worked counts full and half days. &ldquo;No check-out&rdquo; counts past days that were never checked out, so total hours may be lower than the time actually worked.</p>
        )}
        {data && data.pages > 1 && (
          <div className="flex items-center justify-center gap-3 text-sm">
            <button type="button" className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <span className="text-slate-500">Page {data.page} of {data.pages}</span>
            <button type="button" className={btnGhost} disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        )}
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 mb-4">
              <div><h2 className="text-lg font-extrabold text-slate-900 m-0">{detail.employee.fullName}</h2><p className="text-xs text-slate-500 m-0">{detail.employee.employeeId} · {period}</p></div>
              <button type="button" className={btnGhost} onClick={() => setDetail(null)}>Close</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-center">
              {[['Days worked', detail.daysWorked, 'text-emerald-600'], ['Total hours', fmtDuration(detail.workedMinutes), ''], ['Half days', detail.halfDays, ''], ['Late days', detail.lateDays, 'text-amber-600']].map(([l, v, c]) => (
                <div key={l} className="bg-slate-50 rounded-xl py-2.5"><p className={`m-0 text-lg font-extrabold ${c}`}>{v}</p><p className="m-0 text-[11px] text-slate-500 font-semibold uppercase">{l}</p></div>
              ))}
            </div>
            <div className="flex justify-end mb-4">{reportButtons(detail.employee)}</div>
            {detail.days.length === 0 ? <Empty>No days worked in this period.</Empty> : (
              <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm">
                  <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-2 font-semibold">Date</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 font-semibold">Login – Logout</th><th className="px-3 py-2 font-semibold">Hours</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.days.map((d) => (
                      <tr key={d.date}><td className="px-4 py-2 font-medium text-slate-800 whitespace-nowrap">{fmtDate(d.date)}</td><td className="px-3 py-2"><Badge status={d.status} /></td><td className="px-3 py-2 text-slate-600">{fmtTime(d.checkIn)} – {fmtTime(d.checkOut)}</td><td className="px-3 py-2 text-slate-600">{d.workedMinutes ? fmtDuration(d.workedMinutes) : '—'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="bg-white rounded-2xl w-full max-w-6xl h-[92vh] flex flex-col p-4 gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-slate-900 m-0">Report preview</h2>
              <div className="flex gap-2">
                <button data-perm="attendance.export" type="button" className={btnGhost} onClick={() => save(preview.url, preview.name)}><Download className="w-4 h-4" /> Download PDF</button>
                <button type="button" className={btnGhost} onClick={() => setPreview(null)}>Close</button>
              </div>
            </div>
            <iframe title="Work report preview" src={preview.url} className="flex-1 w-full border border-slate-200 rounded-xl" />
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeWorkSummaryPage;
