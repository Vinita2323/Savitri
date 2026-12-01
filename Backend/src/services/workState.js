import Attendance from '../models/Attendance.model.js';
import Holiday from '../models/Holiday.model.js';
import OvertimePermission from '../models/OvertimePermission.model.js';
import { getRules, istDateString, weekdayOfDateString } from './employeeCore.js';
import { DEFAULT_OVERTIME_MINUTES, EARLY_OPEN_MINUTES, closingAt, endOfDay, lateMinutesUsed, openingAt, ruleActive } from './workTime.js';

const MIN = 60_000;

export const isOffDay = async (brandId, ds, rules) =>
  (rules.weeklyOffs || []).includes(weekdayOfDateString(ds)) || Boolean(await Holiday.exists({ dateString: ds, brandId: { $in: [brandId, 'ALL', ''] }, isOptional: { $ne: true } }));

/**
 * What this employee may do right now.
 * blocked: null (regular work is recorded normally) or the reason it is not:
 *   AFTER_HOURS / OFF_DAY -> only overtime, started with selfie + location
 *   TOO_EARLY             -> nothing can be started yet
 */
export const getWorkState = async (emp, now = new Date()) => {
  const rules = await getRules(emp.brandId);
  const ds = istDateString(now);
  if (!ruleActive(rules, ds)) return { active: false, blocked: null, overtime: null };
  const close = closingAt(rules, ds);
  const [offDay, att, permission] = await Promise.all([
    isOffDay(emp.brandId, ds, rules),
    Attendance.findOne({ employee: emp._id, dateString: ds }).select('sessions').lean(),
    OvertimePermission.exists({ employee: emp._id, revokedAt: null, dateFrom: { $lte: ds }, dateTo: { $gte: ds } }),
  ]);
  const open = (att?.sessions || []).find((s) => !s.logoutAt && s.kind === 'OVERTIME' && s.limitAt && new Date(s.limitAt) > now);
  const earliest = new Date(openingAt(rules, ds).getTime() - EARLY_OPEN_MINUTES * MIN);
  const max = Number(rules.overtimeMaxMinutes) || DEFAULT_OVERTIME_MINUTES;
  const remaining = Math.max(0, Math.floor(max - lateMinutesUsed(att?.sessions, rules, ds, now)));

  let blocked = null;
  if (now < earliest) blocked = 'TOO_EARLY';
  else if (offDay) blocked = 'OFF_DAY';
  else if (now >= close) blocked = 'AFTER_HOURS';

  // when overtime started now would end at the latest
  let until = null;
  if (blocked === 'OFF_DAY' && now < close) until = close;
  else if (blocked && blocked !== 'TOO_EARLY' && remaining > 0) until = new Date(Math.min(now.getTime() + remaining * MIN, endOfDay(ds).getTime()));

  return {
    active: true, blocked, offDay, dateString: ds, closingAt: close, earliestAt: earliest,
    remainingMinutes: remaining, overtimeUntil: until, locationWaived: Boolean(permission),
    overtime: open ? { startedAt: open.loginAt, limitAt: open.limitAt } : null,
    rules,
  };
};

/** The same, without anything an employee does not need (office coordinates stay on the server). */
export const publicWorkState = (s) => (!s.active ? { active: false } : {
  active: true, blocked: s.blocked, offDay: s.offDay, closingAt: s.closingAt, earliestAt: s.earliestAt, remainingMinutes: s.remainingMinutes,
  overtimeUntil: s.overtimeUntil, locationWaived: s.locationWaived, overtime: s.overtime,
});

/** True while verified overtime is running for this employee and day. */
export const overtimeRunning = (employeeId, ds) =>
  Attendance.exists({ employee: employeeId, dateString: ds, sessions: { $elemMatch: { kind: 'OVERTIME', logoutAt: null } } }).then(Boolean);
