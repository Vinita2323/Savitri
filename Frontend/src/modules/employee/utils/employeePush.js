import employeePortalService from '../../../services/employeePortalService';
import { getFCMToken } from '../../../services/pushNotificationService';

const KEY = 'savitri_employee_push_token';
const REFRESH_MS = 6 * 60 * 60 * 1000;
export const PUSH_EVENT = 'employee-push-changed';

let lastResult = null; // 'on' | 'failed', once a registration has been attempted
let registeredAt = 0;
let inFlight = null;

const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = (token) => { try { localStorage.setItem(KEY, token); } catch { /* storage unavailable */ } };
const finish = (result) => { lastResult = result; window.dispatchEvent(new Event(PUSH_EVENT)); };

const permission = () => (typeof Notification === 'undefined' || !('serviceWorker' in navigator) ? 'unsupported' : Notification.permission);

/** 'unsupported' | 'default' (not asked) | 'denied' | 'checking' | 'on' | 'failed' */
export const pushStatus = () => {
  const p = permission();
  return p === 'granted' ? lastResult || 'checking' : p;
};

const register = async () => {
  try {
    const token = await getFCMToken();
    if (!token) { finish('failed'); return null; }
    await employeePortalService.registerPush(token);
    const old = read();
    // the browser issued a new token: drop the old one, so this device is never notified twice
    if (old && old !== token) await employeePortalService.removePush(old).catch(() => {});
    save(token);
    registeredAt = Date.now();
    finish('on');
    return token;
  } catch (e) {
    finish('failed');
    throw e;
  }
};

/** Registers this device for the signed-in employee's push reminders, if the browser permission is already granted. */
export const registerEmployeePush = () => {
  if (permission() !== 'granted') return Promise.resolve(null);
  if (!inFlight) inFlight = register().finally(() => { inFlight = null; });
  return inFlight;
};

/** Tokens can change while the app stays installed: check again when it is reopened after some hours. */
export const refreshEmployeePush = () => (Date.now() - registeredAt > REFRESH_MS ? registerEmployeePush() : Promise.resolve(null));

/** Call before signing out, so this device stops receiving the employee's notifications. Never blocks the logout. */
export const unregisterEmployeePush = async () => {
  registeredAt = 0;
  lastResult = null;
  try {
    const token = read();
    if (!token) return;
    await employeePortalService.removePush(token);
    localStorage.removeItem(KEY);
  } catch { /* the server also moves a token to whoever registers it next */ }
};
