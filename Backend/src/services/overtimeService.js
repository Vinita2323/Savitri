import crypto from 'crypto';
import Attendance from '../models/Attendance.model.js';
import { addDays, getRules, istDateString, istMidnight, logActivity, notifyEmployee, recomputeAttendance } from './employeeCore.js';
import { SelfieError, cancelPendingOnCheckout, discardOvertimeSelfie, recordOvertimeSelfie, signedImageUrl, sniffImage } from './employeeSelfieService.js';
import { findLockingPayroll } from './payrollService.js';
import { getWorkState } from './workState.js';
import { dayRules, instantOf } from './splitShift.js';
import { closingAt, distanceMeters, ruleActive, sessionLimit } from './workTime.js';

const MIN = 60_000;
const REMIND_MINUTES = 10;
const NOTIFY_WITHIN_MS = 2 * 60 * MIN; // after a long server outage, do not send hours-old messages
const MAX_BAD_ACCURACY = 150; // metres: a less certain position cannot prove anything
const clock = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

// ───────────────────────── location ─────────────────────────

/** A position sent by the device, or null when it is missing or not a real one. */
export const parsePosition = (b = {}) => {
  const num = (v) => (v === undefined || v === null || String(v).trim() === '' ? NaN : Number(v));
  const p = { latitude: num(b.latitude), longitude: num(b.longitude), accuracy: num(b.accuracy) };
  const ok = Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180 && Number.isFinite(p.accuracy) && p.accuracy >= 0 && !(p.latitude === 0 && p.longitude === 0);
  return ok ? p : null;
};

/** Nearest office: { office, distance, inside } */
export const nearestOffice = (position, offices = []) =>
  offices.map((o) => { const distance = distanceMeters(position, o); return { office: o.name, distance, inside: distance <= o.radiusMeters }; })
    .sort((a, b) => Number(b.inside) - Number(a.inside) || a.distance - b.distance)[0] || null;

const checkLocation = (position, state) => {
  const near = position ? nearestOffice(position, state.rules.officeLocations || []) : null;
  if (state.locationWaived) return near;
  if (!position) throw new SelfieError(422, 'Your location is needed to start late work. Turn on location and allow it for this app, then try again.', 'LOCATION_MISSING');
  if (!near) throw new SelfieError(409, 'No office location is set up. Please contact your administrator.', 'NO_OFFICE');
  if (position.accuracy > MAX_BAD_ACCURACY) throw new SelfieError(422, `Your location is not exact enough (about ${Math.round(position.accuracy)} m). Move near a window or outside, turn on precise location, and try again.`, 'LOCATION_INACCURATE');
  if (!near.inside) throw new SelfieError(403, `You are about ${near.distance >= 1000 ? `${(near.distance / 1000).toFixed(1)} km` : `${near.distance} m`} from the office. Late work can only be started at the office. Ask your administrator if you need permission.`, 'OUTSIDE_OFFICE');
  return near;
};

// ───────────────────────── starting late work ─────────────────────────

