/**
 * When a working day ends, as pure functions (no database). Everything is India time (+05:30, no daylight saving).
 *
 * The rule "automatic check-out + verified late work" applies to a brand from `autoCheckoutFrom` on:
 *   REGULAR session  -> ends at the brand's closing time at the latest
 *   OVERTIME session -> started with a selfie and location; ends at its own `limitAt` at the latest
 */
const MIN = 60_000;
export const EARLY_OPEN_MINUTES = 4 * 60; // regular work can be recorded from this long before opening time
export const DEFAULT_OVERTIME_MINUTES = 240;

const at = (ds, hhmm, fallback) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '')) || /^(\d{1,2}):(\d{2})$/.exec(fallback);
  return new Date(`${ds}T${m[1].padStart(2, '0')}:${m[2]}:00+05:30`);
};

export const endOfDay = (ds) => new Date(`${ds}T23:59:59.999+05:30`);
export const openingAt = (rules, ds) => at(ds, rules.officeStartTime, '09:30');
export const closingAt = (rules, ds) => {
  const start = openingAt(rules, ds);
  const end = at(ds, rules.officeEndTime, '18:30');
  const close = end > start ? end : new Date(start.getTime() + 9 * 60 * MIN);
  return close < endOfDay(ds) ? close : endOfDay(ds);
};

export const ruleActive = (rules, ds) => Boolean(rules?.autoCheckoutEnabled && rules.autoCheckoutFrom && ds >= rules.autoCheckoutFrom);

/** The latest moment a session may run to, or null when nothing limits it. */
export const sessionLimit = (session, rules, ds) => {
  // late work and split-shift sessions carry their own end
  if (session.limitAt) return new Date(session.limitAt);
  if (session.kind === 'OVERTIME') return null;
  if (!ruleActive(rules, ds)) return null;
  return new Date(Math.max(closingAt(rules, ds).getTime(), new Date(session.loginAt).getTime()));
};

/** Ends the open sessions whose limit has passed, exactly at that limit. Changes `att`; returns the sessions it ended. */
export const capSessions = (att, rules, now = new Date()) => {
  const ended = [];
  for (const s of att.sessions || []) {
    if (s.logoutAt) continue;
    const limit = sessionLimit(s, rules, att.dateString);
    if (!limit || limit > now) continue;
    s.logoutAt = limit;
    s.autoClosed = true;
    ended.push(s);
  }
  return ended;
};

/** Minutes of late work already used today: overtime after closing time (work on a day off before closing is not "late"). */
export const lateMinutesUsed = (sessions, rules, ds, now = new Date()) => {
  const close = closingAt(rules, ds).getTime();
  return (sessions || []).filter((s) => s.kind === 'OVERTIME' && s.loginAt).reduce((t, s) => {
    const from = Math.max(close, new Date(s.loginAt).getTime());
    const to = new Date(s.logoutAt || now).getTime();
    return t + Math.max(0, to - from);
  }, 0) / MIN;
};

/** Distance in metres between two points on the earth. */
export const distanceMeters = (a, b) => {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))));
};
