import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2, Send } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { requestNotificationPermission } from '../../../services/pushNotificationService';
import { PUSH_EVENT, pushStatus, registerEmployeePush } from '../utils/employeePush';
import { btnGhost } from './ui';

const usePushStatus = () => {
  const [status, setStatus] = useState(pushStatus);
  useEffect(() => {
    const sync = () => setStatus(pushStatus());
    window.addEventListener(PUSH_EVENT, sync);
    document.addEventListener('visibilitychange', sync); // the permission may have been changed in the browser settings
    sync();
    // already allowed: quietly make sure this device is registered
    if (pushStatus() === 'checking') registerEmployeePush().catch(() => {});
    return () => { window.removeEventListener(PUSH_EVENT, sync); document.removeEventListener('visibilitychange', sync); };
  }, []);
  return status;
};

const HELP = {
  default: 'Turn on notifications so selfie reminders reach you when the app is closed.',
  denied: 'Notifications are blocked, so you will miss selfie reminders. Allow notifications for this app in your phone or browser settings.',
  failed: 'Reminders could not be turned on for this device. Check your internet connection and try again.',
  unsupported: 'This browser cannot receive reminders. On Android, open the portal in Chrome and install the app.',
};
const NEEDS_BUTTON = ['default', 'failed'];

/** Turn on background reminders (push). Needs the browser's notification permission, asked from a tap. */
export const EnableNotifications = ({ onlyWhenOn = false }) => {
  const status = usePushStatus();
  const [busy, setBusy] = useState(false);
  if (status === 'checking') return null;
  if (status === 'on') return <p data-testid="push-on" className="m-0 text-xs text-emerald-700 font-semibold flex items-center gap-1.5"><Bell className="w-3.5 h-3.5" /> Reminders are on for this device</p>;
  if (onlyWhenOn) return null;
  const enable = async () => {
    setBusy(true);
    try {
      if (await requestNotificationPermission()) await registerEmployeePush();
      else window.dispatchEvent(new Event(PUSH_EVENT));
    } catch { /* the 'failed' message is shown */ } finally { setBusy(false); }
  };
  return (
    <div data-testid="push-off" data-status={status} className="text-left">
      <p className="m-0 text-xs font-medium text-amber-800">{HELP[status]}</p>
      {NEEDS_BUTTON.includes(status) && (
        <button type="button" data-testid="push-enable" onClick={enable} disabled={busy} className="mt-1.5 text-xs font-bold text-emerald-700 hover:underline bg-transparent border-0 p-0 cursor-pointer inline-flex items-center gap-1.5">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />} Turn on reminders for this device
        </button>
      )}
    </div>
  );
};

/** Warning on top of every employee page while this device cannot receive reminders. */
export const PushPrompt = () => {
  const status = usePushStatus();
  if (status === 'on' || status === 'checking') return null;
  return (
    <div data-testid="push-prompt" className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3">
      <BellOff className="w-5 h-5 shrink-0 text-amber-700" />
      <EnableNotifications />
    </div>
  );
};

/** Lets the employee check that reminders really reach this phone, also with the app closed. */
export const PushTest = () => {
  const status = usePushStatus();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  if (status !== 'on') return null;
  const run = async (delaySeconds) => {
    setBusy(true); setResult(null);
    try {
      const d = await employeePortalService.testPush(delaySeconds);
      setResult({ ok: true, text: delaySeconds ? `The test will be sent in ${delaySeconds} seconds. Close or minimise the app now.` : d.message });
    } catch (e) { setResult({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="push-test-now" disabled={busy} onClick={() => run(0)} className={btnGhost}><Send className="w-4 h-4" /> Send test now</button>
        <button type="button" data-testid="push-test-later" disabled={busy} onClick={() => run(30)} className={btnGhost}>Send test in 30 seconds</button>
      </div>
      {result && <p data-testid="push-test-result" className={`m-0 mt-1.5 text-xs font-semibold ${result.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{result.text}</p>}
    </div>
  );
};
