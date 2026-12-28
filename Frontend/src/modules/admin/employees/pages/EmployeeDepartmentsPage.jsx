import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Briefcase, Building2, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { employeeManagementService } from '../../../../services/employeeService';
import { Badge, Card, Empty, Field, Notice, Spinner, btnGhost, btnPrimary, inputCls } from '../../../employee/components/ui';

const parseList = (raw) =>
  [...new Set(String(raw || '').split(',').map((s) => s.trim()).filter(Boolean))];

const DepartmentCard = ({ dep, brandName, canEdit, onRename, onToggle, onDelete, onUpdateDesignations, busy }) => {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(dep.name);
  const [draftDesc, setDraftDesc] = useState(dep.description || '');
  const [newRole, setNewRole] = useState('');

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!draftName.trim()) return;
    await onRename(dep, { name: draftName.trim(), description: draftDesc.trim() });
    setEditing(false);
  };

  const addRole = async (e) => {
    e.preventDefault();
    const toAdd = parseList(newRole);
    if (!toAdd.length) return;
    const merged = [...new Set([...(dep.designations || []), ...toAdd])];
    await onUpdateDesignations(dep, merged);
    setNewRole('');
  };

  const removeRole = async (role) => {
    const next = (dep.designations || []).filter((r) => r !== role);
    await onUpdateDesignations(dep, next);
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white overflow-hidden transition ${dep.isActive === false ? 'opacity-75' : ''}`}
      data-testid="dept-config-card"
    >
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
        {editing ? (
          <form onSubmit={saveEdit} className="flex-1 flex flex-col sm:flex-row gap-2 min-w-[260px]">
            <input className={inputCls} value={draftName} onChange={(e) => setDraftName(e.target.value)} maxLength={80} placeholder="Department name" autoFocus />
            <input className={inputCls} value={draftDesc} onChange={(e) => setDraftDesc(e.target.value)} maxLength={300} placeholder="Description (optional)" />
            <button type="submit" disabled={busy || !draftName.trim()} className={btnPrimary}>Save</button>
            <button type="button" onClick={() => { setEditing(false); setDraftName(dep.name); setDraftDesc(dep.description || ''); }} className={btnGhost}>Cancel</button>
          </form>
        ) : (
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="m-0 text-base font-extrabold text-slate-900">{dep.name}</h3>
              <Badge tone="blue">{brandName}</Badge>
              <Badge tone="slate">{dep.employeeCount || 0} employee{dep.employeeCount === 1 ? '' : 's'}</Badge>
              {dep.isActive === false && <Badge tone="amber">Inactive</Badge>}
            </div>
            {dep.description && <p className="m-0 mt-1 text-xs text-slate-500">{dep.description}</p>}
          </div>
        )}

        {canEdit && !editing && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => { setDraftName(dep.name); setDraftDesc(dep.description || ''); setEditing(true); }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" /> Edit
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggle(dep)}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
            >
              {dep.isActive === false ? 'Activate' : 'Hide'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDelete(dep)}
              title="Delete department"
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent rounded-lg bg-transparent cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="px-5 py-3.5 bg-slate-50/60 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="m-0 text-xs font-bold text-slate-600 uppercase tracking-wide inline-flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-slate-400" />
            Designations ({dep.designations?.length || 0})
          </p>
        </div>

        {dep.designations?.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {dep.designations.map((role) => (
              <span
                key={role}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-800"
              >
                {role}
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => removeRole(role)}
                    aria-label={`Remove ${role}`}
                    className="p-0 border-0 bg-transparent text-slate-400 hover:text-rose-600 cursor-pointer flex items-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
        ) : (
          <p className="m-0 text-xs text-slate-400">No designations added yet for this department.</p>
        )}

        {canEdit && (
          <form onSubmit={addRole} className="flex flex-wrap gap-2 pt-1">
            <input
              type="text"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              placeholder="Add designation(s), comma-separated (e.g. Supervisor, Operator)"
              className={`${inputCls} !py-2 !text-xs flex-1 min-w-[220px] bg-white`}
              data-testid="dept-add-designation-input"
            />
            <button
              type="submit"
              disabled={busy || !newRole.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl border-0 cursor-pointer disabled:opacity-50"
              data-testid="dept-add-designation-btn"
            >
              <Plus className="w-3.5 h-3.5" /> Add designation
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const EmployeeDepartmentsPage = ({ onNavigate }) => {
  const { activeBrandId, brandsList } = useEmployee();
  const isSuper = useLocation().pathname.startsWith('/super-admin');

  const activeBrands = useMemo(
    () => (brandsList || [])
      .map((b) => ({ brandId: b.brandId || b.id, name: b.name, status: b.status }))
      .filter((b) => b.brandId && b.brandId !== 'ALL' && (!b.status || b.status === 'Active')),
    [brandsList]
  );
  const brandNameOf = useCallback(
    (id) => (id === 'ALL' ? 'All Brands' : activeBrands.find((b) => b.brandId === id)?.name || id),
    [activeBrands]
  );

  const [departments, setDepartments] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [scopeBrandId, setScopeBrandId] = useState(
    !isSuper && activeBrandId && activeBrandId !== 'ALL' ? activeBrandId : 'ALL'
  );
  const [description, setDescription] = useState('');
  const [designationsText, setDesignationsText] = useState('');

  useEffect(() => {
    if (!isSuper && activeBrandId && activeBrandId !== 'ALL') setScopeBrandId(activeBrandId);
  }, [isSuper, activeBrandId]);

  const load = useCallback(() => {
    setError('');
    const params = activeBrandId && activeBrandId !== 'ALL' ? { brandId: activeBrandId } : {};
    return employeeManagementService
      .listDepartments(params)
      .then((r) => setDepartments(r.departments || []))
      .catch((e) => setError(e.message));
  }, [activeBrandId]);

  useEffect(() => {
    setDepartments(null);
    load();
  }, [load]);

  const run = async (fn, okText) => {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await fn();
      await load();
      if (okText) setMsg(okText);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await run(async () => {
      await employeeManagementService.createDepartment({
        name: name.trim(),
        brandId: scopeBrandId,
        description: description.trim(),
        designations: parseList(designationsText),
      });
      setName('');
      setDescription('');
      setDesignationsText('');
    }, `Department "${name.trim()}" added.`);
  };

  const filtered = (departments || []).filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name?.toLowerCase().includes(q) ||
      d.description?.toLowerCase().includes(q) ||
      (d.designations || []).some((r) => r.toLowerCase().includes(q))
    );
  });

  const totalDesignations = (departments || []).reduce((sum, d) => sum + (d.designations?.length || 0), 0);

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <EmployeeHeader activeTabName="departments" onNavigate={onNavigate} />

      <div className="px-4 sm:px-6 pt-6 space-y-5 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-xl font-extrabold text-slate-900">Departments &amp; Designations</h2>
            <p className="m-0 mt-1 text-sm text-slate-500">
              Configure dynamic departments and roles used across Employee Directory and self-registration.
            </p>
          </div>
          {departments && (
            <div className="flex gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-emerald-600" /> {departments.length} Departments
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-sky-600" /> {totalDesignations} Designations
              </span>
            </div>
          )}
        </div>

        {error && <Notice type="error">{error}</Notice>}
        {msg && <Notice type="success">{msg}</Notice>}

        <Card title="Add new department & designations">
          <form onSubmit={create} className="space-y-3" data-testid="dept-create-form">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Field label="Department name *">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Field Operations"
                  className={inputCls}
                  data-testid="dept-config-name"
                />
              </Field>
              <Field label="Brand scope">
                <select
                  value={scopeBrandId}
                  disabled={!isSuper}
                  onChange={(e) => setScopeBrandId(e.target.value)}
                  className={inputCls}
                  data-testid="dept-config-brand"
                >
                  {isSuper && <option value="ALL">All Brands (shared)</option>}
                  {activeBrands.map((b) => (
                    <option key={b.brandId} value={b.brandId}>{b.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Description (optional)">
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={300}
                  placeholder="Short note about this department"
                  className={inputCls}
                />
              </Field>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <Field label="Designations (comma-separated, optional)">
                  <input
                    type="text"
                    value={designationsText}
                    onChange={(e) => setDesignationsText(e.target.value)}
                    placeholder="e.g. Plant Manager, Supervisor, Field Executive, Labour"
                    className={inputCls}
                    data-testid="dept-config-designations"
                  />
                </Field>
              </div>
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className={`${btnPrimary} whitespace-nowrap`}
                data-testid="dept-config-submit"
              >
                <Plus className="w-4 h-4 inline mr-1" /> Add department
              </button>
            </div>
          </form>
        </Card>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department or designation..."
            className={`${inputCls} pl-10 !py-2.5 !text-sm bg-white`}
          />
        </div>

        {!departments && !error && <Spinner />}
        {departments && filtered.length === 0 && (
          <Card>
            <Empty>{departments.length ? 'No departments or designations match your search.' : 'No departments configured yet. Add the first one above.'}</Empty>
          </Card>
        )}

        {departments && filtered.length > 0 && (
          <div className="grid gap-4">
            {filtered.map((dep) => (
              <DepartmentCard
                key={dep._id}
                dep={dep}
                brandName={brandNameOf(dep.brandId)}
                canEdit={dep.brandId !== 'ALL' || isSuper}
                busy={busy}
                onRename={(d, body) => run(() => employeeManagementService.updateDepartment(d._id, body), `Updated "${body.name}".`)}
                onToggle={(d) => run(() => employeeManagementService.updateDepartment(d._id, { isActive: d.isActive === false }), `${d.name} ${d.isActive === false ? 'activated' : 'hidden'}.`)}
                onDelete={(d) => {
                  if (!window.confirm(`Delete department "${d.name}"?`)) return;
                  run(() => employeeManagementService.deleteDepartment(d._id), `Deleted "${d.name}".`);
                }}
                onUpdateDesignations={(d, designations) => run(() => employeeManagementService.updateDepartment(d._id, { designations }), `Updated designations for "${d.name}".`)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default EmployeeDepartmentsPage;
