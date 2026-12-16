import mongoose from 'mongoose';
import Brand from '../models/Brand.model.js';
import Employee from '../models/Employee.model.js';
import EmployeeSettings from '../models/EmployeeSettings.model.js';
import OvertimePermission from '../models/OvertimePermission.model.js';
import { actorFromReq, addDays, getRules, isValidDateString, istDateString, logActivity, notifyEmployee } from '../services/employeeCore.js';
import { SelfieError } from '../services/employeeSelfieService.js';
import { listOvertime, parsePosition, startOvertime } from '../services/overtimeService.js';

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const ip = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
const handle = (res, err) => {
  if (err instanceof SelfieError) return fail(res, err.status, err.message, { code: err.code });
  console.error('[Overtime]', err.message);
  return fail(res, 500, 'Something went wrong. Please try again.');
};

// ───────────────────────── employee ─────────────────────────

export const startMyOvertime = async (req, res) => {
  try {
    let device = {};
    try { device = JSON.parse(req.body?.deviceInfo || '{}') || {}; } catch { device = {}; }
    const r = await startOvertime(req.employee, { sessionId: req.sessionId, buffer: req.file?.buffer, position: parsePosition(req.body), claimedAt: req.body?.capturedAt, deviceInfo: device, ip: ip(req) });
    await logActivity({ action: 'overtime_started', actor: req.user, employee: req.employee, entity: 'Attendance', entityId: r.attendance._id, details: { until: r.limitAt, office: r.location.office, distance: r.location.distanceMeters, waived: r.location.waived }, ip: ip(req) });
    return res.status(201).json({ success: true, message: 'Late work started.', startedAt: r.startedAt, limitAt: r.limitAt });
  } catch (err) {
    // refused attempts are kept for the admin: who tried, why it was refused (no coordinates)
    if (err instanceof SelfieError) await logActivity({ action: 'overtime_refused', actor: req.user, employee: req.employee, entity: 'Attendance', details: { reason: err.code }, ip: ip(req) });
    return handle(res, err);
  }
};

// ───────────────────────── admin: settings (one brand at a time) ─────────────────────────

const brandOf = (req) => (req.scope && !req.scope.isAll ? req.scope.brandId : String(req.query.scope || req.body?.scope || '').trim());
const shape = (brandId, r) => ({
  brandId, enabled: Boolean(r.autoCheckoutEnabled), from: r.autoCheckoutFrom || '', overtimeMaxMinutes: r.overtimeMaxMinutes || 240,
  offices: (r.officeLocations || []).map((o) => ({ name: o.name, latitude: o.latitude, longitude: o.longitude, radiusMeters: o.radiusMeters })),
  closingTime: r.officeEndTime, halfDayMinutes: r.halfDayMinutes, today: istDateString(),
});

export const getAutomation = async (req, res) => {
  try {
    const brandId = brandOf(req);
    if (!brandId || !(await Brand.exists({ brandId }))) return fail(res, 400, 'Choose a brand first.', { code: 'BRAND_NEEDED' });
    return res.json({ success: true, settings: shape(brandId, await getRules(brandId)) });
  } catch (err) { return handle(res, err); }
};

