import employeePortalService, { employeeSession } from '../../../services/employeePortalService';
import { browserEnvironment } from '../../../utils/pushSupport';
import { nativeToken, onNativeToken, requestNativeToken, tellAppSignIn } from './nativeApp';
import { getFCMTokenOrThrow, unsupportedError } from '../../../services/pushNotificationService';
import { describeDeviceError, describeServerError } from './pushErrors';

const KEY = 'savitri_employee_push_token';
const REFRESH_MS = 6 * 60 * 60 * 1000;
export const PUSH_EVENT = 'employee-push-changed';

let lastResult = null; // 'on' | 'failed', once a registration has been attempted
let lastError = null; // why it failed: { stage, code, status, message, hint }
const reported = new Set();
let registeredAt = 0;
let inFlight = null;
let signedOut = 0; // counts logouts, so a late answer never registers a device for a session that has ended

const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = (token) => { try { localStorage.setItem(KEY, token); } catch { /* storage unavailable */ } };
const finish = (result) => { lastResult = result; window.dispatchEvent(new Event(PUSH_EVENT)); };

const permission = () => (typeof Notification === 'undefined' || !('serviceWorker' in navigator) ? 'unsupported' : Notification.permission);

// The app's token is used when the app gave one, or when this is an app's WebView (which has no web push, whatever it
// claims). In every other case, phone makers' browsers included, web push is tried.
export const runsInApp = () => Boolean(nativeToken()) || browserEnvironment().webview;

/** 'unsupported' | 'default' (not asked) | 'denied' | 'checking' | 'on' | 'failed' */
export const pushStatus = () => {
  if (runsInApp()) return lastResult || 'checking';
  const p = permission();
  return p === 'granted' ? lastResult || 'checking' : p;
};

/** The reason shown to the employee: the failed registration, or why this browser cannot do push at all. */
export const pushError = () => {
  if (!runsInApp() && permission() === 'unsupported') {
    return describeDeviceError(unsupportedError());
  }
  return lastError;
};

// The server logs its own refusals; failures on the phone are sent to it, once for each kind
const report = (info) => {
  const key = `${info.stage}|${info.code}|${info.status || ''}`;
  if ((info.stage === 'server' && info.status) || reported.has(key)) return;
  reported.add(key);
  employeePortalService.reportPushFailure(info).catch(() => reported.delete(key));
};

const fail = (info) => {
  lastError = info;
  console.warn(`[Push registration] ${info.stage}: ${info.code}${info.status ? ` (HTTP ${info.status})` : ''} ${info.message}`);
  report(info);
  finish('failed');
  return null;
};

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * The installed app registers itself with the server: tell it who is signed in, then ask the server whether it did.
 * 'on', or an error text saying what is missing.
 */
const registerThroughApp = async () => {
  const registered = () => employeePortalService.pushStatus().then((d) => d.registered === true);
  if (await registered()) return 'on';
  if (!tellAppSignIn(employeeSession.getToken(), employeeSession.getEmployee())) return 'The app did not give the portal a notification token.';
  for (let i = 0; i < 8; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await wait(1500);
    // eslint-disable-next-line no-await-in-loop
    if (await registered()) return 'on';
  }
  return 'The app was told about the sign-in but did not register its notification token with the server.';
};

/** Resolves with the token, or null after recording the reason (see pushError). */
const register = async () => {
  let token;
  const mobile = runsInApp();
  try {
    token = mobile ? await requestNativeToken(3) : await getFCMTokenOrThrow();
    if (!token) {
      const session = signedOut;
      let result;
      try { result = await registerThroughApp(); } catch (err) { return fail(describeServerError(err)); }
      if (session !== signedOut) return null;
      if (result !== 'on') throw Object.assign(new Error(`Running in ${browserEnvironment().name}. ${result}`), { stage: 'app', code: 'app-token-missing' });
      registeredAt = Date.now();
      lastError = null;
      finish('on');
      return null;
    }
  } catch (e) {
    const session = signedOut;
    // too slow is not the same as refused: if the token still arrives, finish the registration by itself
    e.late?.then(() => (session === signedOut ? registerEmployeePush() : null)).catch(() => {});
    return fail(describeDeviceError(e));
  }
  try {
    await employeePortalService.registerPush(token, mobile ? 'mobile' : 'web');
  } catch (e) {
    return fail(describeServerError(e));
  }
  const old = read();
  // the browser issued a new token: drop the old one, so this device is never notified twice
  if (old && old !== token) await employeePortalService.removePush(old).catch(() => {});
  save(token);
  registeredAt = Date.now();
  lastError = null;
  finish('on');
  return token;
};

/** Registers this device for the signed-in employee's push reminders, if the browser permission is already granted. */
export const registerEmployeePush = () => {
  if (!runsInApp() && permission() === 'unsupported') report(pushError());
  if (!runsInApp() && permission() !== 'granted') return Promise.resolve(null);
  if (!inFlight) inFlight = register().finally(() => { inFlight = null; });
  return inFlight;
};

// The app may hand its token over late, or a new one later: register it as soon as somebody is signed in
onNativeToken(() => {
  if (!employeeSession.getToken()) return;
  Promise.resolve(inFlight).then(() => (read() === nativeToken() && lastResult === 'on' ? null : registerEmployeePush())).catch(() => {});
});

/** Tokens can change while the app stays installed: check again when it is reopened after some hours. */
export const refreshEmployeePush = () => (Date.now() - registeredAt > REFRESH_MS ? registerEmployeePush() : Promise.resolve(null));

/** Call before signing out, so this device stops receiving the employee's notifications. Never blocks the logout. */
export const unregisterEmployeePush = async () => {
  signedOut += 1;
  registeredAt = 0;
  lastResult = null;
  lastError = null;
  reported.clear();
  if (runsInApp()) await employeePortalService.removePushSession().catch(() => {});
  try {
    const token = read();
    if (!token) return;
    await employeePortalService.removePush(token);
    localStorage.removeItem(KEY);
  } catch { /* the server also moves a token to whoever registers it next */ }
};
