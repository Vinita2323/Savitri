/** Table layouts for the "days & hours worked" downloads. The PDF / Excel drawing is shared with the payroll reports. */

const SHORT_DATE = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
/** 'YYYY-MM-DD' -> '30 Nov 2026' */
export const dayLabel = (ds) => (ds ? SHORT_DATE.format(new Date(`${ds}T00:00:00Z`)) : '-');
const weekdayLabel = (ds) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${ds}T00:00:00Z`));
const timeLabel = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }) : '-');
export const hoursLabel = (minutes) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
const decimalHours = (minutes) => Math.round((minutes / 60) * 100) / 100;
export const periodLabel = (from, to) => (from ? `${dayLabel(from)} to ${dayLabel(to)}` : `Till ${dayLabel(to)}`);

const col = (key, label, weight, type = 'text') => ({ key, label, weight, type });
// Excel also gets the hours as a number, so they can be added up in the sheet.
const hourColumns = (format) => [col('hours', 'Total hours', 1.1), ...(format === 'xlsx' ? [col('hoursDecimal', 'Hours (decimal)', 1, 'int')] : [])];
const NOTE = 'Days worked = full + half days. Hours can be low for days with no check-out.';

/** One row per employee. `rows` are the rows of the work summary screen. */
export const summaryTable = ({ rows, from, to, scope, showBrand, search, format }) => {
  const sum = (k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
  return {
    title: 'Employee work summary',
    subtitle: [periodLabel(from, to), scope, search && `Search "${search}"`, `${rows.length} employee(s)`].filter(Boolean).join('  |  '),
    note: NOTE,
    columns: [
      col('code', 'Emp ID', 1.35), col('employeeName', 'Employee', 1.7), ...(showBrand ? [col('brand', 'Brand', 1.2)] : []), col('department', 'Department', 1.3),
      col('since', 'In system since', 1.15), col('daysWorked', 'Days worked', 0.95, 'int'), col('fullDays', 'Full days', 0.8, 'int'), col('halfDays', 'Half days', 0.8, 'int'),
      col('lateDays', 'Late days', 0.8, 'int'), ...hourColumns(format), col('missingCheckout', 'No check-out', 1, 'int'), col('lastWorked', 'Last worked', 1.1),
    ],
    rows: rows.map((r) => ({
      code: r.employee.employeeId, employeeName: r.employee.fullName, brand: r.employee.brandName || '', department: r.employee.department || '',
      since: dayLabel(r.since), daysWorked: r.daysWorked, fullDays: r.fullDays, halfDays: r.halfDays, lateDays: r.lateDays,
      hours: hoursLabel(r.workedMinutes), hoursDecimal: decimalHours(r.workedMinutes), missingCheckout: r.missingCheckout, lastWorked: dayLabel(r.lastWorked),
    })),
    totals: {
      daysWorked: sum('daysWorked'), fullDays: sum('fullDays'), halfDays: sum('halfDays'), lateDays: sum('lateDays'),
      hours: hoursLabel(sum('workedMinutes')), hoursDecimal: decimalHours(sum('workedMinutes')), missingCheckout: sum('missingCheckout'),
    },
  };
};

/** One row per date an employee worked, oldest first. */
export const employeeTable = ({ employee, days, summary, from, to, format }) => ({
  title: 'Employee work report',
  subtitle: [`${employee.fullName} (${employee.employeeId})`, employee.department, periodLabel(from, to), `Days worked ${summary.daysWorked} (full ${summary.fullDays}, half ${summary.halfDays}, late ${summary.lateDays})`].filter(Boolean).join('  |  '),
  note: NOTE,
  columns: [col('date', 'Date', 1.2), col('weekday', 'Day', 0.7), col('status', 'Status', 1), col('login', 'Login', 1), col('logout', 'Logout', 1), ...hourColumns(format)],
  rows: [...days].reverse().map((d) => ({
    date: dayLabel(d.date), weekday: weekdayLabel(d.date), status: d.status, login: timeLabel(d.checkIn), logout: timeLabel(d.checkOut),
    hours: d.workedMinutes ? hoursLabel(d.workedMinutes) : '-', hoursDecimal: decimalHours(d.workedMinutes),
  })),
  totals: { hours: hoursLabel(summary.workedMinutes), hoursDecimal: decimalHours(summary.workedMinutes) },
});
