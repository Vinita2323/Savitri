import mongoose from 'mongoose';

export const SALARY_TYPES = ['MONTHLY', 'WEEKLY', 'DAILY', 'HOURLY'];
export const PAYMENT_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'];
export const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'UPI', 'OTHER'];
export const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Unpaid Leave', 'Maternity/Paternity', 'Compensatory Off'];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const ALLOWANCE_BASES = ['MONTHLY', 'PER_DAY'];
const allowanceSchema = new mongoose.Schema(
  {
    code: { type: String, required: true }, // HRA, DA (duty allowance), TA, CONVEYANCE, MEDICAL, SPECIAL, OTHER
    label: { type: String, default: '', trim: true },
    amountPaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    basis: { type: String, enum: ALLOWANCE_BASES, default: 'MONTHLY' }, // MONTHLY: a month's amount; PER_DAY: for each day worked
  },
  { _id: false }
);

/** The fields that describe ONE salary structure (shared by the current structure and its history snapshots). All money is integer paise. */
export const salaryStructureFields = {
  salaryType: { type: String, enum: SALARY_TYPES, required: true },
  baseAmountPaise: { type: Number, required: true, min: 0, validate: Number.isInteger }, // per month / week / day / hour, depending on salaryType
  paymentFrequency: { type: String, enum: PAYMENT_FREQUENCIES, required: true },
  customPeriodDays: { type: Number, default: 0, min: 0, max: 92 }, // paymentFrequency CUSTOM
  paymentDay: { type: String, default: '' }, // MONTHLY: day of month ("1".."28" or "LAST"); WEEKLY: weekday name; others unused
  effectiveFrom: { type: String, required: true }, // YYYY-MM-DD (IST)
  effectiveTo: { type: String, default: null }, // YYYY-MM-DD, null = open ended
  workingDaysPerWeek: { type: Number, default: 6, min: 1, max: 7 },
  weeklyOffDays: { type: [String], default: ['Sunday'] },
  workingMinutesPerDay: { type: Number, default: 480, min: 60, max: 1440 },
  monthlyBasis: { type: String, enum: ['CALENDAR_DAYS', 'WORKING_DAYS'], default: 'CALENDAR_DAYS' }, // MONTHLY: how a day's value is derived
  weeklyMode: { type: String, enum: ['FIXED_WEEKLY', 'DAILY_RATE'], default: 'FIXED_WEEKLY' }, // WEEKLY only
  overtimeEnabled: { type: Boolean, default: false },
  overtimeRateType: { type: String, enum: ['MULTIPLIER', 'FIXED_PER_HOUR'], default: 'MULTIPLIER' },
  overtimeMultiplierX100: { type: Number, default: 150, min: 100, max: 1000 }, // 150 = 1.5x
  overtimeFixedPerHourPaise: { type: Number, default: 0, min: 0 },
  lateDeductionEnabled: { type: Boolean, default: false },
  lateAllowedPerPeriod: { type: Number, default: 3, min: 0, max: 31 }, // free late arrivals per payroll period
  lateDeductionPercent: { type: Number, default: 25, min: 1, max: 100 }, // % of one day's pay per extra late
  halfDayDeductionEnabled: { type: Boolean, default: true },
  unpaidLeaveDeductionEnabled: { type: Boolean, default: true },
  absentDeductionEnabled: { type: Boolean, default: true },
  paidLeaveTypes: { type: [String], default: ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Maternity/Paternity', 'Compensatory Off'] },
  paidWeeklyOffs: { type: Boolean, default: false }, // DAILY / HOURLY: pay weekly off days
  paidHolidays: { type: Boolean, default: false }, // DAILY / HOURLY: pay public holidays
  paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'BANK_TRANSFER' },
  bank: {
    accountHolder: { type: String, default: '', trim: true },
    accountNumber: { type: String, default: '', trim: true },
    ifsc: { type: String, default: '', trim: true, uppercase: true },
    bankName: { type: String, default: '', trim: true },
  },
  upiId: { type: String, default: '', trim: true },

  // Salary components (all optional: a structure without them is calculated exactly as before)
  allowances: { type: [allowanceSchema], default: [] },
  pfEnabled: { type: Boolean, default: false },
  pfRateX100: { type: Number, default: 1200, min: 0, max: 10000 }, // 1200 = 12.00 %
  pfWageCapPaise: { type: Number, default: 0, min: 0 }, // 0 = no cap on the Basic that PF is worked out on
  employerPfRateX100: { type: Number, default: 1200, min: 0, max: 10000 },
  esiEnabled: { type: Boolean, default: false },
  esiRateX100: { type: Number, default: 75, min: 0, max: 10000 }, // 0.75 %
  esiWageCeilingPaise: { type: Number, default: 0, min: 0 }, // 0 = ESI always applies; otherwise only when the earnings are within this
  employerEsiRateX100: { type: Number, default: 325, min: 0, max: 10000 },
  professionalTaxPaise: { type: Number, default: 0, min: 0, validate: Number.isInteger }, // fixed, per payroll
  tdsPaise: { type: Number, default: 0, min: 0, validate: Number.isInteger }, // fixed, per payroll
  showCtc: { type: Boolean, default: false }, // show the employer's contributions and CTC to the employee
  statutoryIds: {
    pan: { type: String, default: '', trim: true, uppercase: true },
    uan: { type: String, default: '', trim: true },
    pfNumber: { type: String, default: '', trim: true },
    esiNumber: { type: String, default: '', trim: true },
  },
};

export const actorSchema = new mongoose.Schema(
  { id: { type: mongoose.Schema.Types.ObjectId, default: null }, name: { type: String, default: '' }, role: { type: String, default: '' } },
  { _id: false }
);
