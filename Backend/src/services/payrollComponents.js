/**
 * Salary components on top of the attendance pay: allowances (HRA, Duty allowance, TA ...), optional statutory deductions
 * (PF, ESI, Professional Tax, TDS) and the employer's share (for the CTC view). Pure functions, integer paise only.
 *
 * Nothing here runs for a structure that has none of these set, so older payrolls are calculated exactly as before.
 *  - A MONTHLY allowance is paid in full and reduced in the same proportion as unpaid days reduce the salary.
 *  - A PER_DAY allowance is paid for each day actually worked (a half day counts as half).
 *  - PF is a percentage of the earned Basic (optionally capped); ESI of the earnings without overtime (optionally only
 *    when the earnings are within a ceiling). Professional Tax and TDS are fixed amounts per payroll.
 *  - The employer's PF and ESI are NOT deducted from the employee; they are only reported.
 */
import { mulDiv } from '../utils/payrollMoney.js';

export const ALLOWANCE_CODES = ['HRA', 'DA', 'TA', 'CONVEYANCE', 'MEDICAL', 'SPECIAL', 'OTHER'];
export const ALLOWANCE_LABEL = {
  HRA: 'House Rent Allowance (HRA)',
  DA: 'Duty Allowance (DA)',
  TA: 'Travel Allowance (TA)',
  CONVEYANCE: 'Conveyance Allowance',
  MEDICAL: 'Medical Allowance',
  SPECIAL: 'Special Allowance',
  OTHER: 'Other Allowance',
};
export const STATUTORY_LABEL = { PF: 'Provident Fund (PF)', ESI: 'ESI', PROFESSIONAL_TAX: 'Professional Tax', TDS: 'TDS (Income Tax)' };

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Allowance earning lines for one payroll. `summary` is the attendance engine's summary. */
export const calculateAllowances = ({ structure, summary }) => {
  const lines = [];
  const list = structure?.allowances || [];
  if (!list.length) return lines;
  const eligibleCenti = Math.max(0, Math.round(num(summary?.eligibleDays, 0) * 100));
  const paidCenti = Math.max(0, num(summary?.paidDayCenti, 0));
  const workedCenti = Math.max(0, Math.round(num(summary?.present, 0) * 100 + num(summary?.halfDay, 0) * 50));
  for (const a of list) {
    if (!a?.amountPaise) continue;
    let amount = 0;
    let quantity = 0;
    if (a.basis === 'PER_DAY') { amount = mulDiv(a.amountPaise, workedCenti, 100); quantity = workedCenti; }
    else if (eligibleCenti > 0) { amount = mulDiv(a.amountPaise, Math.min(paidCenti, eligibleCenti), eligibleCenti); quantity = paidCenti; }
    if (amount > 0) lines.push({ kind: 'EARNING', code: a.code, label: a.label || ALLOWANCE_LABEL[a.code] || 'Allowance', quantity, unit: 'DAY_CENTI', amountPaise: amount, source: 'SYSTEM' });
  }
  return lines;
};

const pfWage = (basicPaise, capPaise) => (capPaise > 0 ? Math.min(basicPaise, capPaise) : basicPaise);
const esiApplies = (grossPaise, ceilingPaise) => !(ceilingPaise > 0 && grossPaise > ceilingPaise);
const pct = (paise, rateX100) => (rateX100 > 0 && paise > 0 ? mulDiv(paise, rateX100, 10000) : 0);

/** Statutory deduction lines from the earning lines built so far, plus the employer's share (reported only). */
export const calculateStatutory = ({ structure: s, lines }) => {
  const out = [];
  const employer = { pfPaise: 0, esiPaise: 0 };
  if (!s) return { lines: out, employer };
  const earn = lines.filter((l) => l.kind === 'EARNING');
  const basic = earn.filter((l) => l.code === 'BASIC').reduce((t, l) => t + l.amountPaise, 0);
  const gross = earn.reduce((t, l) => t + l.amountPaise, 0);
  const esiWage = earn.filter((l) => l.code !== 'OVERTIME').reduce((t, l) => t + l.amountPaise, 0);

  if (s.pfEnabled) {
    const wage = pfWage(basic, num(s.pfWageCapPaise, 0));
    const pf = pct(wage, num(s.pfRateX100, 1200));
    if (pf > 0) out.push({ kind: 'DEDUCTION', code: 'PF', label: `${STATUTORY_LABEL.PF} @ ${num(s.pfRateX100, 1200) / 100}%`, quantity: 1, unit: 'COUNT', amountPaise: pf, source: 'SYSTEM' });
    employer.pfPaise = pct(wage, num(s.employerPfRateX100, 1200));
  }
  if (s.esiEnabled && esiApplies(esiWage, num(s.esiWageCeilingPaise, 0))) {
    const esi = pct(esiWage, num(s.esiRateX100, 75));
    if (esi > 0) out.push({ kind: 'DEDUCTION', code: 'ESI', label: `${STATUTORY_LABEL.ESI} @ ${num(s.esiRateX100, 75) / 100}%`, quantity: 1, unit: 'COUNT', amountPaise: esi, source: 'SYSTEM' });
    employer.esiPaise = pct(esiWage, num(s.employerEsiRateX100, 325));
  }
  if (gross > 0 && s.professionalTaxPaise > 0) out.push({ kind: 'DEDUCTION', code: 'PROFESSIONAL_TAX', label: STATUTORY_LABEL.PROFESSIONAL_TAX, quantity: 1, unit: 'COUNT', amountPaise: s.professionalTaxPaise, source: 'SYSTEM' });
  if (gross > 0 && s.tdsPaise > 0) out.push({ kind: 'DEDUCTION', code: 'TDS', label: STATUTORY_LABEL.TDS, quantity: 1, unit: 'COUNT', amountPaise: s.tdsPaise, source: 'SYSTEM' });
  return { lines: out, employer };
};

/**
 * What a full month looks like with this structure (no absences): the same rules as above applied to the fixed amounts.
 * MONTHLY salary type only. PER_DAY allowances are estimated for the usual number of working days in a month.
 */
export const monthlyBreakup = (s) => {
  if (!s || s.salaryType !== 'MONTHLY') return null;
  const base = s.baseAmountPaise || 0;
  const days = Math.round(((s.workingDaysPerWeek || 6) * 52) / 12);
  const earnings = [{ code: 'BASIC', label: 'Basic salary', amountPaise: base }];
  let estimated = false;
  for (const a of s.allowances || []) {
    if (!a?.amountPaise) continue;
    const perDay = a.basis === 'PER_DAY';
    if (perDay) estimated = true;
    earnings.push({ code: a.code, label: a.label || ALLOWANCE_LABEL[a.code] || 'Allowance', amountPaise: perDay ? a.amountPaise * days : a.amountPaise, perDay, rateLabel: perDay ? `${days} days` : '' });
  }
  const lines = earnings.map((e) => ({ kind: 'EARNING', ...e }));
  const gross = earnings.reduce((t, e) => t + e.amountPaise, 0);
  const stat = calculateStatutory({ structure: s, lines });
  const deductions = stat.lines.map((l) => ({ code: l.code, label: l.label, amountPaise: l.amountPaise }));
  const totalDeductions = deductions.reduce((t, d) => t + d.amountPaise, 0);
  return {
    earnings, deductions, grossPaise: gross, deductionsPaise: totalDeductions, netPaise: Math.max(0, gross - totalDeductions), estimated,
    employer: stat.employer, ctcPaise: gross + stat.employer.pfPaise + stat.employer.esiPaise,
  };
};
