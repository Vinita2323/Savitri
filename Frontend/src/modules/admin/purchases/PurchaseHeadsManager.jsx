import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Edit2, FolderTree, Plus, Search, Trash2 } from 'lucide-react';
import purchaseHeadService from '../../../services/purchaseHeadService';
import { Badge, Card, Empty, Notice, Spinner, btnGhost, btnPrimary, inputCls } from '../../employee/components/ui';
import { Labeled, Modal } from './purchaseUi';

const EMPTY_FORM = { name: '', code: '', description: '', status: 'ACTIVE' };

export default function PurchaseHeadsManager() {
  const [heads, setHeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({});

  // Modal state: { kind: 'head'|'sub', mode: 'create'|'edit', headId?, item? }
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalErr, setModalErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await purchaseHeadService.list({ includeInactive: 1, withCounts: 1, search });
      const rows = res?.heads || [];
      setHeads(rows);
      setExpanded((prev) => {
        const next = { ...prev };
        for (const h of rows) {
          if (next[h.id] === undefined) next[h.id] = true;
        }
        return next;
      });
    } catch (e) {
      setError(e.message || 'Could not load purchase heads.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const openHeadCreate = () => {
    setForm(EMPTY_FORM);
    setModalErr('');
    setModal({ kind: 'head', mode: 'create' });
  };

  const openHeadEdit = (head) => {
    setForm({ name: head.name, code: head.code || '', description: head.description || '', status: head.status });
    setModalErr('');
    setModal({ kind: 'head', mode: 'edit', item: head });
  };

  const openSubCreate = (head) => {
    setForm(EMPTY_FORM);
    setModalErr('');
    setModal({ kind: 'sub', mode: 'create', headId: head.id, headName: head.name });
  };

  const openSubEdit = (head, sub) => {
    setForm({ name: sub.name, code: sub.code || '', description: sub.description || '', status: sub.status });
    setModalErr('');
    setModal({ kind: 'sub', mode: 'edit', headId: head.id, headName: head.name, item: sub });
  };

  const submitModal = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setModalErr('Name is required.');
      return;
    }
    setSaving(true);
    setModalErr('');
    try {
      if (modal.kind === 'head') {
        if (modal.mode === 'create') {
          await purchaseHeadService.createHead(form);
          flash('Purchase Head created.');
        } else {
          await purchaseHeadService.updateHead(modal.item.id, form);
          flash('Purchase Head updated.');
        }
      } else if (modal.mode === 'create') {
        await purchaseHeadService.createSubHead(modal.headId, form);
        setExpanded((p) => ({ ...p, [modal.headId]: true }));
        flash('Purchase Sub-Head created.');
      } else {
        await purchaseHeadService.updateSubHead(modal.item.id, form);
        flash('Purchase Sub-Head updated.');
      }
      setModal(null);
      await load();
    } catch (err) {
      setModalErr(err.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const toggleHeadStatus = async (head) => {
    setError('');
    try {
      const next = head.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await purchaseHeadService.updateHead(head.id, { status: next });
      flash(`"${head.name}" marked ${next === 'ACTIVE' ? 'Active' : 'Inactive'}.`);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const toggleSubStatus = async (sub) => {
    setError('');
    try {
      const next = sub.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await purchaseHeadService.updateSubHead(sub.id, { status: next });
      flash(`"${sub.name}" marked ${next === 'ACTIVE' ? 'Active' : 'Inactive'}.`);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const removeHead = async (head) => {
    if (!window.confirm(`Delete Purchase Head "${head.name}"?`)) return;
    setError('');
    try {
      await purchaseHeadService.deleteHead(head.id);
      flash(`Purchase Head "${head.name}" deleted.`);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const removeSub = async (sub) => {
    if (!window.confirm(`Delete Purchase Sub-Head "${sub.name}"?`)) return;
    setError('');
    try {
      await purchaseHeadService.deleteSubHead(sub.id);
      flash(`Purchase Sub-Head "${sub.name}" deleted.`);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="space-y-4" data-testid="purchase-heads-manager">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <FolderTree size={18} />
            </span>
            <div>
              <h2 className="m-0 text-base font-extrabold text-slate-900">Purchase Heads & Sub-Heads</h2>
              <p className="m-0 text-xs text-slate-500">
                Create and manage categories (Heads) and subcategories (Sub-Heads) required when recording purchases.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                data-testid="phm-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search heads or sub-heads…"
                className={`${inputCls} !w-60 !py-2 !pl-8`}
              />
            </div>
            <button type="button" data-testid="phm-add-head" className={btnPrimary} onClick={openHeadCreate}>
              <Plus size={15} /> New Purchase Head
            </button>
          </div>
        </div>
      </Card>

      {notice && <Notice type="success">{notice}</Notice>}
      {error && <Notice type="error">{error}</Notice>}

      {loading ? (
        <Spinner />
      ) : heads.length === 0 ? (
        <Card>
          <Empty>No Purchase Heads created yet. Click &quot;New Purchase Head&quot; to create your first category.</Empty>
        </Card>
      ) : (
        <div className="space-y-3">
          {heads.map((h) => {
            const isOpen = expanded[h.id] !== false;
            return (
              <div key={h.id} data-testid="phm-head-card" className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50/70 border-b border-slate-100">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setExpanded((p) => ({ ...p, [h.id]: !isOpen }))}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
                      aria-label={isOpen ? 'Collapse' : 'Expand'}
                    >
                      {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{h.name}</span>
                        {h.code && <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[11px] font-mono text-slate-700">{h.code}</span>}
                        <Badge tone={h.status === 'ACTIVE' ? 'green' : 'slate'}>{h.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>
                        <span className="text-xs text-slate-500">
                          {h.subHeads.length} sub-head{h.subHeads.length === 1 ? '' : 's'}
                          {typeof h.purchaseCount === 'number' ? ` · ${h.purchaseCount} purchase${h.purchaseCount === 1 ? '' : 's'}` : ''}
                        </span>
                      </div>
                      {h.description && <p className="m-0 mt-0.5 text-xs text-slate-500 truncate">{h.description}</p>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" data-testid="phm-add-sub" className={`${btnGhost} !py-1.5 !px-2.5 !text-xs`} onClick={() => openSubCreate(h)}>
                      <Plus size={13} className="inline mr-1" /> Add Sub-Head
                    </button>
                    <button type="button" className={`${btnGhost} !py-1.5 !px-2.5 !text-xs`} onClick={() => toggleHeadStatus(h)}>
                      {h.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button type="button" className={`${btnGhost} !py-1.5 !px-2 !text-xs`} onClick={() => openHeadEdit(h)} title="Edit Head">
                      <Edit2 size={13} />
                    </button>
                    <button type="button" className={`${btnGhost} !py-1.5 !px-2 !text-xs text-rose-600 hover:bg-rose-50`} onClick={() => removeHead(h)} title="Delete Head">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-4 py-3">
                    {h.subHeads.length === 0 ? (
                      <p className="m-0 text-xs text-slate-400">No Sub-Heads added under &quot;{h.name}&quot; yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {h.subHeads.map((s) => (
                          <div key={s.id} data-testid="phm-sub-row" className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-semibold text-slate-800">{s.name}</span>
                                {s.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono text-slate-600">{s.code}</span>}
                                <Badge tone={s.status === 'ACTIVE' ? 'green' : 'slate'}>{s.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>
                                {typeof s.purchaseCount === 'number' && (
                                  <span className="text-xs text-slate-400">{s.purchaseCount} purchase{s.purchaseCount === 1 ? '' : 's'}</span>
                                )}
                              </div>
                              {s.description && <p className="m-0 text-xs text-slate-400">{s.description}</p>}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button type="button" className={`${btnGhost} !py-1 !px-2 !text-xs`} onClick={() => toggleSubStatus(s)}>
                                {s.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                              </button>
                              <button type="button" className={`${btnGhost} !py-1 !px-2 !text-xs`} onClick={() => openSubEdit(h, s)} title="Edit Sub-Head">
                                <Edit2 size={13} />
                              </button>
                              <button type="button" className={`${btnGhost} !py-1 !px-2 !text-xs text-rose-600 hover:bg-rose-50`} onClick={() => removeSub(s)} title="Delete Sub-Head">
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modal && (
        <Modal
          title={
            modal.kind === 'head'
              ? modal.mode === 'create'
                ? 'New Purchase Head'
                : `Edit Purchase Head: ${modal.item.name}`
              : modal.mode === 'create'
                ? `Add Sub-Head under "${modal.headName}"`
                : `Edit Sub-Head (${modal.headName})`
          }
          onClose={() => !saving && setModal(null)}
          testId="phm-modal"
        >
          <form onSubmit={submitModal} className="space-y-3 text-sm">
            <Labeled label="Name *">
              <input
                data-testid="phm-name"
                className={inputCls}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                maxLength={80}
                placeholder={modal.kind === 'head' ? 'e.g. Packaging Material' : 'e.g. Carton Boxes'}
                autoFocus
              />
            </Labeled>
            <div className="grid grid-cols-2 gap-3">
              <Labeled label="Code (optional)">
                <input
                  data-testid="phm-code"
                  className={inputCls}
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  maxLength={24}
                  placeholder="e.g. PKG"
                />
              </Labeled>
              <Labeled label="Status">
                <select
                  data-testid="phm-status"
                  className={inputCls}
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </Labeled>
            </div>
            <Labeled label="Description (optional)">
              <textarea
                data-testid="phm-desc"
                rows={2}
                className={inputCls}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                maxLength={250}
              />
            </Labeled>
            {modalErr && <Notice type="error">{modalErr}</Notice>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className={btnGhost} disabled={saving} onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="submit" data-testid="phm-save" className={btnPrimary} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
