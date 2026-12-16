import React, { useEffect, useState } from 'react';

// 12-hour time picker with an explicit AM/PM choice, independent of the browser's
// 24-hour setting. Takes and returns 24-hour "HH:mm" (or '' when empty), the format the API expects.
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

const split = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
  if (!m) return null;
  const h = Number(m[1]);
  return { hour: String(h % 12 || 12), minute: m[2], period: h >= 12 ? 'PM' : 'AM' };
};

const selectCls =
  'min-w-0 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500';

export const TimeInput12h = ({ value, onChange, defaultPeriod = 'AM', 'aria-label': ariaLabel }) => {
  const [parts, setParts] = useState(() => split(value) || { hour: '', minute: '00', period: defaultPeriod });

  // follow outside changes (e.g. the form being reset)
  useEffect(() => {
    const p = split(value);
    if (p) setParts(p);
    else if (!value) setParts((cur) => (cur.hour ? { hour: '', minute: '00', period: defaultPeriod } : cur));
  }, [value, defaultPeriod]);

  const update = (patch) => {
    const next = { ...parts, ...patch };
    setParts(next);
    if (!next.hour) return onChange('');
    const h = (Number(next.hour) % 12) + (next.period === 'PM' ? 12 : 0);
    onChange(`${String(h).padStart(2, '0')}:${next.minute}`);
  };

  return (
    <div className="flex items-center gap-1" role="group" aria-label={ariaLabel}>
      <select className={`${selectCls} flex-1`} value={parts.hour} onChange={(e) => update({ hour: e.target.value })} aria-label="Hour">
        <option value="">--</option>
        {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      <span className="text-slate-400">:</span>
      <select className={`${selectCls} flex-1`} value={parts.minute} onChange={(e) => update({ minute: e.target.value })} aria-label="Minute" disabled={!parts.hour}>
        {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <select className={`${selectCls} font-semibold`} value={parts.period} onChange={(e) => update({ period: e.target.value })} aria-label="AM or PM">
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
};

// true when "HH:mm" on the given IST date (YYYY-MM-DD) is later than now
export const isFutureIstTime = (date, hhmm) => {
  if (!date || !/^\d{2}:\d{2}$/.test(String(hhmm || ''))) return false;
  const t = new Date(`${date}T${hhmm}:00+05:30`).getTime();
  return !Number.isNaN(t) && t > Date.now() + 60000;
};