export const startOvertime = async (emp, { sessionId = null, buffer, position, claimedAt, deviceInfo = {}, ip = '' }, now = new Date()) => {
  const state = await getWorkState(emp, now);
  if (!state.active || !state.blocked) throw new SelfieError(409, 'You can check in normally at this time.', 'NOT_NEEDED');
  if (state.blocked === 'TOO_EARLY') throw new SelfieError(409, `Work can be started from ${clock(state.earliestAt)}.`, 'TOO_EARLY');
  if (state.blocked === 'BREAK') throw new SelfieError(409, `You are on a break. You can check in from ${clock(state.earliestAt)}.`, 'BREAK');
  if (state.overtime) throw new SelfieError(409, 'You are already checked in.', 'ALREADY_DONE');
  if (!state.overtimeUntil || state.overtimeUntil <= now) throw new SelfieError(409, 'The late-work limit for today has been reached.', 'LIMIT_REACHED');
  if (!Buffer.isBuffer(buffer) || !sniffImage(buffer)) throw new SelfieError(400, 'Please capture a live selfie with the camera.', 'NO_IMAGE');
  const near = checkLocation(position, state);

  const ds = state.dateString;
  const att = await Attendance.findOneAndUpdate(
    { employee: emp._id, dateString: ds },
    {
      // no check-in time yet: a row left behind by a refused request must not look like work
      $setOnInsert: {
        employee: emp._id, employeeId: emp.employeeId, employeeName: emp.fullName, brandId: emp.brandId, storeId: emp.storeId || '', date: istMidnight(ds), dateString: ds,
        shift: { name: 'Office hours', startTime: state.rules.officeStartTime, endTime: state.rules.officeEndTime, graceMinutes: state.rules.graceMinutes },
        status: state.offDay ? 'Weekly Off' : 'Absent',
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).catch((err) => { if (err?.code !== 11000) throw err; return Attendance.findOne({ employee: emp._id, dateString: ds }); });

  const selfie = await recordOvertimeSelfie(emp, { workDate: ds, buffer, until: state.overtimeUntil, claimedAt, deviceInfo, ip }, now);
  const session = {
    sessionId: sessionId || crypto.randomBytes(8).toString('hex'), loginAt: now, logoutAt: null, source: 'Web', ip, kind: 'OVERTIME', limitAt: state.overtimeUntil, selfie: selfie._id,
    location: { latitude: position?.latitude ?? null, longitude: position?.longitude ?? null, accuracy: position?.accuracy ?? null, office: near?.office || '', distanceMeters: near?.distance ?? null, inside: near ? near.inside : null, waived: state.locationWaived },
  };
  // atomic: two devices at the same moment cannot both start; a session that is still open blocks it
  const pushed = await Attendance.findOneAndUpdate(
    { _id: att._id, sessions: { $not: { $elemMatch: { logoutAt: null } } } },
    { $push: { sessions: session }, $set: { lastActivityAt: now, offDay: state.offDay, autoCheckedOut: false }, $inc: { loginCount: 1 } },
    { returnDocument: 'after' }
  );
  if (!pushed) {
    await discardOvertimeSelfie(selfie);
    throw new SelfieError(409, 'You are already checked in.', 'ALREADY_DONE');
  }
  if (!pushed.checkIn) pushed.checkIn = now;
  recomputeAttendance(pushed, state.rules, now);
  await pushed.save();
  return { startedAt: now, limitAt: state.overtimeUntil, location: session.location, attendance: pushed };
};

// ───────────────────────── automatic check-out (every minute) ─────────────────────────

const notifyEnd = async (att, ended, now) => {
  const end = new Date(Math.max(...ended.map((s) => new Date(s.logoutAt).getTime())));
  if (now.getTime() - end.getTime() > NOTIFY_WITHIN_MS) return;
  const overtime = ended.some((s) => s.kind === 'OVERTIME');
  const firstShiftOnly = !overtime && att.splitShift?.length === 2 && end < instantOf(att.dateString, att.splitShift[1].endTime);
  await notifyEmployee({ _id: att.employee, brandId: att.brandId }, {
    type: 'auto_check_out', title: overtime ? 'Late work ended' : 'Checked out automatically',
    message: overtime ? `Your late work ended at ${clock(end)}.` : firstShiftOnly ? `Your first shift ended at ${clock(end)}. Check in again for your next shift.` : `You were checked out at ${clock(end)}. If you are still working, start late work with a selfie and your location.`,
    link: '/employee/dashboard', push: { ttlSeconds: 30 * 60 },
  });
};

/**
 * Ends every session whose time is over, at its exact limit, however late this runs. Safe on several servers: each
 * session is ended by an atomic update, and only the one that did it sends the message. Days inside an approved payroll
 * are left alone.
 */
export const runAutoCheckout = async ({ now = new Date() } = {}) => {
  const out = { closed: 0, reminders: 0 };
  const today = istDateString(now);
  const cache = new Map();
  const rulesOf = async (b) => { if (!cache.has(b)) cache.set(b, await getRules(b)); return cache.get(b); };
  const rows = await Attendance.find({
    dateString: { $gte: addDays(today, -35) },
    $or: [{ sessions: { $elemMatch: { logoutAt: null } } }, { sessions: { $size: 0 }, checkIn: { $ne: null }, checkOut: null, isMissingCheckout: true }],
  }).limit(5000);

  for (const att of rows) {
    /* eslint-disable no-await-in-loop */
    try {
      const rules = dayRules(await rulesOf(att.brandId), att.splitShift);
      const ds = att.dateString;
      // a check-in recorded by an admin has no session
      if (!att.sessions.length) {
        const close = closingAt(rules, ds);
        if (!ruleActive(rules, ds) || now < close || (ds < today && (await findLockingPayroll(att.employee, ds)))) continue;
        const end = new Date(Math.max(close.getTime(), new Date(att.checkIn).getTime()));
        const minutes = Math.round((end - att.checkIn) / MIN);
        const set = { checkOut: end, checkOutSource: 'Auto', autoCheckedOut: true, isMissingCheckout: false, totalDurationMinutes: minutes };
        if (!att.statusLocked && ['Present', 'Late'].includes(att.status) && minutes < (Number(rules.halfDayMinutes) || 0)) set.status = 'Half Day';
        const done = await Attendance.updateOne({ _id: att._id, checkOut: null, sessions: { $size: 0 } }, { $set: set });
        if (!done.modifiedCount) continue;
        out.closed += 1;
        await logActivity({ action: 'auto_check_out', employee: { _id: att.employee, employeeId: att.employeeId, brandId: att.brandId }, entity: 'Attendance', entityId: att._id, details: { date: ds, at: end } });
        await notifyEnd(att, [{ logoutAt: end }], now);
        continue;
      }

      const due = att.sessions.filter((s) => !s.logoutAt).map((s) => ({ s, limit: sessionLimit(s, rules, ds) })).filter((x) => x.limit && x.limit <= now);
      if (due.length) {
        if (ds < today && (await findLockingPayroll(att.employee, ds))) continue;
        const ended = [];
        for (const { s, limit } of due) {
          const r = await Attendance.updateOne(
            { _id: att._id },
            { $set: { 'sessions.$[x].logoutAt': limit, 'sessions.$[x].autoClosed': true } },
            { arrayFilters: [{ 'x.sessionId': s.sessionId, 'x.loginAt': s.loginAt, 'x.logoutAt': null }] }
          );
          if (r.modifiedCount) ended.push({ kind: s.kind, logoutAt: limit });
        }
        if (ended.length) {
          const fresh = await Attendance.findById(att._id);
          recomputeAttendance(fresh, rules, now);
          if (fresh.checkOut) { fresh.checkOutSource = 'Auto'; fresh.autoCheckedOut = true; }
          await fresh.save();
          out.closed += 1;
          if (ds === today) await cancelPendingOnCheckout({ _id: att.employee }, now);
          await logActivity({ action: 'auto_check_out', employee: { _id: att.employee, employeeId: att.employeeId, brandId: att.brandId }, entity: 'Attendance', entityId: att._id, details: { date: ds, at: ended[0].logoutAt, kind: ended[0].kind || 'REGULAR' } });
          await notifyEnd(att, ended, now);
        }
        continue;
      }

      // ten minutes before the end: one reminder for each session
      if (ds !== today) continue;
      for (const s of att.sessions.filter((x) => !x.logoutAt && !x.endReminderAt)) {
        const limit = sessionLimit(s, rules, ds);
        if (!limit || limit.getTime() - now.getTime() > REMIND_MINUTES * MIN) continue;
        // several logins of one employee end together: mark them all, remind once
        const r = await Attendance.updateOne(
          { _id: att._id, sessions: { $elemMatch: { sessionId: s.sessionId, logoutAt: null, endReminderAt: null } } },
          { $set: { 'sessions.$[x].endReminderAt': now } }, { arrayFilters: [{ 'x.logoutAt': null }] }
        );
        if (r.modifiedCount) {
          out.reminders += 1;
          await notifyEmployee({ _id: att.employee, brandId: att.brandId }, {
            type: 'check_out_reminder', title: s.kind === 'OVERTIME' ? 'Late work is ending' : 'Work day is ending', message: `You will be checked out automatically at ${clock(limit)}.`,
            link: '/employee/dashboard', push: { ttlSeconds: Math.max(60, Math.round((limit - now) / 1000)) },
          });
        }
        break;
      }
    } catch (err) {
      console.error('[AutoCheckout] could not process', String(att._id), err.message);
    }
    /* eslint-enable no-await-in-loop */
  }
  return out;
};

// ───────────────────────── admin ─────────────────────────

export const listOvertime = async ({ scope, from, to, page = 1, limit = 25 }) => {
  const q = { dateString: { $gte: from, $lte: to }, 'sessions.kind': 'OVERTIME' };
  if (scope && !scope.isAll) q.brandId = scope.brandId;
  const lim = Math.min(100, Math.max(1, Number(limit) || 25));
  const pg = Math.max(1, Number(page) || 1);
  const [total, rows] = await Promise.all([Attendance.countDocuments(q), Attendance.find(q).sort({ dateString: -1, employeeName: 1 }).skip((pg - 1) * lim).limit(lim).lean()]);
  const records = rows.map((a) => ({
    id: String(a._id), date: a.dateString, employeeId: a.employeeId, name: a.employeeName, offDay: Boolean(a.offDay), minutes: a.verifiedOvertimeMinutes || 0,
    sessions: a.sessions.filter((s) => s.kind === 'OVERTIME').map((s) => ({
      from: s.loginAt, to: s.logoutAt, auto: Boolean(s.autoClosed), selfieUrl: s.selfie ? signedImageUrl(s.selfie) : '',
      office: s.location?.office || '', distance: s.location?.distanceMeters ?? null, accuracy: s.location?.accuracy ?? null, inside: s.location?.inside ?? null, waived: Boolean(s.location?.waived),
      mapUrl: Number.isFinite(s.location?.latitude) ? `https://www.google.com/maps?q=${s.location.latitude},${s.location.longitude}` : '',
    })),
  }));
  return { records, total, page: pg, pages: Math.max(1, Math.ceil(total / lim)) };
};

