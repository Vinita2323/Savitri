import React, { useMemo, useState } from 'react';
import { X, Building2, Check } from 'lucide-react';
import { employeeManagementService } from '../../../../services/employeeService';

/**
 * Super Admin modal to assign one staff member to multiple active brands.
 * Attendance, leave, selfie, and payroll remain tied to the Primary Brand.
 */
export default function ManageBrandsModal({ employee, brands, onClose, onDone }) {
  const activeBrands = useMemo(
    () => (brands || [])
      .map((b) => ({ brandId: b.brandId || b.id, name: b.name, status: b.status }))
      .filter((b) => b.brandId && b.brandId !== 'ALL' && (!b.status || b.status === 'Active')),
    [brands]
  );

  const initialPrimary = employee.brandId || activeBrands[0]?.brandId || '';
  const initialSet = useMemo(() => {
    const s = new Set([initialPrimary, ...(employee.brandIds || []), ...((employee.brands || []).map((b) => b.brandId))].filter(Boolean));
    return [...s];
  }, [employee, initialPrimary]);

  const [primaryBrandId, setPrimaryBrandId] = useState(initialPrimary);
  const [selected, setSelected] = useState(initialSet);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id) => {
    setError('');
    if (id === primaryBrandId) return; // Primary brand must stay selected
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const choosePrimary = (id) => {
    setError('');
    setPrimaryBrandId(id);
    setSelected((prev) => (prev.includes(id) ? prev : [id, ...prev]));
  };

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await employeeManagementService.setEmployeeBrands(employee._id, {
        brandIds: selected,
        primaryBrandId,
      });
      const count = res.employee?.brandIds?.length || selected.length;
      onDone?.(`${employee.fullName} is now assigned to ${count} brand${count === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200" onClick={(e) => e.stopPropagation()} data-testid="manage-brands-modal">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center"><Building2 className="w-5 h-5" /></span>
            <div>
              <h3 className="m-0 text-base font-extrabold text-slate-900">Manage brands</h3>
              <p className="m-0 text-xs text-slate-500">{employee.fullName} · {employee.employeeId}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 border-0 bg-transparent cursor-pointer" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={save} className="p-5 space-y-4">
          <p className="m-0 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            Select every brand this employee can work in. Attendance, leave, selfie verification, and salary/payroll stay tied to the <b>Primary Brand</b>.
          </p>

          {error && <p role="alert" className="m-0 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}

          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {activeBrands.map((b) => {
              const checked = selected.includes(b.brandId);
              const isPrimary = b.brandId === primaryBrandId;
              return (
                <div
                  key={b.brandId}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition ${checked ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'}`}
                >
                  <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPrimary}
                      onChange={() => toggle(b.brandId)}
                      data-testid={`mb-check-${b.brandId}`}
                    />
                    <span className="text-sm font-semibold text-slate-900 truncate">{b.name}</span>
                  </label>
                  {isPrimary ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white shrink-0">
                      <Check className="w-3 h-3" /> Primary
                    </span>
                  ) : checked ? (
                    <button
                      type="button"
                      onClick={() => choosePrimary(b.brandId)}
                      className="text-[11px] font-bold text-slate-600 hover:text-emerald-700 bg-white border border-slate-200 hover:border-emerald-300 rounded-full px-2.5 py-0.5 cursor-pointer shrink-0"
                    >
                      Make primary
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <span className="text-xs font-semibold text-slate-500">{selected.length} brand{selected.length === 1 ? '' : 's'} selected</span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy || selected.length === 0} data-testid="mb-save" className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl border-0 cursor-pointer disabled:opacity-50">
                {busy ? 'Saving…' : 'Save brands'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
