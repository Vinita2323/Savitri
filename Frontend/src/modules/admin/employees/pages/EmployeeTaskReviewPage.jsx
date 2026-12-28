import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Paperclip } from 'lucide-react';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { FilePreview } from '../components/FilePreview';
import employeeService, { employeeManagementService } from '../../../../services/employeeService';
import { Badge, Card, Empty, Notice, Spinner, btnDanger, btnGhost, btnPrimary, fmtDate, fmtDateTime, inputCls } from '../../../employee/components/ui';

const TABS = [
  { id: 'review', label: 'Awaiting review' },
  { id: 'extensions', label: 'Extension requests' },
  { id: 'overdue', label: 'Overdue' },
];

const AVATAR_TONES = [
  'bg-rose-100 text-rose-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-violet-100 text-violet-700',
  'bg-cyan-100 text-cyan-700',
];
const avatarTone = (key) => AVATAR_TONES[[...String(key)].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length];

// Strictly alternating card colors by row index
const ROW_CARD_TONES = [
  'bg-rose-50/60 border-rose-200/80',
  'bg-sky-50/60 border-sky-200/80',
];

const fetchAllOverdueTasks = async (brandId) => {
  const params = { status: 'Overdue', limit: 200, page: 1 };
  if (brandId && brandId !== 'ALL') params.brandId = brandId;
  const first = await employeeService.getTasks(params);
  const all = [...(first.tasks || [])];
  const pages = Number(first.pages) || 1;
  for (let p = 2; p <= pages; p += 1) {
    const next = await employeeService.getTasks({ ...params, page: p });
    all.push(...(next.tasks || []));
  }
  return all;
};

