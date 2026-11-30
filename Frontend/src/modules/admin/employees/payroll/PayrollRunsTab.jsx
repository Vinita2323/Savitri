import React, { useCallback, useEffect, useRef, useState } from 'react';
import payrollService from '../../../../services/payrollService';
import { Card, Empty, Notice, Spinner, btnGhost, inputCls } from '../../../employee/components/ui';
import { Pager, StatusPill, TYPE_LABEL, STATUS_STYLE, fmtMoney, useDebounced } from './payrollUi';
import PayrollDrawer from './PayrollDrawer';
import RunPayrollCard from './RunPayrollCard';

export default function PayrollRunsTab({ brandId, isSuper, version, onChanged, departments, onOpenSetup }) {
  const [f, setF] = useState({ status: '', search: '', from: '', to: '', department: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const search = useDebounced(f.search);

  const seq = useRef(0); // only the latest request may update the list or its error
  const load = useCallback(() => {
    const my = ++seq.current;
    return payrollService.payrolls(brandId, { ...f, search, page, limit: 25 })
      .then((r) => { if (my === seq.current) { setData(r); setError(''); } })
      .catch((e) => { if (my === seq.current) setError(e.message); });
  }, [brandId, f.status, f.from, f.to, f.department, search, page, version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const set = (p) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <div className="space-y-4">
      <RunPayrollCard brandId={brandId} onOpenSetup={onOpenSetup} onDone={() => { load(); onChanged?.(); }} />
      <Card title="Calculated payrolls">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500 flex-1 min-w-[160px]">Search<input data-testid="pl-search" className={`${inputCls} mt-1`} placeholder="Name, ID or payroll no." value={f.search} onChange={(e) => set({ search: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">Status<select data-testid="pl-status" className={`${inputCls} mt-1`} value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All</option>{Object.entries(STATUS_STYLE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-500">Department<select data-testid="pl-dept" className={`${inputCls} mt-1`} value={f.department} onChange={(e) => set({ department: e.target.value })}><option value="">All</option>{(departments || []).map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-500">From<input data-testid="pl-from" type="date" className={`${inputCls} mt-1`} value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input data-testid="pl-to" type="date" className={`${inputCls} mt-1`} value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
          {(f.status || f.from || f.to || f.department) && <button type="button" className={btnGhost} onClick={() => set({ status: '', from: '', to: '', department: '' })}>Clear</button>}
        </div>
      </Card>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <Card>
          {data.payrolls.length === 0 ? <Empty>No payrolls found. Calculate one above.</Empty> : (
            <div className="overflow-x-auto -mx-5 -my-5">
              <table className="w-full text-sm" data-testid="pl-table">
                <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-5 py-3">Employee</th><th className="px-3 py-3">Period</th><th className="px-3 py-3">Type</th><th className="px-3 py-3 text-right">Gross</th><th className="px-3 py-3 text-right">Deductions</th><th className="px-3 py-3 text-right">Net</th><th className="px-3 py-3 text-right">Paid</th><th className="px-3 py-3">Status</th><th className="px-3 py-3" /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {data.payrolls.map((p) => (
                    <tr key={p.id} data-testid="pl-row" data-code={p.employeeCode} data-status={p.status}>
                      <td className="px-5 py-3"><p className="m-0 font-bold">{p.employeeName}</p><p className="m-0 text-xs text-slate-500">{p.employeeCode} · {p.payrollCode}</p></td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs">{p.periodFrom}<br />{p.periodTo}</td>
                      <td className="px-3 py-3">{TYPE_LABEL[p.salaryType]}</td>
                      <td className="px-3 py-3 text-right">{fmtMoney(p.grossPaise)}</td>
                      <td className="px-3 py-3 text-right text-rose-700">{fmtMoney(p.deductionsPaise)}</td>
                      <td className="px-3 py-3 text-right font-bold" data-testid="pl-net">{fmtMoney(p.netPaise)}</td>
                      <td className="px-3 py-3 text-right">{fmtMoney(p.paidPaise)}</td>
                      <td className="px-3 py-3"><StatusPill status={p.status} /></td>
                      <td className="px-3 py-3 text-right"><button type="button" data-testid="pl-open" className={btnGhost} onClick={() => setOpen(p.id)}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
      {open && <PayrollDrawer id={open} brandId={brandId} isSuper={isSuper} onClose={() => setOpen(null)} onChanged={() => { load(); onChanged?.(); }} />}
    </div>
  );
}
