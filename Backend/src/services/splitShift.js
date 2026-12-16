/**
 * Split shift: two working periods in one day (e.g. 09:00-13:00 and 19:00-23:00), as pure functions.
 * It applies only to an employee who has a second shift; everyone else follows the brand's office hours.
 * All times are India time (+05:30). A shift may end at midnight (00:00) but may not run past it.
 */
const MIN = 60_000;
/** How long before the second shift the employee can check in for it. */
export const SECOND_SHIFT_EARLY_MINUTES = 60;

const minutesOf = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// A shift that ends at midnight ends with its own day: attendance is kept day by day, so it is closed at 23:59.
const endOf = (v) => (minutesOf(v) === 0 ? '23:59' : v);

export const instantOf = (ds, hhmm) => new Date(new Date(`${ds}T00:00:00+05:30`).getTime() + minutesOf(hhmm) * MIN);

/** Why these two shifts cannot be worked on the same day, or '' when they can. */
export const splitShiftError = (first, second) => {
  if (!second?.startTime && !second?.endTime) return '';
  const spans = [first, second].map((s) => [minutesOf(s?.startTime), minutesOf(endOf(s?.endTime))]);
  if (spans.some(([a, b]) => a === null || b === null)) return 'Both shifts need a start time and an end time.';
  if (spans.some(([a, b]) => b <= a)) return 'With two shifts, each one must end after it starts and no later than 12:00 AM (midnight).';
  const [x, y] = spans.sort((p, q) => p[0] - q[0]);
  return x[1] > y[0] ? 'The two shifts overlap. Choose timings that do not overlap.' : '';
};

/** The employee's two periods, earliest first, or null when the employee does not work a split shift. */
export const slotsOf = (emp) => {
  if (!emp?.secondShift?.startTime || splitShiftError(emp.shift, emp.secondShift)) return null;
  return [emp.shift, emp.secondShift]
    .map((s) => ({ startTime: s.startTime, endTime: endOf(s.endTime) }))
    .sort((a, b) => minutesOf(a.startTime) - minutesOf(b.startTime));
};

/** The brand's rules with the day running from the first shift's start to the second shift's end. */
export const dayRules = (rules, slots) => (slots?.length === 2 ? { ...rules, officeStartTime: slots[0].startTime, officeEndTime: slots[1].endTime } : rules);

/** The period a login at `now` belongs to: the first one that has not ended yet (null after both). */
export const slotAt = (slots, ds, now) => slots.find((s) => instantOf(ds, s.endTime) > now) || null;

/** From when check-in for the second shift is open. */
export const secondShiftOpensAt = (slots, ds) =>
  new Date(Math.max(instantOf(ds, slots[0].endTime).getTime(), instantOf(ds, slots[1].startTime).getTime() - SECOND_SHIFT_EARLY_MINUTES * MIN));

/** Between the two shifts. */
export const inBreak = (slots, ds, time) => time >= instantOf(ds, slots[0].endTime) && time < instantOf(ds, slots[1].startTime);

/**
 * Late minutes (both shifts added) and how many of the two shifts were attended.
 * `spans` are [loginTime, logoutTime] pairs in milliseconds.
 */
export const splitDaySummary = (slots, ds, spans, graceMinutes = 0) => {
  let lateMinutes = 0;
  let attended = 0;
  for (const slot of slots) {
    const start = instantOf(ds, slot.startTime).getTime();
    const end = instantOf(ds, slot.endTime).getTime();
    const hits = spans.filter(([a, b]) => a < end && b > start);
    if (!hits.length) continue;
    attended += 1;
    const late = Math.floor((Math.min(...hits.map(([a]) => a)) - start) / MIN);
    if (late > graceMinutes) lateMinutes += late;
  }
  return { lateMinutes, attended };
};
