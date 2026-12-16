import React, { useEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { employeeManagementService } from '../../../../services/employeeService';
import { Notice, Spinner, btnGhost, btnPrimary, inputCls } from '../../../employee/components/ui';

const LABELS = { attendance: 'attendance days', leaves: 'leave requests', selfies: 'selfies', tasks: 'tasks', salarySetup: 'salary setup', salaryAdjustments: 'bonuses, deductions and advances' };

/** Moves an employee who was added to the wrong brand, with everything that belongs to them. Super Admin only. */
export default function ChangeBrandModal({ employee, brands, onClose, onDone }) {
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setPlan(null); setError('');
    if (to) employeeManagementService.previewBrand(employee._id, to).then((d) => alive && setPlan(d.plan)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [to, employee._id]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { onDone((await employeeManagementService.changeBrand(employee._id, to, reason.trim())).message); } catch (err) { setError(err.message); setBusy(false); }
  };
  const moves = plan ? Object.entries(LABELS).filter(([k]) => plan.counts[k]).map(([k, l]) => (k === 'salarySetup' ? l : `${plan.counts[k]} ${l}`)) : [];

  return (
    <div data-testid="cb-modal" role="dialog" aria-label="Change brand" className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60">
      <form onSubmit={save} className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-start gap-3">
          <div><h3 className="m-0 text-lg font-extrabold text-slate-900">Change brand</h3><p className="m-0 text-sm text-slate-500">{employee.fullName} ({employee.employeeId})</p></div>
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex items-end gap-3">
          <p className="m-0 text-xs font-semibold text-slate-500 flex-1">From<span className="block mt-1 text-sm font-bold text-slate-900 py-2.5">{employee.brandName || employee.brandId}</span></p>
          <ArrowRight className="w-5 h-5 text-slate-400 mb-3" />
          <label className="text-xs font-semibold text-slate-500 flex-1">To<select data-testid="cb-to" required className={`${inputCls} mt-1`} value={to} onChange={(e) => setTo(e.target.value)}><option value="">Choose a brand</option>{brands.filter((b) => b.id !== 'ALL' && b.id !== employee.brandId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        </div>
        {to && !plan && !error && <Spinner />}
        {plan && plan.blockers.map((b) => <div key={b.code} data-testid="cb-blocker"><Notice type="error">{b.message}</Notice></div>)}
        {plan && !plan.blockers.length && (
          <>
            <p data-testid="cb-moves" className="m-0 text-sm text-slate-700">{moves.length ? `Moves with the employee: ${moves.join(', ')}.` : 'The employee has no records to move.'}</p>
            {plan.notes.length > 0 && <ul className="m-0 pl-5 text-sm text-amber-800 space-y-1">{plan.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            <label className="block text-xs font-semibold text-slate-500">Reason<input data-testid="cb-reason" required maxLength={300} className={`${inputCls} mt-1`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Added to the wrong brand by mistake" /></label>
          </>
        )}
        {error && <Notice type="error">{error}</Notice>}
        <div className="flex justify-end gap-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" data-testid="cb-save" className={btnPrimary} disabled={busy || !plan || plan.blockers.length > 0 || !reason.trim()}>{busy ? 'Moving…' : 'Move employee'}</button>
        </div>
      </form>
    </div>
  );
}
