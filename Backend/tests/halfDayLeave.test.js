import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Attendance from '../src/models/Attendance.model.js';
import { applyLeaveToAttendance, findLeaveConflicts } from '../src/services/employeeCore.js';

const leave = (extra) => ({ employee: new mongoose.Types.ObjectId(), leaveType: 'Casual Leave', leaveId: 'LV-1', startDate: new Date('2026-12-24T06:00:00Z'), endDate: new Date('2026-12-24T06:00:00Z'), ...extra });
const loggedIn = (t) => t.mock.method(Attendance, 'find', () => ({ select() { return this; }, lean: async () => [{ dateString: '2026-12-24', status: 'Present' }] }));

test('a half day can be approved after the employee has logged in, a full day can not', async (t) => {
  loggedIn(t);
  assert.deepEqual(await findLeaveConflicts(leave({ isHalfDay: true, halfDayType: 'Second Half' })), []);
  assert.deepEqual(await findLeaveConflicts(leave({ isHalfDay: true, halfDayType: 'First Half' })), []);
  assert.deepEqual(await findLeaveConflicts(leave({ isHalfDay: false })), ['2026-12-24']);
});

test('a half day marks the day Half Day and keeps the login; only a first half clears the late mark', async (t) => {
  const writes = [];
  t.mock.method(Attendance, 'findOneAndUpdate', async (_f, update) => { writes.push(update); });
  await applyLeaveToAttendance(leave({ isHalfDay: true, halfDayType: 'First Half' }));
  await applyLeaveToAttendance(leave({ isHalfDay: true, halfDayType: 'Second Half' }));
  assert.equal(writes[0].$set.status, 'Half Day');
  assert.equal(writes[0].$set.lateMinutes, 0);
  assert.equal('lateMinutes' in writes[1].$set, false);
  for (const w of writes) assert.equal('checkIn' in w.$set || 'sessions' in w.$set, false);
});
