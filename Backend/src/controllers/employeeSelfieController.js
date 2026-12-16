import mongoose from 'mongoose';
import { sendNotificationToEmployee } from '../utils/pushNotificationHelper.js';
import { redact } from '../utils/redact.js';
import Employee from '../models/Employee.model.js';
import EmployeeSettings from '../models/EmployeeSettings.model.js';
import Brand from '../models/Brand.model.js';
import { getRules, actorFromReq, logActivity, istDateString } from '../services/employeeCore.js';
import {
  SelfieError, getTodayStatus, getMyHistory, submitSelfie, getAdminOverview, getAdminEmployeeDetail, listAlerts, markAlertsRead,
  getSelfieConfig, findSelfieForViewer, openImage, verifySignedUrl,
} from '../services/employeeSelfieService.js';

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

const handle = (res, err) => {
  if (err instanceof SelfieError) return fail(res, err.status, err.message, { code: err.code, ...(err.extra || {}) });
  console.error('[EmployeeSelfie]', err);
  return fail(res, 500, 'Something went wrong. Please try again.');
};

// ───────────────────────── employee ─────────────────────────

export const myTodayStatus = async (req, res) => {
  try {
    return res.json({ success: true, ...(await getTodayStatus(req.employee)) });
  } catch (err) {
    return handle(res, err);
  }
};

export const myHistory = async (req, res) => {
  try {
    const q = req.query || {};
    return res.json({ success: true, ...(await getMyHistory(req.employee, { from: isDay(q.from) ? q.from : undefined, to: isDay(q.to) ? q.to : undefined, page: q.page, limit: q.limit })) });
  } catch (err) {
    return handle(res, err);
  }
};

/** type: 'LOGIN' | 'PERIODIC'. The photo comes from the live camera screen of the app (multipart field "selfie"). */
export const submitMySelfie = (type) => async (req, res) => {
  try {
    if (!req.file) return fail(res, 400, 'No photo was received. Please capture a live selfie with the camera.', { code: 'NO_IMAGE' });
    let device = {};
    try { device = JSON.parse(req.body?.deviceInfo || '{}') || {}; } catch { device = {}; }
    const result = await submitSelfie(req.employee, { type, buffer: req.file.buffer, claimedAt: req.body?.capturedAt, deviceInfo: device, ip: clientIp(req) });
    await logActivity({ action: type === 'LOGIN' ? 'selfie_login_submitted' : 'selfie_submitted', actor: req.user, employee: req.employee, entity: 'EmployeeSelfie', entityId: result.selfie.id, ip: clientIp(req) });
    return res.status(201).json({ success: true, message: 'Selfie submitted.', ...result });
  } catch (err) {
    return handle(res, err);
  }
};

export const registerPushToken = async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (token.length < 20 || token.length > 4096) return fail(res, 400, 'A valid push token is required.');
    const platform = req.body?.platform ?? 'web';
    if (!['web', 'mobile'].includes(platform)) return fail(res, 400, 'The device type must be "web" or "mobile".');
    const field = platform === 'mobile' ? 'fcmTokenMobile' : 'fcmTokens';
    const sid = req.sessionId || '';
    if (sid && (await Employee.exists({ _id: req.employee._id, fcmSignedOutSids: sid }))) return fail(res, 401, 'This sign-in has been logged out.', { code: 'SIGNED_OUT' });
    // a device belongs to whoever registered it last (shared phones, expired sessions)
    await Employee.updateMany({ _id: { $ne: req.employee._id }, $or: [{ fcmTokens: token }, { fcmTokenMobile: token }] }, { $pull: { fcmTokens: token, fcmTokenMobile: token, fcmMobileSessions: { token } } });
    // keep the 10 newest devices
    await Employee.updateOne({ _id: req.employee._id }, { $pull: { fcmTokens: token, fcmTokenMobile: token, fcmMobileSessions: { token } } });
    const push = { [field]: { $each: [token], $slice: -10 } };
    if (platform === 'mobile' && sid) push.fcmMobileSessions = { $each: [{ token, sid }], $slice: -10 };
    await Employee.updateOne({ _id: req.employee._id }, { $push: push });
    return res.json({ success: true });
  } catch (err) {
    // the error's text only: the full object can carry the device token
    console.error(`[PushRegistration] could not save the device: employee=${req.employee?.employeeId} error=${redact(err?.name)} code=${redact(err?.code)} message="${redact(err?.message)}"`);
    return fail(res, 500, 'The server could not save this device. Please try again.', { code: 'PUSH_SAVE_FAILED' });
  }
};

/** Whether the Android app has registered its token with this sign-in. */
export const pushTokenStatus = async (req, res) => {
  try {
    const emp = await Employee.findById(req.employee._id).select('+fcmTokenMobile +fcmMobileSessions');
    const tokens = new Set(emp?.fcmTokenMobile || []);
    return res.json({ success: true, registered: Boolean(req.sessionId) && (emp?.fcmMobileSessions || []).some((s) => s.sid === req.sessionId && tokens.has(s.token)) });
  } catch (err) {
    return handle(res, err);
  }
};