export const EmployeeTaskReviewPage = ({ onNavigate }) => {
  const { activeBrandId } = useEmployee();
  const [tab, setTab] = useState('review');
  const [tasks, setTasks] = useState(null);
  const [subs, setSubs] = useState([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [dlg, setDlg] = useState(null); // { task, decision }
  const [notes, setNotes] = useState('');
  const [preview, setPreview] = useState(null); // { files, index } : attachment shown inside the page
  const [openGroups, setOpenGroups] = useState({});

  const load = useCallback(async () => {
    setError('');
    try {
      const brandParam = activeBrandId && activeBrandId !== 'ALL' ? { brandId: activeBrandId } : {};
      if (tab === 'review') {
        const [t, s] = await Promise.all([
          employeeService.getTasks({ status: 'Submitted for Review', limit: 200, ...brandParam }),
          employeeManagementService.listSubmissions({ status: 'Pending' }),
        ]);
        setTasks(t.tasks); setSubs(s.submissions);
      } else if (tab === 'overdue') {
        const all = await fetchAllOverdueTasks(activeBrandId);
        setTasks(all);
      } else {
        const t = await employeeService.getTasks({ limit: 200, ...brandParam });
        setTasks(t.tasks.filter((x) => x.extensionRequests?.some((r) => r.status === 'Pending')));
      }
    } catch (e) { setError(e.message); }
  }, [tab, activeBrandId]);

  useEffect(() => { setTasks(null); setOpenGroups({}); load(); }, [load]);

  const run = async (fn, ok) => {
    setBusy(true); setError(''); setMsg('');
    try { await fn(); setMsg(ok); setDlg(null); setNotes(''); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const subFor = (taskId) => subs.find((s) => String(s.task) === String(taskId));

  // Group ALL overdue tasks under each assigned employee (shared tasks appear under each employee)
  const overdueGroups = useMemo(() => {
    if (tab !== 'overdue' || !tasks) return [];
    const map = new Map();
    tasks.forEach((t) => {
      const people = t.assignedEmployees?.length ? t.assignedEmployees : [{ employee: '', employeeId: '', name: 'Unassigned', designation: '' }];
      people.forEach((a) => {
        const key = String(a.employee || a.employeeId || a.name || 'unassigned');
        if (!map.has(key)) {
          map.set(key, {
            key,
            name: a.name || 'Unknown',
            employeeCode: a.employeeId || '',
            designation: a.designation || '',
            tasks: [],
          });
        }
        map.get(key).tasks.push(t);
      });
    });
    return [...map.values()]
      .map((g) => ({
        ...g,
        tasks: [...g.tasks].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)),
      }))
      .sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
  }, [tab, tasks]);

  const isGroupOpen = (key) => (key in openGroups ? openGroups[key] : overdueGroups.length === 1);
  const setAllGroups = (value) => setOpenGroups(Object.fromEntries(overdueGroups.map((g) => [g.key, value])));

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EmployeeHeader activeTabName="review" onNavigate={onNavigate} />
      <div className="px-6 pt-6 space-y-5">
        <div className="flex gap-1.5 flex-wrap">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`px-4 py-2 rounded-full text-[14px] font-bold border cursor-pointer ${tab === t.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}>{t.label}</button>
          ))}
        </div>
        {error && <Notice type="error">{error}</Notice>}
        {msg && <Notice type="success">{msg}</Notice>}
        {!tasks && !error && <Spinner />}
        {tasks && tab === 'overdue' && (
          overdueGroups.length === 0 ? <Card><Empty>No overdue tasks right now.</Empty></Card> : (
            <div className="space-y-3" data-testid="overdue-groups">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-[14px] font-semibold text-slate-500">
                  {overdueGroups.length} {overdueGroups.length === 1 ? 'employee' : 'employees'} · {tasks.length} overdue {tasks.length === 1 ? 'task' : 'tasks'}
                </p>
                {overdueGroups.length > 1 && (
                  <div className="flex gap-4">
                    <button type="button" onClick={() => setAllGroups(true)} className="text-[13px] font-semibold text-emerald-700 hover:underline bg-transparent border-0 cursor-pointer p-0">Open all</button>
                    <button type="button" onClick={() => setAllGroups(false)} className="text-[13px] font-semibold text-slate-500 hover:underline bg-transparent border-0 cursor-pointer p-0">Close all</button>
                  </div>
                )}
              </div>
              {overdueGroups.map((g, idx) => {
                const open = isGroupOpen(g.key);
                const cardTone = ROW_CARD_TONES[idx % ROW_CARD_TONES.length];
                return (
                  <div key={g.key} data-testid="overdue-group-card" className={`border rounded-2xl overflow-hidden transition ${cardTone} ${open ? 'shadow-sm' : 'hover:shadow-sm'}`}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenGroups((o) => ({ ...o, [g.key]: !open }))}
                      className="w-full text-left px-4 py-3.5 flex items-center gap-3.5 bg-transparent hover:bg-white/40 border-0 cursor-pointer"
                    >
                      <span className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-[15px] font-extrabold ${avatarTone(g.key)}`}>
                        {(g.name || '?').trim().charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="m-0 flex flex-wrap items-baseline gap-2">
                          <span className="text-[15px] font-extrabold text-slate-900 truncate">{g.name}</span>
                          {g.employeeCode && <span className="text-[12.5px] font-semibold text-slate-400">{g.employeeCode}</span>}
                        </p>
                        {g.designation && <p className="m-0 text-[12.5px] text-slate-500 truncate">{g.designation}</p>}
                      </div>
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-[12.5px] font-bold bg-rose-100 text-rose-700 shrink-0">
                        {g.tasks.length} overdue
                      </span>
                      <ChevronDown className={`w-5 h-5 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>

                    {open && (
                      <div className="border-t border-white/80 bg-white/70 p-3 space-y-2" data-testid="overdue-group-tasks">
                        {g.tasks.map((t) => {
                          const others = (t.assignedEmployees || []).filter((a) => String(a.employee || a.employeeId || a.name) !== g.key).map((a) => a.name);
                          return (
                            <div key={t._id} className="bg-white border border-slate-200 border-l-4 border-l-rose-500 rounded-xl p-3.5 flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-[12px] font-bold text-slate-400 m-0">{t.taskId}{t.brandName ? ` · ${t.brandName}` : ''}</p>
                                <p className="text-[15px] font-bold text-slate-900 mt-0.5 mb-0 break-words">{t.title}</p>
                                <p className="text-[13px] text-slate-500 mt-1 mb-0">
                                  Due <strong className="text-rose-600">{fmtDate(t.dueDate)}</strong>
                                  {t.status ? <> · Status: <strong className="text-slate-700">{t.status}</strong></> : null}
                                  {others.length > 0 ? <> · Shared with {others.join(', ')}</> : null}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2 shrink-0">
                                <Badge status={t.priority} />
                                <Badge status="Overdue" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
        {tasks && tab !== 'overdue' && (tasks.length === 0 ? <Card><Empty>Nothing here right now.</Empty></Card> : (
          <div className="grid gap-4">
            {tasks.map((t) => {
              const sub = subFor(t._id);
              return (
                <Card key={t._id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-slate-400 m-0">{t.taskId} · {t.brandName}</p>
                      <h3 className="text-[17px] font-bold text-slate-900 mt-1 mb-0 break-words">{t.title}</h3>
                      <p className="text-[14px] text-slate-500 mt-1 mb-0">Assigned to {t.assignedEmployees.map((a) => a.name).join(', ') || '—'} · due {fmtDate(t.dueDate)}</p>
                    </div>
                    <div className="flex gap-2"><Badge status={t.priority} /><Badge status={t.isOverdue ? 'Overdue' : t.status} /></div>
                  </div>

                  {tab === 'review' && (
                    <div className="mt-4 bg-slate-50 rounded-xl p-4 text-[15px]">
                      <p className="m-0 text-[14px] font-bold text-slate-500">SUBMISSION {sub && `· ${fmtDateTime(sub.submittedAt)} · ${sub.employeeName}`}</p>
                      <p className="m-0 mt-1.5 text-slate-800 whitespace-pre-wrap break-words">{sub?.notes || t.completionNotes || 'No notes provided.'}</p>
                      {sub?.attachments?.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{sub.attachments.map((a, i) => <button key={i} type="button" data-testid="rv-file" onClick={() => setPreview({ files: sub.attachments, index: i })} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-emerald-700 bg-white border border-slate-200 hover:border-emerald-400 rounded-full px-3 py-1 cursor-pointer"><Paperclip className="w-3 h-3" />{a.name}</button>)}</div>}
                      <div className="flex flex-wrap gap-2 mt-4">
                        <button data-perm="tasks.approve" type="button" className={btnPrimary} onClick={() => { setDlg({ task: t, decision: 'approve' }); setNotes(''); }}>Approve</button>
                        <button type="button" className={btnGhost} onClick={() => { setDlg({ task: t, decision: 'changes' }); setNotes(''); }}>Request changes</button>
                        <button data-perm="tasks.approve" type="button" className={`${btnGhost} !text-rose-600`} onClick={() => { setDlg({ task: t, decision: 'reject' }); setNotes(''); }}>Reject</button>
                      </div>
                    </div>
                  )}

                  {tab === 'extensions' && t.extensionRequests.filter((r) => r.status === 'Pending').map((r) => (
                    <div key={r._id} className="mt-4 bg-slate-50 rounded-xl p-4 text-[15px]">
                      <p className="m-0 text-slate-800"><strong>{r.requestedByName}</strong> asks to extend the deadline to <strong>{fmtDate(r.requestedDueDate)}</strong></p>
                      <p className="m-0 mt-1 text-slate-600 break-words">"{r.reason}"</p>
                      <div className="flex gap-2 mt-3">
                        <button data-perm="tasks.approve" type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => employeeManagementService.decideExtension(t._id, r._id, 'approve'), 'Extension approved.')}>Approve</button>
                        <button data-perm="tasks.approve" type="button" className={btnGhost} disabled={busy} onClick={() => run(() => employeeManagementService.decideExtension(t._id, r._id, 'reject'), 'Extension rejected.')}>Reject</button>
                      </div>
                    </div>
                  ))}
                </Card>
              );
            })}
          </div>
        ))}
      </div>

      {preview && <FilePreview files={preview.files} index={preview.index} onIndex={(i) => setPreview((p) => ({ ...p, index: i }))} onClose={() => setPreview(null)} />}

      {dlg && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setDlg(null)}>
          <div className="bg-white rounded-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-extrabold text-slate-900 m-0">{dlg.decision === 'approve' ? 'Approve task' : dlg.decision === 'changes' ? 'Request changes' : 'Reject task'}</h2>
            <p className="text-[15px] text-slate-500 mt-1.5 mb-4 break-words">{dlg.task.title}</p>
            <textarea className={inputCls} rows={3} placeholder={dlg.decision === 'approve' ? 'Optional note for the employee' : 'Explain the decision (required)'} value={notes} onChange={(e) => setNotes(e.target.value)} autoFocus />
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" className={btnGhost} onClick={() => setDlg(null)}>Cancel</button>
              <button data-perm="tasks.approve" type="button" className={dlg.decision === 'reject' ? btnDanger : btnPrimary} disabled={busy || (dlg.decision !== 'approve' && !notes.trim())} onClick={() => run(() => employeeManagementService.reviewTask(dlg.task._id, dlg.decision, notes.trim()), 'Review saved.')}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeTaskReviewPage;
