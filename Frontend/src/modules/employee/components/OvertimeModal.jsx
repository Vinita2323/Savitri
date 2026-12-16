import React, { useState } from 'react';
import { CheckCircle2, Loader2, MapPin } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { currentPosition } from '../utils/position';
import LiveCamera from './LiveCamera';
import { Notice, btnGhost, btnPrimary, fmtTime } from './ui';

/** Starting late work: first the location, then a live selfie; the server decides. */
export default function OvertimeModal({ work, onClose, onStarted }) {
  const [step, setStep] = useState('info'); // info | locating | camera | sending | done
  const [position, setPosition] = useState(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const locate = async () => {
    setError(''); setStep('locating');
    try {
      setPosition(await currentPosition());
      setStep('camera');
    } catch (e) {
      // with an admin's permission the location is optional
      if (work.locationWaived) { setPosition(null); setStep('camera'); } else { setError(e.message); setStep('info'); }
    }
  };
  const send = async (blob, meta) => {
    setError(''); setStep('sending');
    try {
      const r = await employeePortalService.startOvertime(blob, position, meta);
      setResult(r); setStep('done');
      window.dispatchEvent(new Event('employee-selfie-changed'));
      setTimeout(onStarted, 1500);
    } catch (e) { setError(e.message); setPosition(null); setStep('info'); }
  };
  const busy = step === 'sending';

  return (
    <div data-testid="ot-modal" role="dialog" aria-label="Start late work" className="fixed inset-0 z-[80] bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 max-h-[94dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 m-0">Start {work.blocked === 'OFF_DAY' ? 'work on a day off' : 'late work'}</h2>
            <p className="text-sm text-slate-500 mt-0.5 mb-0">You will be checked out automatically at {fmtTime(work.overtimeUntil)} at the latest.</p>
          </div>
          {!busy && step !== 'done' && <button type="button" onClick={onClose} className={btnGhost} aria-label="Close">✕</button>}
        </div>
        {error && <div data-testid="ot-error" className="mb-4"><Notice type="error">{error}</Notice></div>}
        {step === 'info' && (
          <div className="space-y-4">
            <p className="m-0 text-sm text-slate-700">{work.locationWaived ? 'Your admin has allowed you to work away from the office today. A selfie is still needed.' : 'You must be at the office. Your location and a live selfie are checked.'}</p>
            <p data-testid="ot-privacy" className="m-0 text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2">Your location is taken once, now, saved with your attendance, and can be seen by your admin. You are not tracked while you work.</p>
            <button type="button" data-testid="ot-continue" className={`${btnPrimary} w-full`} onClick={locate}><MapPin className="w-5 h-5" /> {error ? 'Try again' : 'Continue'}</button>
          </div>
        )}
        {step === 'locating' && <p className="m-0 py-10 text-center text-sm font-semibold text-slate-700"><Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin text-emerald-600" />Finding your location… allow access if asked</p>}
        {(step === 'camera' || busy) && <div className={busy ? 'hidden' : ''}><LiveCamera onCaptured={send} confirmLabel="Start work" /></div>}
        {busy && <p className="m-0 py-10 text-center text-sm font-semibold text-slate-700"><Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin text-emerald-600" />Checking your selfie and location…</p>}
        {step === 'done' && <div data-testid="ot-done" className="text-center py-8"><CheckCircle2 className="w-16 h-16 mx-auto text-emerald-500" /><h3 className="text-xl font-extrabold text-slate-900 mt-3 mb-1">Work started</h3><p className="m-0 text-sm text-slate-500">Automatic check-out at {fmtTime(result?.limitAt)}.</p></div>}
      </div>
    </div>
  );
}
