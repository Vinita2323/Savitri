import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, FolderOpen, Image as ImageIcon, Lock, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { Notice, Spinner, btnGhost, btnPrimary, inputCls } from '../components/ui';

const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX = 5 * 1024 * 1024;
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDay = (d) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

const expiryInfo = (expiry, today) => {
  if (!expiry) return null;
  const days = Math.round((new Date(`${expiry}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
  if (days < 0) return { label: `Expired ${fmtDay(expiry)}`, cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  if (days <= 30) return { label: `Expires in ${days} day${days === 1 ? '' : 's'}`, cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  return { label: `Valid till ${fmtDay(expiry)}`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
};

/** Phones cannot show a PDF inside a page, so each page is drawn on a canvas instead */
function PdfPages({ url }) {
  const box = useRef(null);
  const [state, setState] = useState('loading');
  useEffect(() => {
    let dead = false; let task = null;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
        const worker = (await import('pdfjs-dist/build/pdf.worker.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        task = pdfjs.getDocument(url);
        const pdf = await task.promise;
        const host = box.current; if (!host || dead) return;
        host.innerHTML = '';
        const width = host.clientWidth; const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let n = 1; n <= Math.min(pdf.numPages, 30); n += 1) {
          // eslint-disable-next-line no-await-in-loop
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const c = document.createElement('canvas');
          c.width = vp.width; c.height = vp.height; c.style.width = '100%'; c.style.display = 'block'; c.style.marginBottom = '8px'; c.style.background = '#fff';
          host.appendChild(c);
          // eslint-disable-next-line no-await-in-loop
          await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          if (dead) return;
        }
        setState('ready');
      } catch { if (!dead) setState('error'); }
    })();
    return () => { dead = true; task?.destroy?.(); };
  }, [url]);
  return (
    <div className="w-full h-full overflow-auto p-2" data-testid="doc-preview-pdf">
      {state === 'loading' && <p className="text-center text-sm text-slate-500 py-10">Loading document...</p>}
      {state === 'error' && <p className="text-center text-sm text-slate-600 py-10 px-6" data-testid="doc-preview-error">This document could not be shown here. Use Download to open it on your device.</p>}
      <div ref={box} />
    </div>
  );
}

const Modal = ({ title, onClose, children, testId }) => {
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50" role="dialog" aria-label={title} data-testid={testId}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <p className="m-0 text-base font-bold text-slate-900">{title}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

const DocForm = ({ meta, existing, onClose, onSaved }) => {
  const [f, setF] = useState({ title: existing?.title || '', category: existing?.category || meta.categories[0], documentNumber: existing?.documentNumber || '', expiryDate: existing?.expiryDate || '', notes: existing?.notes || '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const input = useRef(null);

  const pick = (e) => {
    const x = e.target.files?.[0];
    if (!x) return;
    if (!ALLOWED.includes(x.type)) { setError('Only PDF, JPG, PNG or WEBP files are accepted.'); e.target.value = ''; setFile(null); return; }
    if (x.size > MAX) { setError('The file is larger than 5 MB.'); e.target.value = ''; setFile(null); return; }
    setError(''); setFile(x);
    if (!f.title) setF((p) => ({ ...p, title: x.name.replace(/\.[^.]+$/, '').slice(0, 120) }));
  };
  const save = async (e) => {
    e.preventDefault(); setError('');
    if (!f.title.trim()) { setError('Give the document a title (for example "Aadhaar card").'); return; }
    if (!existing && !file) { setError('Choose a file to upload.'); return; }
    setBusy(true);
    try {
      const r = existing ? await employeePortalService.updateDocument(existing.id, f, file, setPct) : await employeePortalService.addDocument(f, file, setPct);
      onSaved(r.document);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  return (
    <Modal title={existing ? 'Edit document' : 'Add a document'} onClose={onClose} testId="doc-form">
      <form onSubmit={save} className="space-y-3">
        {error && <Notice type="error">{error}</Notice>}
        <label className="block text-xs font-semibold text-slate-600">Title<input data-testid="doc-title" className={`${inputCls} mt-1`} value={f.title} onChange={set('title')} maxLength={120} placeholder="e.g. Aadhaar card" /></label>
        <label className="block text-xs font-semibold text-slate-600">Type<select data-testid="doc-category" className={`${inputCls} mt-1`} value={f.category} onChange={set('category')}>{meta.categories.map((c) => <option key={c}>{c}</option>)}</select></label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-slate-600">Document number (optional)<input className={`${inputCls} mt-1`} value={f.documentNumber} onChange={set('documentNumber')} maxLength={60} /></label>
          <label className="block text-xs font-semibold text-slate-600">Expiry date (optional)<input type="date" className={`${inputCls} mt-1`} value={f.expiryDate} onChange={set('expiryDate')} /></label>
        </div>
        <label className="block text-xs font-semibold text-slate-600">Notes (optional)<textarea rows={2} className={`${inputCls} mt-1`} value={f.notes} onChange={set('notes')} maxLength={500} /></label>
        <div>
          <p className="m-0 mb-1 text-xs font-semibold text-slate-600">{existing ? 'Replace the file (optional)' : 'File'}</p>
          <label className={`flex items-center gap-3 rounded-xl border-2 border-dashed px-4 py-4 cursor-pointer transition-colors ${file ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-300 bg-slate-50 hover:bg-slate-100'}`}>
            <span className="w-10 h-10 shrink-0 rounded-lg bg-white border border-slate-200 text-emerald-600 flex items-center justify-center"><Upload className="w-5 h-5" /></span>
            <span className="min-w-0 text-sm"><span className="block font-semibold text-slate-800 truncate">{file ? file.name : 'Tap to choose a file'}</span><span className="block text-xs text-slate-500">{file ? fmtSize(file.size) : 'PDF, JPG, PNG or WEBP'}</span></span>
            <input ref={input} data-testid="doc-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={pick} className="sr-only" />
          </label>
          <p className="m-0 mt-1 text-[11px] text-slate-400">Up to 5 MB. Only you can see what you save here.</p>
        </div>
        {busy && <div className="h-1.5 rounded bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} /></div>}
        <div className="flex gap-2 pt-1 [&>button]:flex-1 sm:[&>button]:flex-none sm:justify-end">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" data-testid="doc-save" className={btnPrimary} disabled={busy}><Upload className="w-4 h-4 inline mr-1.5 -mt-0.5" />{busy ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
};

const TONE = { 'Identity proof': 'bg-indigo-50 text-indigo-600', 'Address proof': 'bg-sky-50 text-sky-600', 'PAN / Tax': 'bg-amber-50 text-amber-600', 'Education / Certificate': 'bg-violet-50 text-violet-600', 'Bank': 'bg-emerald-50 text-emerald-600' };

const Row = ({ d, today, onOpen, onDownload, onEdit, onDelete, busy }) => {
  const exp = expiryInfo(d.expiryDate, today);
  const Icon = /image/.test(d.mime || '') ? ImageIcon : FileText;
  const act = '!py-1 sm:!py-1.5 !px-2 text-xs flex-1 justify-center whitespace-nowrap';
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 flex flex-col gap-2 sm:gap-3 shadow-xs hover:shadow-sm transition-shadow" data-testid="doc-row" data-source={d.source}>
      <div className="flex items-start gap-3">
        <span className={`w-9 h-9 sm:w-11 sm:h-11 shrink-0 rounded-xl flex items-center justify-center ${TONE[d.category] || 'bg-emerald-50 text-emerald-600'}`}><Icon className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="m-0 font-semibold text-slate-900 leading-snug break-words">{d.title}</p>
          <p className="m-0 mt-0.5 text-xs text-slate-500">{d.category}{d.documentNumber ? ` · ${d.documentNumber}` : ''}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
        <span>Added {fmtDay(d.uploadedAt)}</span>
        {d.size ? <span>{fmtSize(d.size)}</span> : null}
        {exp && <span className={`px-2 py-0.5 rounded-full border font-semibold ${exp.cls}`}>{exp.label}</span>}
      </div>
      {d.notes && <p className="m-0 text-xs text-slate-500 break-words bg-slate-50 rounded-lg px-2.5 py-1.5">{d.notes}</p>}
      <div className="mt-auto pt-2 sm:pt-3 border-t border-slate-100 flex gap-1.5">
        <button type="button" data-testid="doc-view" className={`${btnGhost} ${act}`} disabled={busy} onClick={() => onOpen(d)}><Eye className="w-3.5 h-3.5 inline mr-1" />View</button>
        {!d.url && <button type="button" data-testid="doc-download" className={`${btnGhost} ${act}`} disabled={busy} onClick={() => onDownload(d)}><Download className="w-3.5 h-3.5 inline mr-1" />Download</button>}
        {d.source === 'SELF' && <button type="button" data-testid="doc-edit" className={`${btnGhost} ${act}`} onClick={() => onEdit(d)}><Pencil className="w-3.5 h-3.5 inline mr-1" />Edit</button>}
        {d.source === 'SELF' && <button type="button" data-testid="doc-delete" aria-label="Delete" className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 px-2.5 py-1.5 cursor-pointer shrink-0" onClick={() => onDelete(d)}><Trash2 className="w-3.5 h-3.5" /></button>}
      </div>
    </li>
  );
};

const Section = ({ icon: Icon, title, count, hint, children }) => (
  <section className="space-y-2 sm:space-y-3">
    <div className="flex items-center gap-2">
      <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center"><Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" /></span>
      <div className="min-w-0"><h2 className="m-0 text-sm sm:text-base font-bold text-slate-900">{title} <span className="text-sm font-semibold text-slate-400">({count})</span></h2>{hint && <p className="m-0 text-[11px] sm:text-xs text-slate-500">{hint}</p>}</div>
    </div>
    {children}
  </section>
);

export default function PortalDocuments() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState(null); // { existing? }
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null); // { title, url, kind, fileName, external }

  const load = useCallback(() => employeePortalService.documents().then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  // "View" shows the file inside this page (no new tab); Download saves it
  const open = async (d, download = false) => {
    setBusy(true); setError('');
    try {
      if (d.url && !download) { setPreview({ title: d.title, url: d.url, kind: /\.(png|jpe?g|webp|gif)(\?|$)/i.test(d.url) ? 'image' : 'frame', fileName: d.title, external: true }); return; }
      const blob = await employeePortalService.documentBlob(d.id, download);
      const url = URL.createObjectURL(blob);
      if (download) { const a = document.createElement('a'); a.href = url; a.download = d.fileName || 'document'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); } else setPreview({ title: d.title, url, kind: /^image\//.test(blob.type) ? 'image' : (window.matchMedia?.('(max-width: 1023px)').matches ? 'pdf' : 'frame'), fileName: d.fileName, doc: d });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const closePreview = () => { if (preview && !preview.external) URL.revokeObjectURL(preview.url); setPreview(null); };
  const remove = async () => {
    const d = confirm; setConfirm(null); setBusy(true); setError('');
    try { await employeePortalService.deleteDocument(d.id); setMsg('Document deleted.'); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (!data) return <div className="py-10">{error ? <Notice type="error">{error}</Notice> : <Spinner />}</div>;
  const mine = data.documents.filter((d) => d.source === 'SELF');
  const list = (rows, props) => <ul className="m-0 p-0 list-none grid gap-2.5 sm:gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((d) => <Row key={d.id} d={d} today={data.today} busy={busy} onOpen={(x) => open(x)} onDownload={(x) => open(x, true)} {...props} />)}</ul>;

  return (
    <div className="space-y-4 sm:space-y-6" data-testid="documents-page">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 text-lg sm:text-2xl font-bold text-slate-900 leading-tight">My Documents</h1>
          <p className="m-0 mt-0.5 text-xs sm:text-sm text-slate-500"><span className="sm:hidden">Your private papers, kept safe.</span><span className="hidden sm:inline">Keep your certificates, ID proofs and other papers here for safe keeping. Only you can see them.</span></p>
        </div>
        <button type="button" data-testid="doc-add" className={`${btnPrimary} shrink-0 !py-2 !px-3.5 text-sm`} onClick={() => setForm({})}><Plus className="w-4 h-4 inline mr-1 -mt-0.5" />Add</button>
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {msg && <Notice type="success">{msg}</Notice>}

      <Section icon={Lock} title="Saved by me" count={mine.length} hint="Private. Only you can see these.">
        {mine.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white px-4 py-5 sm:px-6 sm:py-10 text-center">
            <span className="mx-auto w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><Upload className="w-5 h-5 sm:w-6 sm:h-6" /></span>
            <p className="m-0 mt-2 sm:mt-3 text-sm sm:text-base font-semibold text-slate-900">No documents saved yet</p>
            <p className="m-0 mt-1 text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">Certificates, ID proofs and other papers, always at hand.</p>
            <button type="button" data-testid="doc-add-empty" className={`${btnPrimary} mt-3 sm:mt-4 !py-2 text-sm`} onClick={() => setForm({})}><Plus className="w-4 h-4 inline mr-1 -mt-0.5" />Add a document</button>
          </div>
        ) : list(mine, { onEdit: (d) => setForm({ existing: d }), onDelete: setConfirm })}
      </Section>

      {data.registration.length > 0 && (
        <Section icon={FolderOpen} title="Submitted at registration" count={data.registration.length} hint="Documents you uploaded when you registered.">
          {list(data.registration)}
        </Section>
      )}

      {preview && (
        <div className="fixed inset-0 z-[80] bg-slate-900/70 flex flex-col" role="dialog" aria-label={preview.title} data-testid="doc-preview">
          <div className="flex items-center gap-2 bg-white px-3 sm:px-5 py-2.5 border-b border-slate-200">
            <p className="m-0 flex-1 min-w-0 truncate font-bold text-slate-900">{preview.title}</p>
            {preview.doc && <button type="button" className={`${btnGhost} !py-1.5 !px-3 text-xs`} onClick={() => open(preview.doc, true)}><Download className="w-3.5 h-3.5 inline mr-1" />Download</button>}
            <button type="button" data-testid="doc-preview-close" onClick={closePreview} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 border-0 bg-transparent cursor-pointer"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 min-h-0 bg-slate-100 overflow-auto flex items-center justify-center">
            {preview.kind === 'pdf' ? <PdfPages url={preview.url} /> : preview.kind === 'image' ? <img src={preview.url} alt={preview.title} data-testid="doc-preview-img" className="max-w-full max-h-full object-contain" /> : <iframe title={preview.title} src={preview.url} data-testid="doc-preview-frame" className="w-full h-full border-0 bg-white" />}
          </div>
        </div>
      )}

      {form && <DocForm meta={data} existing={form.existing} onClose={() => setForm(null)} onSaved={() => { setForm(null); setMsg(form.existing ? 'Document updated.' : 'Document saved.'); load(); }} />}
      {confirm && (
        <Modal title="Delete this document?" onClose={() => setConfirm(null)} testId="doc-confirm">
          <p className="m-0 text-sm text-slate-600">"{confirm.title}" will be removed permanently. This cannot be undone.</p>
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" className={btnGhost} onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" data-testid="doc-confirm-delete" className="rounded-xl bg-rose-600 text-white text-sm font-semibold px-4 py-2 border-0 cursor-pointer" onClick={remove}>Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