const DEVICE_STAGES = ['browser', 'worker', 'app', 'token', 'server'];

/**
 * The app reports a registration that failed on the phone (no token, unsupported browser, server unreachable), which
 * the server would otherwise never hear about. Logged only, nothing is stored.
 */
export const reportPushFailure = (req, res) => {
  const b = req.body || {};
  const stage = DEVICE_STAGES.includes(b.stage) ? b.stage : 'unknown';
  const status = Number.isInteger(b.status) && b.status >= 100 && b.status < 600 ? b.status : '-';
  console.warn(
    `[PushRegistration] failed on device: employee=${req.employee.employeeId} step=${stage} code="${redact(b.code, 80)}" status=${status} message="${redact(b.message)}" browser="${redact(req.headers['user-agent'], 160)}"`
  );
  return res.json({ success: true });
};

export const removePushToken = async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const gone = token ? [token] : [];
    // logging out inside the Android app: the app's token is known only to the server, by the sign-in that registered it
    if (req.body?.session === true && req.sessionId) {
      const emp = await Employee.findById(req.employee._id).select('+fcmMobileSessions');
      (emp?.fcmMobileSessions || []).filter((s) => s.sid === req.sessionId).forEach((s) => gone.push(s.token));
      await Employee.updateOne({ _id: req.employee._id }, { $push: { fcmSignedOutSids: { $each: [req.sessionId], $slice: -20 } } });
    }
    if (gone.length) await Employee.updateOne({ _id: req.employee._id }, { $pull: { fcmTokens: { $in: gone }, fcmTokenMobile: { $in: gone }, fcmMobileSessions: { token: { $in: gone } } } });
    return res.json({ success: true });
  } catch (err) {
    return handle(res, err);
  }
};

/**
 * Sends a test reminder to the signed-in employee's own devices. With delaySeconds the tester has time to minimise or
 * close the app first.
 */
export const sendTestPush = async (req, res) => {
  try {
    const delaySeconds = Math.min(120, Math.max(0, Math.round(Number(req.body?.delaySeconds) || 0)));
    const emp = await Employee.findById(req.employee._id).select('+fcmTokens +fcmTokenMobile');
    if (!emp?.fcmTokens?.length && !emp?.fcmTokenMobile?.length) return fail(res, 409, 'No device is registered yet. Turn on reminders on this device first.', { code: 'NO_DEVICE' });
    const title = 'Test selfie reminder';
    const body = 'If you can see and hear this, reminders reach this device.';
    const send = () => sendNotificationToEmployee(
      emp._id,
      { title, body, data: { title, body, link: '/employee/selfie', type: 'push_test', notificationId: `test-${Date.now()}` }, dataOnly: true, ttlSeconds: 300 },
      { retryDelaysMs: [] }
    );
    if (delaySeconds) {
      setTimeout(send, delaySeconds * 1000);
      return res.status(202).json({ success: true, scheduled: true, delaySeconds, message: `The test will be sent in ${delaySeconds} seconds.` });
    }
    const result = await send();
    if (result?.status === 'ACCEPTED' || result?.status === 'PARTIAL') return res.json({ success: true, status: result.status, message: 'Test sent. It should appear on your device in a few seconds.' });
    const why = result?.status === 'NOT_CONFIGURED' ? 'Push is not set up on the server. Please tell your administrator.' : 'The test could not be sent. Turn reminders on again and retry.';
    return fail(res, 502, why, { code: result?.status || 'FAILED' });
  } catch (err) {
    return handle(res, err);
  }
};

/**
 * Optional server-side gate (SELFIE_ENFORCE_API=true): until today's login selfie exists, the employee API answers 428
 * for everything except the selfie, notification, profile and logout endpoints. Off by default so existing clients keep working.
 */
const GATE_ALLOW = ['/selfie', '/me', '/logout', '/notifications', '/push-token', '/push-test', '/attendance/check-out'];
export const selfieGate = async (req, res, next) => {
  try {
    if (process.env.SELFIE_ENFORCE_API !== 'true') return next();
    if (GATE_ALLOW.some((p) => req.path === p || req.path.startsWith(`${p}/`))) return next();
    const st = await getTodayStatus(req.employee);
    if (st.required && st.loginRequired) return fail(res, 428, 'Take your live login selfie to continue.', { code: 'SELFIE_REQUIRED' });
    return next();
  } catch (err) {
    return next(); // never lock people out because of a verification-side error
  }
};

// ───────────────────────── private image (signed link) ─────────────────────────

