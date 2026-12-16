import React, { useCallback, useEffect, useState } from 'react';
import { AlarmClockOff, ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react';
import { employeeManagementService } from '../../../../services/employeeService';
import { fileHref } from '../../../../utils/fileUrl';
import { currentPosition, parseMapText } from '../../../employee/utils/position';
import { Empty, Notice, Spinner, btnGhost, btnPrimary, fmtDate, fmtDuration, fmtTime, inputCls, todayIST } from '../../../employee/components/ui';

const card = 'bg-white border border-slate-200 rounded-2xl p-6';
const metres = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

const OfficeRow = ({ office, onChange, onRemove }) => {
  const [text, setText] = useState(Number.isFinite(office.latitude) ? `${office.latitude}, ${office.longitude}` : '');
  const [note, setNote] = useState('');
  const typed = (v) => {
    setText(v);
    const p = parseMapText(v);
    setNote(p || !v.trim() ? '' : /goo\.gl/.test(v) ? 'Short links do not contain the position. Open the link, then copy the numbers or the full address from the browser.' : 'Paste a full Google Maps link, or numbers such as 22.7196, 75.8577.');
    onChange({ ...office, latitude: p?.latitude ?? NaN, longitude: p?.longitude ?? NaN });
  };
  const here = async () => {
    setNote('Finding your location…');
    try {
      const p = await currentPosition();
      setText(`${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}`);
      onChange({ ...office, latitude: Number(p.latitude.toFixed(6)), longitude: Number(p.longitude.toFixed(6)) });
      setNote(`Exact to about ${Math.round(p.accuracy)} m. Check it on the map.`);
    } catch (e) { setNote(e.message); }
  };
  return (
    <div data-testid="lw-office" className="rounded-xl border border-slate-200 p-4 space-y-2">
      <div className="grid sm:grid-cols-[1fr_2fr_9rem_auto] gap-3 items-end">
        <label className="text-xs font-semibold text-slate-500">Office name<input data-testid="lw-name" className={`${inputCls} mt-1`} maxLength={80} value={office.name} onChange={(e) => onChange({ ...office, name: e.target.value })} /></label>
        <label className="text-xs font-semibold text-slate-500">Google Maps link or position<input data-testid="lw-pos" className={`${inputCls} mt-1`} value={text} onChange={(e) => typed(e.target.value)} /></label>
        <label className="text-xs font-semibold text-slate-500">Allowed distance (m)<input data-testid="lw-radius" type="number" min="50" max="2000" className={`${inputCls} mt-1`} value={office.radiusMeters} onChange={(e) => onChange({ ...office, radiusMeters: e.target.value === '' ? '' : Number(e.target.value) })} /></label>
        <button data-perm="attendance.edit" type="button" className={btnGhost} onClick={onRemove} aria-label={`Remove ${office.name || 'office'}`}><Trash2 className="w-4 h-4" /></button>
      </div>
      <div className="flex flex-wrap gap-4 text-xs font-semibold">
        <button data-perm="attendance.edit" type="button" onClick={here} className="text-emerald-700 bg-transparent border-0 p-0 cursor-pointer inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> I am at this office now</button>
        {Number.isFinite(office.latitude) && <a className="text-emerald-700 inline-flex items-center gap-1" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${office.latitude},${office.longitude}`}><ExternalLink className="w-3.5 h-3.5" /> Check on the map</a>}
      </div>
      {note && <p className="m-0 text-xs font-medium text-amber-700">{note}</p>}
    </div>
  );
};

const Settings = ({ brandId }) => {
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const take = (s) => setForm({ ...s, offices: s.offices.map((o, i) => ({ ...o, key: `o${i}` })) });
  useEffect(() => {
    let alive = true;
    setForm(null); setError(''); setMsg('');
    employeeManagementService.automation({ scope: brandId }).then((d) => alive && take(d.settings)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [brandId]);
  if (!form) return error ? <Notice type="error">{error}</Notice> : <Spinner />;
  const patch = (p) => { setForm((f) => ({ ...f, ...p })); setMsg(''); };
  const save = async () => {
    setBusy(true); setError(''); setMsg('');
    try {
      const d = await employeeManagementService.saveAutomation({ scope: brandId, enabled: form.enabled, from: form.from, overtimeMaxMinutes: Number(form.overtimeMaxMinutes), offices: form.offices.map(({ name, latitude, longitude, radiusMeters }) => ({ name, latitude, longitude, radiusMeters })) });
      take(d.settings);
      setMsg(d.settings.enabled ? `Saved. It applies from ${fmtDate(`${d.settings.from}T12:00:00+05:30`)}.` : 'Saved. Automatic check-out is off.');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2.5 text-[15px] font-semibold text-slate-800"><input data-testid="lw-enabled" type="checkbox" className="w-4.5 h-4.5" checked={form.enabled} onChange={(e) => patch({ enabled: e.target.checked })} /> Check employees out automatically at closing time ({form.closingTime})</label>
      <div className="flex flex-wrap gap-5">
        <label className="text-xs font-semibold text-slate-500">Start date<input data-testid="lw-from" type="date" className={`${inputCls} mt-1`} value={form.from} onChange={(e) => patch({ from: e.target.value })} /></label>
        <label className="text-xs font-semibold text-slate-500">Late work allowed (minutes a day)<input data-testid="lw-max" type="number" min="30" max="480" className={`${inputCls} mt-1`} value={form.overtimeMaxMinutes} onChange={(e) => patch({ overtimeMaxMinutes: e.target.value })} /></label>
      </div>
      <div className="space-y-3">
        <p className="m-0 text-sm font-bold text-slate-800">Office locations</p>
        {form.offices.map((o) => <OfficeRow key={o.key} office={o} onChange={(n) => patch({ offices: form.offices.map((x) => (x.key === o.key ? { ...n, key: o.key } : x)) })} onRemove={() => patch({ offices: form.offices.filter((x) => x.key !== o.key) })} />)}
        <button data-perm="attendance.edit" type="button" data-testid="lw-add" className={btnGhost} onClick={() => patch({ offices: [...form.offices, { key: `n${Date.now()}`, name: '', latitude: NaN, longitude: NaN, radiusMeters: 200 }] })}><Plus className="w-4 h-4" /> Add office</button>
      </div>
      {form.enabled && <p className="m-0 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">This affects salary: a day with less than {form.halfDayMinutes / 60} hours before closing becomes a Half Day, even when the employee forgot to check out. Earlier days do not change. Tell your employees that their location is taken when they start late work.</p>}
      {error && <Notice type="error">{error}</Notice>}
      {msg && <Notice type="success">{msg}</Notice>}
      <button data-perm="attendance.edit" type="button" data-testid="lw-save" disabled={busy} className={btnPrimary} onClick={save}>{busy ? 'Saving…' : 'Save automatic check-out'}</button>
    </div>
  );
};

const Permissions = () => {
  const blank = () => ({ employee: '', dateFrom: todayIST(), dateTo: todayIST(), reason: '' });
  const [list, setList] = useState(null);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const load = useCallback(() => employeeManagementService.overtimePermissions().then((d) => setList(d.permissions)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const act = async (fn) => { setError(''); try { await fn(); await load(); } catch (e) { setError(e.message); } };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div className="space-y-3">
      <form className="grid sm:grid-cols-[1fr_auto_auto_2fr_auto] gap-3 items-end" onSubmit={(e) => { e.preventDefault(); act(async () => { await employeeManagementService.grantOvertime(form); setForm(blank()); }); }}>
        <label className="text-xs font-semibold text-slate-500">Employee ID<input data-testid="lw-p-emp" required placeholder="EMP-2026-0001" className={`${inputCls} mt-1`} value={form.employee} onChange={set('employee')} /></label>
        <label className="text-xs font-semibold text-slate-500">From<input type="date" required className={`${inputCls} mt-1`} value={form.dateFrom} onChange={set('dateFrom')} /></label>
        <label className="text-xs font-semibold text-slate-500">To<input type="date" required min={form.dateFrom} className={`${inputCls} mt-1`} value={form.dateTo} onChange={set('dateTo')} /></label>
        <label className="text-xs font-semibold text-slate-500">Reason<input data-testid="lw-p-reason" required maxLength={300} className={`${inputCls} mt-1`} value={form.reason} onChange={set('reason')} /></label>
        <button data-perm="attendance.edit" type="submit" data-testid="lw-p-save" className={btnPrimary}>Allow</button>
      </form>
      {error && <Notice type="error">{error}</Notice>}
      {!list ? <Spinner /> : !list.length ? <Empty>No permissions.</Empty> : (
        <ul className="m-0 p-0 list-none divide-y divide-slate-100">
          {list.map((p) => <li key={p.id} data-testid="lw-perm" className="py-2.5 flex items-center justify-between gap-3 text-sm"><span><b>{p.name}</b> ({p.employeeId}) · {p.dateFrom === p.dateTo ? p.dateFrom : `${p.dateFrom} to ${p.dateTo}`} · {p.reason}</span><button data-perm="attendance.edit" type="button" className={btnGhost} onClick={() => act(() => employeeManagementService.revokeOvertime(p.id))}>Remove</button></li>)}
        </ul>
      )}
    </div>
  );
};

const Records = () => {
  const [range, setRange] = useState({ from: '', to: todayIST() });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setData(null); setError('');
    employeeManagementService.overtimeRecords({ from: range.from || undefined, to: range.to || undefined, page }).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [range, page]);
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        {['from', 'to'].map((k) => <label key={k} className="text-xs font-semibold text-slate-500">{k === 'from' ? 'From' : 'To'}<input type="date" className={`${inputCls} mt-1`} value={range[k] || data?.[k] || ''} max={todayIST()} onChange={(e) => { setPage(1); setRange({ ...range, [k]: e.target.value }); }} /></label>)}
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && !data.records.length && <Empty>No late work in these days.</Empty>}
      {data?.records.map((r) => (
        <div key={r.id} data-testid="lw-record" className="rounded-xl border border-slate-200 p-4">
          <p className="m-0 text-sm font-bold text-slate-900">{r.name} <span className="font-normal text-slate-500">({r.employeeId}) · {fmtDate(`${r.date}T12:00:00+05:30`)}{r.offDay ? ' · day off' : ''} · {fmtDuration(r.minutes)}</span></p>
          {r.sessions.map((s) => (
            <div key={s.from} className="mt-2 flex items-center gap-3 text-sm text-slate-700">
              {s.selfieUrl && <a href={fileHref(s.selfieUrl)} target="_blank" rel="noreferrer"><img src={fileHref(s.selfieUrl)} alt={`Selfie of ${r.name}`} loading="lazy" className="w-12 h-12 rounded-lg object-cover border border-slate-200" /></a>}
              <span>
                {fmtTime(s.from)} – {s.to ? `${fmtTime(s.to)}${s.auto ? ' (automatic)' : ''}` : 'working now'}
                <span className="block text-xs text-slate-500">
                  {s.distance !== null ? `${metres(s.distance)} from ${s.office}${s.accuracy !== null ? `, exact to ${Math.round(s.accuracy)} m` : ''}` : 'No location'}{s.waived ? ' · allowed by admin' : ''}
                  {s.mapUrl && <> · <a href={s.mapUrl} target="_blank" rel="noreferrer" className="text-emerald-700 font-semibold">Map</a></>}
                </span>
              </span>
            </div>
          ))}
        </div>
      ))}
      {data?.pages > 1 && <div className="flex items-center justify-center gap-3 text-sm"><button type="button" className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>Page {data.page} of {data.pages}<button type="button" className={btnGhost} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button></div>}
    </div>
  );
};

/** Attendance rules page: automatic check-out, permissions for work away from the office, and the late work done. */
export default function LateWorkSection({ brandId }) {
  return (
    <section data-testid="late-work" className={`${card} space-y-6`}>
      <div className="flex items-start gap-3.5">
        <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center"><AlarmClockOff className="w-5 h-5" /></span>
        <div><h3 className="text-lg font-bold text-slate-900 m-0">Automatic check-out and late work</h3><p className="text-[15px] text-slate-500 mt-1 mb-0">Employees are checked out at closing time. To work later, or on a day off, they need a live selfie at the office.</p></div>
      </div>
      {!brandId || brandId === 'ALL' ? <p className="m-0 text-[15px] text-slate-600">Choose one brand at the top of the panel to set this up.</p> : (
        <>
          <Settings brandId={brandId} />
          <div className="pt-5 border-t border-slate-100 space-y-3"><h4 className="m-0 text-[15px] font-bold text-slate-900">Allow late work away from the office</h4><Permissions key={brandId} /></div>
          <div className="pt-5 border-t border-slate-100 space-y-3"><h4 className="m-0 text-[15px] font-bold text-slate-900">Late work done</h4><Records key={brandId} /></div>
        </>
      )}
    </section>
  );
}
