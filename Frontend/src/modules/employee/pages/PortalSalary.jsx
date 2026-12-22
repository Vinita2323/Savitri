import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CalendarClock, Download, Landmark, TrendingUp, Wallet } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { Card, Empty, Notice, Spinner, btnGhost } from '../components/ui';
import { StatusPill, TYPE_LABEL, FREQ_LABEL, METHOD_LABEL, fmtMoney, fmtDays, fmtMinutes } from '../../admin/employees/payroll/payrollUi';

const qty = (i) => (i.unit === 'DAY_CENTI' ? `${fmtDays(i.quantity)} day(s)` : i.unit === 'MINUTE' ? fmtMinutes(i.quantity) : i.code === 'LATE' ? `${i.quantity} late` : i.rateLabel ? `about ${i.rateLabel}` : '');

/** Earnings or deductions, one line each, with a total row */
const Lines = ({ items, total, title, tid, tone = 'emerald' }) => (
  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
    <p className={`m-0 px-3 py-2 text-xs font-bold sm:uppercase sm:tracking-wide ${tone === 'rose' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{title}</p>
    <table className="w-full text-sm" data-testid={tid}>
      <tbody className="divide-y divide-slate-100">
        {items.length === 0 && <tr><td className="px-3 py-2 text-slate-400">None</td></tr>}
        {items.map((i, k) => (
          <tr key={i.id || `${i.code}-${k}`} data-testid="ps-line">
            <td className="px-3 py-2">{i.label}{qty(i) && <span className="block text-[11px] text-slate-400">{qty(i)}</span>}</td>
            <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{fmtMoney(i.amountPaise)}</td>
          </tr>
        ))}
        <tr className="bg-slate-50 font-bold"><td className="px-3 py-2">Total {title.toLowerCase()}</td><td className="px-3 py-2 text-right">{fmtMoney(total)}</td></tr>
      </tbody>
    </table>
  </div>
);

const NetBar = ({ gross, deductions, net, tid }) => (
  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-center" data-testid={tid}>
    <div><p className="m-0 text-[11px] font-semibold sm:uppercase sm:tracking-wide text-slate-500">Gross</p><p className="m-0 mt-0.5 text-sm sm:text-base font-bold text-slate-900">{fmtMoney(gross)}</p></div>
    <div><p className="m-0 text-[11px] font-semibold sm:uppercase sm:tracking-wide text-slate-500">Deductions</p><p className="m-0 mt-0.5 text-sm sm:text-base font-bold text-rose-600">{fmtMoney(deductions)}</p></div>
    <div><p className="m-0 text-[11px] font-semibold sm:uppercase sm:tracking-wide text-slate-500">Net pay</p><p className="m-0 mt-0.5 text-sm sm:text-base font-bold text-emerald-700">{fmtMoney(net)}</p></div>
  </div>
);

const Employer = ({ employer, gross, ctc, tid }) => (
  <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-sm" data-testid={tid}>
    <p className="m-0 text-xs font-bold sm:uppercase sm:tracking-wide text-indigo-700">Employer contribution and CTC</p>
    <p className="m-0 mt-0.5 text-[11px] text-indigo-700/70">The employer pays these on top of your salary. They are not deducted from you.</p>
    <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div><p className="m-0 text-[11px] text-slate-500">Gross salary</p><p className="m-0 font-bold">{fmtMoney(gross)}</p></div>
      <div><p className="m-0 text-[11px] text-slate-500">Employer PF</p><p className="m-0 font-bold">{fmtMoney(employer.pfPaise)}</p></div>
      <div><p className="m-0 text-[11px] text-slate-500">Employer ESI</p><p className="m-0 font-bold">{fmtMoney(employer.esiPaise)}</p></div>
      <div><p className="m-0 text-[11px] text-slate-500">Cost to company (CTC)</p><p className="m-0 font-bold text-indigo-700">{fmtMoney(ctc)}</p></div>
    </div>
  </div>
);

const Fact = ({ label, value }) => (
  <div className="min-w-0"><p className="m-0 text-xs text-slate-500 shrink-0">{label}</p><p className="m-0 font-bold text-slate-900 break-words">{value || '-'}</p></div>
);

const Summary = ({ icon: Icon, label, value, hint, tone = 'text-slate-900', testId, hero = false, wide = false }) => (
  <div className={`bg-white border border-slate-200 rounded-2xl p-4 shadow-xs ${wide ? "col-span-2 sm:col-span-1" : ""} ${hero ? "col-span-2 sm:col-span-1 bg-gradient-to-br from-emerald-50 to-white border-emerald-100" : ""}`}>
    <div className="flex items-center gap-2 text-slate-500"><Icon className="w-4 h-4 shrink-0" /><p className="m-0 text-[11px] sm:text-xs font-semibold sm:uppercase sm:tracking-wide leading-tight">{label}</p></div>
    <p data-testid={testId} className={`m-0 mt-1.5 text-xl sm:text-2xl font-bold ${tone}`}>{value}</p>
    {hint && <p className="m-0 mt-0.5 text-xs text-slate-400">{hint}</p>}
  </div>
);

export default function PortalSalary() {
  const [sal, setSal] = useState(null);
  const [rolls, setRolls] = useState([]);
  const [pays, setPays] = useState([]);
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [a, b, c] = await Promise.all([employeePortalService.salary(), employeePortalService.salaryPayrolls(), employeePortalService.salaryPayments()]);
      setSal(a); setRolls(b.payrolls); setPays(c.payments);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggle = async (id) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id); setDetail(null);
    try { setDetail((await employeePortalService.salaryPayroll(id)).payroll); } catch (e) { setError(e.message); }
  };
  const receipt = async (id) => {
    setBusy(`r-${id}`); setError('');
    try { await employeePortalService.downloadReceipt(id); } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const slip = async (id) => {
    setBusy(id); setError('');
    try { await employeePortalService.downloadSlip(id); } catch (e) { setError(e.message); } finally { setBusy(''); }
  };

  if (!sal && !error) return <Spinner />;
  const st = sal?.structure;
  const cp = sal?.currentPeriod;
  const bu = sal?.breakup;
  const pr = sal?.profile;
  const ytd = sal?.ytd;
  const last = rolls[0];
  const per = { MONTHLY: 'a month', WEEKLY: 'a week', DAILY: 'a day', HOURLY: 'an hour' };
  const ids = st?.statutoryIds || {};

  return (
    <div className="space-y-4 sm:space-y-6" data-testid="salary-page">
      <div>
        <h1 className="text-lg sm:text-2xl font-bold text-slate-900 m-0">My Salary</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 mb-0">Your salary breakup, this period so far, and your salary slips. You can view them here but only your admin can change them.</p>
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {sal && !sal.configured && <Card><Empty>Your salary has not been set up yet. Please contact your admin.</Empty></Card>}

      {st && (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3" data-testid="ps-summary">
            <Summary hero tone="text-emerald-700" icon={Wallet} label="Last net pay" testId="ps-last-net" value={last ? fmtMoney(last.netPaise) : '-'} hint={last ? `${last.periodFrom} to ${last.periodTo}` : 'No approved salary yet'} tone="text-emerald-700" />
            <Summary icon={TrendingUp} label="This period (estimate)" value={cp ? fmtMoney(cp.netPaise) : '-'} hint={cp ? `Up to ${cp.periodTo}` : 'Not available yet'} />
            <Summary icon={CalendarClock} label="Next payment" testId="ps-next" value={sal.nextPaymentDate || '-'} hint={FREQ_LABEL[st.paymentFrequency]} />
            <Summary wide icon={Banknote} label={ytd?.label || 'This year'} testId="ps-ytd" value={fmtMoney(ytd?.netPaise)} hint={ytd ? `Net pay from ${ytd.payrolls} salary slip(s). Gross ${fmtMoney(ytd.grossPaise)}` : ''} />
          </div>

          <Card title="Employee and payment details">
            <div className="grid grid-cols-1 sm:grid-cols-4 sm:gap-x-4 sm:gap-y-3 text-sm [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&>div]:border-b [&>div]:border-slate-100 last:[&>div]:border-0 sm:[&>div]:block sm:[&>div]:py-0 sm:[&>div]:border-0 [&>div>p:last-child]:text-right sm:[&>div>p:last-child]:text-left [&>div>p:last-child]:font-semibold" data-testid="ps-config">
              <Fact label="Employee" value={pr?.name} />
              <Fact label="Employee ID" value={pr?.employeeId} />
              <Fact label="Designation" value={pr?.designation} />
              <Fact label="Department" value={pr?.department} />
              <Fact label="Date of joining" value={pr?.joiningDate} />
              <div><p className="m-0 text-xs text-slate-500">Salary type</p><p className="m-0 font-bold" data-testid="ps-type">{TYPE_LABEL[st.salaryType]}</p></div>
              <div><p className="m-0 text-xs text-slate-500">Base amount</p><p className="m-0 font-bold" data-testid="ps-amount">{fmtMoney(st.baseAmountPaise)} <span className="text-xs font-normal text-slate-500">{per[st.salaryType]}</span></p></div>
              <div><p className="m-0 text-xs text-slate-500">Paid</p><p className="m-0 font-bold" data-testid="ps-freq">{FREQ_LABEL[st.paymentFrequency]}</p></div>
              <Fact label="Paid by" value={`${METHOD_LABEL[st.paymentMethod]}${st.paymentMethod === 'BANK_TRANSFER' && st.bank?.accountNumber ? ` · ${st.bank.accountNumber}` : st.paymentMethod === 'UPI' ? ` · ${st.upiId}` : ''}`} />
              {st.paymentMethod === 'BANK_TRANSFER' && st.bank?.bankName && <Fact label="Bank" value={`${st.bank.bankName}${st.bank.ifsc ? ` · ${st.bank.ifsc}` : ''}`} />}
              {ids.pan && <Fact label="PAN" value={ids.pan} />}
              {ids.uan && <Fact label="UAN" value={ids.uan} />}
              {ids.pfNumber && <Fact label="PF account no." value={ids.pfNumber} />}
              {ids.esiNumber && <Fact label="ESI number" value={ids.esiNumber} />}
              <Fact label="Salary from" value={st.effectiveFrom} />
              <Fact label="Weekly off" value={st.weeklyOffDays.join(', ') || 'None'} />
              <Fact label="Working hours a day" value={String(st.workingHoursPerDay)} />
            </div>
          </Card>

          {bu ? (
            <Card title="Monthly salary breakup">
              <div className="grid sm:grid-cols-2 gap-4" data-testid="ps-breakup">
                <Lines title="Earnings" tid="ps-b-earn" items={bu.earnings} total={bu.grossPaise} />
                <Lines title="Deductions" tid="ps-b-ded" tone="rose" items={bu.deductions} total={bu.deductionsPaise} />
              </div>
              <NetBar gross={bu.grossPaise} deductions={bu.deductionsPaise} net={bu.netPaise} tid="ps-b-net" />
              {bu.employer && (bu.employer.pfPaise > 0 || bu.employer.esiPaise > 0) && <Employer tid="ps-b-ctc" employer={bu.employer} gross={bu.grossPaise} ctc={bu.ctcPaise} />}
              <p className="mt-3 mb-0 text-xs text-slate-500">A full month with no absences.{bu.estimated ? ' Per-day allowances are estimated for the usual number of working days.' : ''} Your actual pay depends on your attendance each month.</p>
            </Card>
          ) : st.allowances?.length > 0 && (
            <Card title="Allowances">
              <ul className="m-0 p-0 list-none divide-y divide-slate-100 text-sm">
                {st.allowances.map((a) => <li key={a.code + a.label} className="py-2 flex justify-between"><span>{a.label}</span><span className="font-semibold">{fmtMoney(a.amountPaise)} <span className="text-xs font-normal text-slate-500">{a.basis === 'PER_DAY' ? 'per day worked' : 'a month'}</span></span></li>)}
              </ul>
            </Card>
          )}
        </>
      )}

      {cp && (
        <Card title={`This period so far (${cp.periodFrom} to ${cp.periodTo})`}>
          <Notice type="info">An estimate from your attendance until yesterday. The final amount is set when payroll is approved.</Notice>
          <div className="grid sm:grid-cols-2 gap-4 mt-3" data-testid="ps-current">
            <Lines title="Earnings" tid="ps-earn" items={cp.lines.filter((l) => l.kind === 'EARNING')} total={cp.grossPaise} />
            <Lines title="Deductions" tid="ps-ded" tone="rose" items={cp.lines.filter((l) => l.kind === 'DEDUCTION')} total={cp.deductionsPaise} />
          </div>
          <p className="mt-3 mb-0 text-sm">Estimated net pay: <b className="text-emerald-700" data-testid="ps-est-net">{fmtMoney(cp.netPaise)}</b></p>
          <p className="mt-1 mb-0 text-xs text-slate-500" data-testid="ps-att">Present {cp.summary.present} · Paid leave {cp.summary.paidLeave} · Unpaid leave {cp.summary.unpaidLeave} · Absent {cp.summary.absent} · Late {cp.summary.late} · Half days {cp.summary.halfDay}</p>
        </Card>
      )}

      {sal?.advances?.length > 0 && (
        <Card title="Advances being recovered">
          <table className="w-full text-sm" data-testid="ps-advances"><tbody className="divide-y divide-slate-100">{sal.advances.map((a) => <tr key={a.id}><td className="py-2">{a.date} {a.description && <span className="text-slate-400">· {a.description}</span>}</td><td className="text-right">Given {fmtMoney(a.amountPaise)}</td><td className="text-right font-bold">Outstanding {fmtMoney(a.outstandingPaise)}</td></tr>)}</tbody></table>
        </Card>
      )}

      <Card title="Salary slips and history">
        {rolls.length === 0 ? <Empty>No approved salary yet.</Empty> : (
          <div className="space-y-2" data-testid="ps-history">
            {rolls.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200" data-testid="ps-roll">
                <div className="flex flex-wrap items-center gap-3 p-3">
                  <button type="button" className="text-left flex-1 min-w-[180px] bg-transparent border-0 cursor-pointer p-0" onClick={() => toggle(r.id)} data-testid="ps-roll-open">
                    <p className="m-0 font-bold text-slate-900">{r.periodFrom} to {r.periodTo}</p>
                    <p className="m-0 text-xs text-slate-500">Gross {fmtMoney(r.grossPaise)} · Deductions {fmtMoney(r.deductionsPaise)} · <b className="text-slate-800">Net {fmtMoney(r.netPaise)}</b></p>
                    <p className="m-0 text-xs text-slate-400">Paid {fmtMoney(r.paidPaise)} · Balance {fmtMoney(r.balancePaise)}</p>
                  </button>
                  <StatusPill status={r.status} />
                  <button type="button" data-testid="ps-slip" className={btnGhost} disabled={busy === r.id} onClick={() => slip(r.id)}><Download className="w-4 h-4 inline mr-1" />Slip</button>
                </div>
                {open === r.id && (
                  <div className="p-3 border-t border-slate-100 space-y-3" data-testid="ps-roll-detail">
                    {!detail ? <Spinner /> : (
                      <>
                        <div className="grid sm:grid-cols-2 gap-4">
                          <Lines title="Earnings" tid="ps-d-earn" items={detail.items.filter((i) => i.kind === 'EARNING')} total={detail.grossPaise} />
                          <Lines title="Deductions" tid="ps-d-ded" tone="rose" items={detail.items.filter((i) => i.kind === 'DEDUCTION')} total={detail.deductionsPaise} />
                        </div>
                        <NetBar gross={detail.grossPaise} deductions={detail.deductionsPaise} net={detail.netPaise} tid="ps-d-net" />
                        {detail.employer && (detail.employer.pfPaise > 0 || detail.employer.esiPaise > 0) && <Employer tid="ps-d-ctc" employer={detail.employer} gross={detail.grossPaise} ctc={detail.ctcPaise} />}
                        <p className="m-0 text-xs text-slate-500">Paid days {fmtDays(detail.summary?.paidDayCenti)} · Present {detail.summary?.present} · Paid leave {detail.summary?.paidLeave ?? 0} · Unpaid leave {detail.summary?.unpaidLeave} · Absent {detail.summary?.absent} · Late {detail.summary?.late ?? 0}</p>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title={<span className="inline-flex items-center gap-1.5"><Landmark className="w-4 h-4 text-slate-500" /> Payment history</span>}>
        {pays.length === 0 ? <Empty>No payment has been recorded yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="ps-payments">
              <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-2">Date</th><th>For period</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th /></tr></thead>
              <tbody className="divide-y divide-slate-100">{pays.map((p) => <tr key={p.id} data-testid="ps-pay"><td className="py-2">{p.paidOn}</td><td>{p.periodFrom} to {p.periodTo}</td><td>{METHOD_LABEL[p.method]}</td><td>{p.reference || '-'}</td><td className="text-right font-semibold">{fmtMoney(p.amountPaise)}</td><td className="text-right"><button type="button" data-testid="ps-receipt" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-transparent border-0 cursor-pointer" disabled={busy === `r-${p.id}`} onClick={() => receipt(p.id)}><Download className="w-3.5 h-3.5" />Receipt</button></td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