export const serveSelfieFile = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !verifySignedUrl(id, req.query.exp, req.query.sig)) return fail(res, 403, 'This link is invalid or has expired.');
    const selfie = await findSelfieForViewer(id);
    const file = selfie ? openImage(selfie) : null;
    if (!file) return fail(res, 404, 'Image not available.');
    res.setHeader('Content-Type', selfie.imageMime || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Disposition', 'inline; filename="selfie"');
    return res.sendFile(file);
  } catch (err) {
    return handle(res, err);
  }
};

// ───────────────────────── admin / super admin (brand-scoped by the existing router) ─────────────────────────

export const adminOverview = async (req, res) => {
  try {
    const q = req.query || {};
    const data = await getAdminOverview({ scope: req.scope, date: q.date, search: q.search, department: q.department, status: String(q.status || 'ALL').toUpperCase(), page: q.page, limit: q.limit });
    return res.json({ success: true, ...data });
  } catch (err) {
    return handle(res, err);
  }
};

export const adminEmployeeDetail = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return fail(res, 404, 'Employee not found.');
    const q = req.query || {};
    const data = await getAdminEmployeeDetail({ scope: req.scope, employeeObjectId: req.params.id, from: q.from, to: q.to });
    if (!data) return fail(res, 404, 'Employee not found.');
    return res.json({ success: true, ...data });
  } catch (err) {
    return handle(res, err);
  }
};

export const adminAlerts = async (req, res) => {
  try {
    return res.json({ success: true, ...(await listAlerts({ scope: req.scope, adminId: req.user.id, limit: req.query?.limit })) });
  } catch (err) {
    return handle(res, err);
  }
};

export const adminAlertsRead = async (req, res) => {
  try {
    return res.json({ success: true, marked: await markAlertsRead({ scope: req.scope, adminId: req.user.id }) });
  } catch (err) {
    return handle(res, err);
  }
};

const isSuper = (req) => String(req.user?.role || '').replace(/-/g, '_') === 'super_admin';

export const getSelfieSettings = async (req, res) => {
  try {
    const scope = req.scope && !req.scope.isAll ? req.scope.brandId : (typeof req.query?.scope === 'string' && req.query.scope.toUpperCase() !== 'GLOBAL' ? req.query.scope : null);
    const cfg = await getSelfieConfig(scope);
    return res.json({ success: true, scope: scope || 'GLOBAL', enabled: cfg.enabled, intervalMinutes: cfg.intervalMinutes, graceMinutes: cfg.graceMinutes, source: cfg.rules.source });
  } catch (err) {
    return handle(res, err);
  }
};

export const saveSelfieSettings = async (req, res) => {
  try {
    const b = req.body || {};
    const scoped = req.scope && !req.scope.isAll ? req.scope.brandId : null;
    const wanted = typeof b.scope === 'string' ? b.scope.trim() : '';
    const scope = scoped || (wanted && wanted.toUpperCase() !== 'GLOBAL' ? wanted : 'GLOBAL');
    if (scope === 'GLOBAL' && !isSuper(req)) return fail(res, 403, 'Only a Super Admin can change the settings for all brands.');
    if (scope !== 'GLOBAL' && !(await Brand.exists({ brandId: scope }))) return fail(res, 400, 'Unknown brand.');
    const interval = Number(b.intervalMinutes);
    const grace = Number(b.graceMinutes);
    if (!Number.isInteger(interval) || interval < 30 || interval > 480) return fail(res, 400, 'The interval must be a whole number of minutes between 30 and 480.');
    if (!Number.isInteger(grace) || grace < 1 || grace > 120) return fail(res, 400, 'The grace period must be a whole number of minutes between 1 and 120.');
    if (grace >= interval) return fail(res, 400, 'The grace period must be shorter than the interval.');
    // A brand row replaces the global row as a whole, so a new one starts from the rules that apply today (not from blank defaults)
    const cur = await getRules(scope === 'GLOBAL' ? null : scope);
    const actor = actorFromReq(req);
    const doc = await EmployeeSettings.findOneAndUpdate(
      { scope },
      {
        $set: { selfieEnabled: b.enabled !== false, selfieIntervalMinutes: interval, selfieGraceMinutes: grace, updatedBy: { name: actor.name, role: actor.type } },
        $setOnInsert: { officeStartTime: cur.officeStartTime, officeEndTime: cur.officeEndTime, graceMinutes: cur.graceMinutes, halfDayMinutes: cur.halfDayMinutes, weeklyOffs: cur.weeklyOffs },
      },
      { upsert: true, returnDocument: 'after' }
    );
    await logActivity({ action: 'selfie_settings_updated', actor, brandId: scope === 'GLOBAL' ? '' : scope, entity: 'EmployeeSettings', entityId: doc._id, details: { enabled: b.enabled !== false, interval, grace } });
    return res.json({ success: true, scope, enabled: doc.selfieEnabled, intervalMinutes: doc.selfieIntervalMinutes, graceMinutes: doc.selfieGraceMinutes });
  } catch (err) {
    return handle(res, err);
  }
};

export { istDateString };