export const saveAutomation = async (req, res) => {
  try {
    const b = req.body || {};
    const brandId = brandOf(req);
    if (!brandId || !(await Brand.exists({ brandId }))) return fail(res, 400, 'Choose a brand first.', { code: 'BRAND_NEEDED' });
    const cur = await getRules(brandId);
    const enabled = b.enabled === true;
    const max = Number(b.overtimeMaxMinutes);
    if (!Number.isInteger(max) || max < 30 || max > 480) return fail(res, 400, 'The late-work limit must be between 30 minutes and 8 hours.');
    if (!Array.isArray(b.offices) || b.offices.length > 20) return fail(res, 400, 'Add up to 20 office locations.');
    const offices = [];
    for (const o of b.offices) {
      const office = { name: String(o?.name || '').trim().slice(0, 80), latitude: Number(o?.latitude), longitude: Number(o?.longitude), radiusMeters: Number(o?.radiusMeters) };
      if (!office.name) return fail(res, 400, 'Give every office a name.');
      if (!parsePosition({ ...office, accuracy: 0 })) return fail(res, 400, `The map position of "${office.name}" is not valid.`);
      if (!Number.isInteger(office.radiusMeters) || office.radiusMeters < 50 || office.radiusMeters > 2000) return fail(res, 400, `The allowed distance of "${office.name}" must be between 50 and 2000 metres.`);
      offices.push(office);
    }
    const from = String(b.from || '');
    if (enabled) {
      if (!offices.length) return fail(res, 400, 'Add at least one office location before turning this on.');
      if (!isValidDateString(from)) return fail(res, 400, 'Choose the start date.');
      // days that have already begun must not change under people who are working
      const unchanged = cur.autoCheckoutEnabled && cur.autoCheckoutFrom === from;
      if (!unchanged && from <= istDateString()) return fail(res, 400, 'The start date must be tomorrow or later.');
    }
    const actor = actorFromReq(req);
    const doc = await EmployeeSettings.findOneAndUpdate(
      { scope: brandId },
      {
        $set: { autoCheckoutEnabled: enabled, autoCheckoutFrom: isValidDateString(from) ? from : '', overtimeMaxMinutes: max, officeLocations: offices, updatedBy: { name: actor.name, role: actor.type } },
        // a brand row replaces the default row as a whole, so a new one starts from the rules that apply today
        $setOnInsert: {
          officeStartTime: cur.officeStartTime, officeEndTime: cur.officeEndTime, graceMinutes: cur.graceMinutes, halfDayMinutes: cur.halfDayMinutes, weeklyOffs: cur.weeklyOffs,
          selfieEnabled: cur.selfieEnabled, selfieIntervalMinutes: cur.selfieIntervalMinutes, selfieGraceMinutes: cur.selfieGraceMinutes,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    await logActivity({ action: 'auto_checkout_settings_updated', actor, brandId, entity: 'EmployeeSettings', entityId: doc._id, details: { enabled, from, max, offices: offices.length } });
    return res.json({ success: true, settings: shape(brandId, await getRules(brandId)) });
  } catch (err) { return handle(res, err); }
};

// ───────────────────────── admin: records and permissions ─────────────────────────

export const overtimeRecords = async (req, res) => {
  try {
    const to = isValidDateString(req.query.to) ? req.query.to : istDateString();
    const from = isValidDateString(req.query.from) ? req.query.from : addDays(to, -6);
    if (from > to || addDays(from, 92) < to) return fail(res, 400, 'Choose a range of at most 3 months.');
    return res.json({ success: true, from, to, ...(await listOvertime({ scope: req.scope, from, to, page: req.query.page, limit: req.query.limit })) });
  } catch (err) { return handle(res, err); }
};

const permView = (p) => ({ id: String(p._id), employeeId: p.employeeCode, name: p.employeeName, dateFrom: p.dateFrom, dateTo: p.dateTo, reason: p.reason, grantedBy: p.grantedBy?.name || '' });

export const listPermissions = async (req, res) => {
  try {
    const q = { revokedAt: null, dateTo: { $gte: istDateString() } };
    if (req.scope && !req.scope.isAll) q.brandId = req.scope.brandId;
    return res.json({ success: true, permissions: (await OvertimePermission.find(q).sort({ dateFrom: 1 }).limit(200).lean()).map(permView) });
  } catch (err) { return handle(res, err); }
};

export const grantPermission = async (req, res) => {
  try {
    const b = req.body || {};
    const key = String(b.employee || '').trim();
    const emp = key ? await Employee.findOne(mongoose.Types.ObjectId.isValid(key) ? { _id: key } : { employeeId: key }).select('_id employeeId fullName brandId') : null;
    if (!emp || (req.scope && !req.scope.isAll && emp.brandId !== req.scope.brandId)) return fail(res, 404, 'Employee not found.');
    const today = istDateString();
    const from = String(b.dateFrom || ''); const to = String(b.dateTo || from);
    if (!isValidDateString(from) || !isValidDateString(to) || to < from) return fail(res, 400, 'Choose valid dates.');
    if (to < today) return fail(res, 400, 'These dates are in the past.');
    if (addDays(from, 366) < to) return fail(res, 400, 'A permission can cover at most one year.');
    const reason = String(b.reason || '').trim().slice(0, 300);
    if (!reason) return fail(res, 400, 'Write the reason.');
    const actor = actorFromReq(req);
    const p = await OvertimePermission.create({ employee: emp._id, employeeCode: emp.employeeId, employeeName: emp.fullName, brandId: emp.brandId, dateFrom: from, dateTo: to, reason, grantedBy: { id: String(actor.id || ''), name: actor.name, role: actor.type } });
    await logActivity({ action: 'overtime_permission_granted', actor, employee: emp, entity: 'OvertimePermission', entityId: p._id, details: { from, to, reason } });
    await notifyEmployee(emp, { type: 'general', title: 'Late work away from the office allowed', message: from === to ? `Allowed on ${from}. A selfie is still needed.` : `Allowed from ${from} to ${to}. A selfie is still needed.`, link: '/employee/dashboard' });
    return res.status(201).json({ success: true, permission: permView(p) });
  } catch (err) { return handle(res, err); }
};

export const revokePermission = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return fail(res, 404, 'Permission not found.');
    const q = { _id: req.params.id, revokedAt: null };
    if (req.scope && !req.scope.isAll) q.brandId = req.scope.brandId;
    const p = await OvertimePermission.findOneAndUpdate(q, { $set: { revokedAt: new Date() } });
    if (!p) return fail(res, 404, 'Permission not found.');
    await logActivity({ action: 'overtime_permission_revoked', actor: actorFromReq(req), employee: { _id: p.employee, employeeId: p.employeeCode, brandId: p.brandId }, entity: 'OvertimePermission', entityId: p._id });
    return res.json({ success: true });
  } catch (err) { return handle(res, err); }
};
