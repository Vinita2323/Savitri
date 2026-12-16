import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Copy, ExternalLink, Loader2, RefreshCw, Send } from 'lucide-react';
import employeePortalService from '../../../services/employeePortalService';
import { requestNotificationPermission } from '../../../services/pushNotificationService';
import { PUSH_EVENT, pushError, pushStatus, registerEmployeePush, runsInApp } from '../utils/employeePush';
import { STAGE_LABELS } from '../utils/pushErrors';
import { browserEnvironment } from '../../../utils/pushSupport';
import { btnGhost } from './ui';

const usePushStatus = () => {
  const [status, setStatus] = useState(pushStatus);
  const [, setVersion] = useState(0); // re-render when only the reason changed
  useEffect(() => {
    const sync = () => { setStatus(pushStatus()); setVersion((v) => v + 1); };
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
  failed: 'Reminders could not be turned on for this device.',
  unsupported: 'This browser cannot receive reminders when the app is closed.',
};
const BUTTON = { default: ['push-enable', 'Turn on reminders for this device', Bell], failed: ['push-retry', 'Try again', RefreshCw], denied: ['push-retry', 'Check again', RefreshCw] };

/** Way out of an app's built-in browser. Not every app lets the Chrome link through, so the address can be copied too. */
const OpenInChrome = () => {
  const [copied, setCopied] = useState(false);
  const { protocol, host, origin } = window.location;
  const address = `${origin}/employee/notifications`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <div className="mt-2 text-xs">
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <a data-testid="push-open-chrome" href={`intent://${host}/employee/notifications#Intent;scheme=${protocol.replace(':', '')};package=com.android.chrome;end`} className="font-bold text-emerald-700 inline-flex items-center gap-1.5"><ExternalLink className="w-3.5 h-3.5" /> Open in Chrome</a>
        <button type="button" data-testid="push-copy-link" onClick={copy} className="font-bold text-emerald-700 bg-transparent border-0 p-0 cursor-pointer inline-flex items-center gap-1.5"><Copy className="w-3.5 h-3.5" /> {copied ? 'Copied' : 'Copy link'}</button>
      </div>
      <p className="m-0 mt-1.5 text-slate-600 break-all">Or type this in Chrome: <span className="select-all">{address}</span></p>
    </div>
  );
};

/** Exactly what went wrong: which step, the error, the server's HTTP status, and what to do. No secrets. */
const ErrorDetails = ({ error }) => (
  <div data-testid="push-error" data-stage={error.stage} className="mt-1.5 rounded-xl border border-amber-200 bg-white/70 px-3 py-2 text-xs text-slate-700 break-words">
    <p className="m-0"><b>Failed step:</b> <span data-testid="push-error-stage">{STAGE_LABELS[error.stage] || error.stage}</span></p>
    <p className="m-0"><b>Error:</b> <span data-testid="push-error-code" className="font-mono">{error.code}</span></p>
    {error.stage === 'server' && <p className="m-0"><b>HTTP status:</b> <span data-testid="push-error-status">{error.status || 'no response'}</span></p>}
    <p data-testid="push-error-message" className="m-0"><b>Details:</b> {error.message}</p>
    <p data-testid="push-error-hint" className="m-0 mt-1 font-semibold text-amber-800">{error.hint}</p>
  </div>
);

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
      if (runsInApp() || (await requestNotificationPermission())) await registerEmployeePush();
      else window.dispatchEvent(new Event(PUSH_EVENT));
    } finally { setBusy(false); }
  };
  const error = status === 'failed' || status === 'unsupported' ? pushError() : null;
  const [testId, label, Icon] = BUTTON[status] || [];
  return (
    <div data-testid="push-off" data-status={status} className="text-left min-w-0">
      <p className="m-0 text-xs font-medium text-amber-800">{HELP[status]}</p>
      {error && <ErrorDetails error={error} />}
      {(error?.stage === 'app' || (error?.stage === 'browser' && !browserEnvironment().chrome)) && <OpenInChrome />}
      {label && (
        <button type="button" data-testid={testId} onClick={enable} disabled={busy} className="mt-1.5 text-xs font-bold text-emerald-700 hover:underline bg-transparent border-0 p-0 cursor-pointer inline-flex items-center gap-1.5">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />} {busy ? 'Trying…' : label}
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
