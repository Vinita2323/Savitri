import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import adminDocumentService from '../services/adminDocumentService';
import { DOC_ICON_OPTIONS, getDocumentIcon } from '../utils/documentPages';

const inputCls =
  'w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30';

/** Modal allowing Admins and Super Admins to create, rename, reorder, and delete their My Documents sidebar sections. */
export default function ManageDocumentSectionsModal({ onClose, onChanged }) {
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Create form
  const [newLabel, setNewLabel] = useState('');
  const [newHint, setNewHint] = useState('');
  const [newIcon, setNewIcon] = useState('folder');
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editHint, setEditHint] = useState('');
  const [editIcon, setEditIcon] = useState('folder');

  // Inline delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const load = async () => {
    try {
      const data = await adminDocumentService.listSections();
      setSections(Array.isArray(data?.sections) ? data.sections : []);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load document sections.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) {
      setError('Enter a section name.');
      return;
    }
    setCreating(true);
    setError('');
    setMsg('');
    try {
      await adminDocumentService.createSection({ label, hint: newHint.trim(), icon: newIcon });
      setNewLabel('');
      setNewHint('');
      setNewIcon('folder');
      setMsg(`Section "${label}" created.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (s) => {
    setEditingId(s.id);
    setEditLabel(s.label);
    setEditHint(s.hint || '');
    setEditIcon(s.icon || 'folder');
    setConfirmDeleteId('');
    setError('');
    setMsg('');
  };

  const saveEdit = async (s) => {
    const label = editLabel.trim();
    if (!label) {
      setError('Section name cannot be empty.');
      return;
    }
    setBusyId(s.id);
    setError('');
    setMsg('');
    try {
      await adminDocumentService.updateSection(s.id, {
        label,
        hint: editHint.trim(),
        icon: editIcon,
      });
      setEditingId('');
      setMsg(`Section "${label}" updated.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const move = async (index, dir) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const a = sections[index];
    const b = sections[targetIdx];
    const orderA = b.order ?? targetIdx + 1;
    const orderB = a.order ?? index + 1;
    const finalOrderA = orderA === orderB ? targetIdx + 1 : orderA;
    const finalOrderB = orderA === orderB ? index + 1 : orderB;
    setBusyId(a.id);
    setError('');
    try {
      await Promise.all([
        adminDocumentService.updateSection(a.id, { order: finalOrderA }),
        adminDocumentService.updateSection(b.id, { order: finalOrderB }),
      ]);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (s) => {
    setBusyId(s.id);
    setError('');
    setMsg('');
    try {
      await adminDocumentService.deleteSection(s.id);
      setConfirmDeleteId('');
      setMsg(`Section "${s.label}" deleted.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-slate-900/55 backdrop-blur-[1px]"
      role="dialog"
      aria-label="Manage document sections"
      data-testid="manage-doc-sections-modal"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-slate-800">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#243D12] text-white flex items-center justify-center">
              <FolderPlus size={18} />
            </div>
            <div>
              <h3 className="m-0 text-base font-bold text-slate-900">Manage Document Sections</h3>
              <p className="m-0 text-xs text-slate-500">Create, rename, reorder, or remove sections in your sidebar.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 border-0 bg-transparent cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {error && (
            <p role="alert" className="m-0 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </p>
          )}
          {msg && (
            <p className="m-0 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {msg}
            </p>
          )}

          {/* Create section form */}
          <form onSubmit={handleCreate} className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-3">
            <p className="m-0 text-xs font-bold uppercase tracking-wide text-emerald-900">Add new section</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-700">
                Section name *
                <input
                  type="text"
                  value={newLabel}
                  maxLength={60}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Vehicle Documents"
                  className={`${inputCls} mt-1`}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Short description (optional)
                <input
                  type="text"
                  value={newHint}
                  maxLength={160}
                  onChange={(e) => setNewHint(e.target.value)}
                  placeholder="e.g. RC, insurance, PUC papers"
                  className={`${inputCls} mt-1`}
                />
              </label>
            </div>
            <div>
              <p className="m-0 mb-1.5 text-xs font-semibold text-slate-700">Icon</p>
              <div className="flex flex-wrap gap-1.5">
                {DOC_ICON_OPTIONS.map((opt) => {
                  const Icon = getDocumentIcon(opt.key);
                  const active = newIcon === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setNewIcon(opt.key)}
                      title={opt.label}
                      className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      <Icon size={15} />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white border-0 cursor-pointer disabled:opacity-60"
              >
                <FolderPlus size={14} /> {creating ? 'Adding…' : 'Add section'}
              </button>
            </div>
          </form>

          {/* Existing sections list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-slate-500">
                Your sidebar sections ({sections.length})
              </p>
              <span className="text-[11px] text-slate-400">“All Documents” always stays at the top</span>
            </div>

            {loading && <p className="m-0 text-sm text-slate-500 py-4 text-center">Loading sections…</p>}

            {!loading && sections.length === 0 && (
              <p className="m-0 text-sm text-slate-500 py-4 text-center">No custom sections yet.</p>
            )}

            {!loading && sections.map((s, idx) => {
              const Icon = getDocumentIcon(s.icon, s.slug);
              const isEditing = editingId === s.id;
              const isConfirming = confirmDeleteId === s.id;
              const disabled = busyId === s.id;

              return (
                <div
                  key={s.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    idx % 2 === 0 ? 'bg-white border-slate-200' : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={editLabel}
                          maxLength={60}
                          onChange={(e) => setEditLabel(e.target.value)}
                          placeholder="Section name"
                          className={inputCls}
                        />
                        <input
                          type="text"
                          value={editHint}
                          maxLength={160}
                          onChange={(e) => setEditHint(e.target.value)}
                          placeholder="Short description (optional)"
                          className={inputCls}
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {DOC_ICON_OPTIONS.map((opt) => {
                          const OptIcon = getDocumentIcon(opt.key);
                          const active = editIcon === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => setEditIcon(opt.key)}
                              title={opt.label}
                              className={`p-1.5 rounded-lg border cursor-pointer ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              <OptIcon size={14} />
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId('')}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 border-0 bg-transparent cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => saveEdit(s)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white border-0 cursor-pointer disabled:opacity-60"
                        >
                          <Check size={13} /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                        <Icon size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="m-0 text-sm font-semibold text-slate-900 truncate">{s.label}</p>
                          <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            {s.docCount || 0} {s.docCount === 1 ? 'doc' : 'docs'}
                          </span>
                        </div>
                        {s.hint && <p className="m-0 text-xs text-slate-500 truncate">{s.hint}</p>}
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId('')}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 border border-slate-200 bg-white cursor-pointer"
                          >
                            Keep
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleDelete(s)}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white border-0 cursor-pointer disabled:opacity-60"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={disabled || idx === 0}
                            onClick={() => move(idx, -1)}
                            title="Move up"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={disabled || idx === sections.length - 1}
                            onClick={() => move(idx, 1)}
                            title="Move down"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => startEdit(s)}
                            title="Edit section"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={disabled || s.docCount > 0}
                            onClick={() => { setError(''); setMsg(''); setConfirmDeleteId(s.id); }}
                            title={s.docCount > 0 ? 'Move or delete documents inside this section first' : 'Delete section'}
                            className="p-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold bg-slate-800 hover:bg-slate-900 text-white border-0 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
