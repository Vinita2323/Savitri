import employeePortalService from '../../../services/employeePortalService';
import { getFCMTokenOrThrow, missingPushFeatures } from '../../../services/pushNotificationService';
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

/** 'unsupported' | 'default' (not asked) | 'denied' | 'checking' | 'on' | 'failed' */
export const pushStatus = () => {
  const p = permission();
  return p === 'granted' ? lastResult || 'checking' : p;
};

/** The reason shown to the employee: the failed registration, or why this browser cannot do push at all. */
export const pushError = () => {
  if (permission() === 'unsupported') {
    return describeDeviceError({ stage: 'browser', code: 'unsupported-browser', message: `This browser is missing: ${missingPushFeatures().join(', ') || 'push notifications'}.` });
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

/** Resolves with the token, or null after recording the reason (see pushError). */
const register = async () => {
  let token;
  try {
    token = await getFCMTokenOrThrow();
  } catch (e) {
    const session = signedOut;
    // too slow is not the same as refused: if the token still arrives, finish the registration by itself
    e.late?.then(() => (session === signedOut ? registerEmployeePush() : null)).catch(() => {});
    return fail(describeDeviceError(e));
  }
  try {
    await employeePortalService.registerPush(token);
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
  if (permission() === 'unsupported') report(pushError());
  if (permission() !== 'granted') return Promise.resolve(null);
  if (!inFlight) inFlight = register().finally(() => { inFlight = null; });
  return inFlight;
};

/** Tokens can change while the app stays installed: check again when it is reopened after some hours. */
export const refreshEmployeePush = () => (Date.now() - registeredAt > REFRESH_MS ? registerEmployeePush() : Promise.resolve(null));

/** Call before signing out, so this device stops receiving the employee's notifications. Never blocks the logout. */
export const unregisterEmployeePush = async () => {
  signedOut += 1;
  registeredAt = 0;
  lastResult = null;
  lastError = null;
  reported.clear();
  try {
    const token = read();
    if (!token) return;
    await employeePortalService.removePush(token);
    localStorage.removeItem(KEY);
  } catch { /* the server also moves a token to whoever registers it next */ }
};
