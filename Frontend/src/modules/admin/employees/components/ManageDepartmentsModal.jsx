import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Edit2, Plus, Trash2, X } from 'lucide-react';
import { employeeManagementService } from '../../../../services/employeeService';

/**
 * Dynamic department manager (Super Admin: all-brand or per-brand departments).
 * Reuses /employee-management/departments (EmployeeDepartment model).
 */
export default function ManageDepartmentsModal({ brands, activeBrandId, isSuper, onClose, onChanged }) {
  const activeBrands = useMemo(
    () => (brands || [])
      .map((b) => ({ brandId: b.brandId || b.id, name: b.name, status: b.status }))
      .filter((b) => b.brandId && b.brandId !== 'ALL' && (!b.status || b.status === 'Active')),
    [brands]
  );
  const brandNameOf = useCallback(
    (id) => (id === 'ALL' ? 'All Brands' : activeBrands.find((b) => b.brandId === id)?.name || id),
    [activeBrands]
  );

  const [departments, setDepartments] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [scopeBrandId, setScopeBrandId] = useState(
    !isSuper && activeBrandId && activeBrandId !== 'ALL' ? activeBrandId : 'ALL'
  );
  const [editing, setEditing] = useState(null); // { _id, name }

  const load = useCallback(() => {
    setError('');
    const params = activeBrandId && activeBrandId !== 'ALL' ? { brandId: activeBrandId } : {};
    return employeeManagementService
      .listDepartments(params)
      .then((r) => setDepartments(r.departments || []))
      .catch((e) => setError(e.message));
  }, [activeBrandId]);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    setError('');
    try {
      const r = await employeeManagementService.createDepartment({ name: clean, brandId: scopeBrandId });
      setName('');
      await load();
      onChanged?.(r.department?.name || clean);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveRename = async (e) => {
    e.preventDefault();
    const clean = editing?.name?.trim();
    if (!editing || !clean) return;
    setBusy(true);
    setError('');
    try {
      await employeeManagementService.updateDepartment(editing._id, { name: clean });
      setEditing(null);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (dep) => {
    setBusy(true);
    setError('');
    try {
      await employeeManagementService.updateDepartment(dep._id, { isActive: !dep.isActive });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (dep) => {
    if (!window.confirm(`Delete department "${dep.name}"?`)) return;
    setBusy(true);
    setError('');
    try {
      await employeeManagementService.deleteDepartment(dep._id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
        data-testid="manage-departments-modal"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </span>
            <div>
              <h3 className="m-0 text-base font-extrabold text-slate-900">Manage departments</h3>
              <p className="m-0 text-xs text-slate-500">Add, rename, activate, or remove employee departments</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 border-0 bg-transparent cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <p role="alert" className="m-0 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}

          <form onSubmit={add} className="flex flex-wrap gap-2 items-center bg-slate-50 border border-slate-200 rounded-xl p-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="New department name (e.g. Field Operations)"
              data-testid="dept-new-name"
              className="flex-1 min-w-[180px] text-sm px-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 font-medium"
            />
            {isSuper && (
              <select
                aria-label="Department brand scope"
                value={scopeBrandId}
                onChange={(e) => setScopeBrandId(e.target.value)}
                data-testid="dept-new-brand"
                className="text-xs font-semibold px-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">All Brands</option>
                {activeBrands.map((b) => (
                  <option key={b.brandId} value={b.brandId}>{b.name}</option>
                ))}
              </select>
            )}
            <button
              type="submit"
              disabled={busy || !name.trim()}
              data-testid="dept-add-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg border-0 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>

          {!departments && !error && (
            <p className="m-0 text-sm text-slate-400 text-center py-6">Loading departments…</p>
          )}

          {departments && departments.length === 0 && (
            <p className="m-0 text-sm text-slate-500 text-center py-6 border border-dashed border-slate-200 rounded-xl">
              No departments created yet. Add your first department above.
            </p>
          )}

          {departments && departments.length > 0 && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {departments.map((d) => {
                const canEdit = d.brandId !== 'ALL' || isSuper;
                const isEditing = editing?._id === d._id;
                return (
                  <div key={d._id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white" data-testid="dept-row">
                    {isEditing ? (
                      <form onSubmit={saveRename} className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={editing.name}
                          onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                          maxLength={80}
                          autoFocus
                          className="flex-1 text-sm px-2.5 py-1.5 border border-emerald-400 rounded-lg focus:outline-none"
                        />
                        <button type="submit" disabled={busy} className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-bold rounded-lg border-0 cursor-pointer">Save</button>
                        <button type="button" onClick={() => setEditing(null)} className="px-2.5 py-1.5 bg-slate-100 text-slate-600 text-xs font-semibold rounded-lg border-0 cursor-pointer">Cancel</button>
                      </form>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-sm font-semibold ${d.isActive === false ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{d.name}</span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{brandNameOf(d.brandId)}</span>
                            {d.isActive === false && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Inactive</span>}
                          </div>
                          <p className="m-0 text-[11.5px] text-slate-400">{d.employeeCount || 0} employee{d.employeeCount === 1 ? '' : 's'}</p>
                        </div>
                        {canEdit && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditing({ _id: d._id, name: d.name })}
                              title="Rename"
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg border-0 bg-transparent cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => toggleActive(d)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg border-0 cursor-pointer"
                            >
                              {d.isActive === false ? 'Activate' : 'Hide'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => remove(d)}
                              title="Delete"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg border-0 bg-transparent cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl border-0 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
