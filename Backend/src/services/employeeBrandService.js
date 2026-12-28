import Admin from '../models/Admin.model.js';
import Attendance from '../models/Attendance.model.js';
import Brand from '../models/Brand.model.js';
import Employee from '../models/Employee.model.js';
import EmployeeDepartment from '../models/EmployeeDepartment.model.js';
import EmployeeNotification from '../models/EmployeeNotification.model.js';
import EmployeeSalary from '../models/EmployeeSalary.model.js';
import EmployeeSelfie from '../models/EmployeeSelfie.model.js';
import EmployeeSelfieAlert from '../models/EmployeeSelfieAlert.model.js';
import EmployeeTask from '../models/EmployeeTask.model.js';
import EmployeeTaskSubmission from '../models/EmployeeTaskSubmission.model.js';
import LeaveRequest from '../models/LeaveRequest.model.js';
import OvertimePermission from '../models/OvertimePermission.model.js';
import Payroll from '../models/Payroll.model.js';
import SalaryAdjustment from '../models/SalaryAdjustment.model.js';
import SalaryPayment from '../models/SalaryPayment.model.js';
import SalaryStructureHistory from '../models/SalaryStructureHistory.model.js';
import { adminCoversBrand } from '../utils/adminAccess.js';
import { withTxn } from './payrollSalary.js';

export class BrandChangeError extends Error {
  constructor(status, message, code, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// Everything that belongs to one employee and stores the brand. Tasks and payroll are handled separately below; the
// activity log keeps the brand an action really happened in.
const OWNED = [
  ['attendance', Attendance], ['leaves', LeaveRequest], ['selfies', EmployeeSelfie], ['selfieAlerts', EmployeeSelfieAlert], ['notifications', EmployeeNotification],
  ['salarySetup', EmployeeSalary], ['salaryHistory', SalaryStructureHistory], ['salaryAdjustments', SalaryAdjustment],
];
const CLOSED_TASK = ['Completed', 'Rejected'];

/** What a change would do, and what stands in its way. Writes nothing. */
export const previewBrandChange = async (emp, toBrandId, session = null) => {
  const brand = await Brand.findOne({ brandId: String(toBrandId || '') }).select('brandId name status').session(session).lean();
  if (!brand) throw new BrandChangeError(400, 'Choose a valid brand.', 'BAD_BRAND');
  if (brand.status && brand.status !== 'Active') throw new BrandChangeError(400, 'This brand is not active.', 'BAD_BRAND');
  if (brand.brandId === emp.brandId) throw new BrandChangeError(409, 'The employee is already in this brand.', 'SAME_BRAND');

  const blockers = [];
  const payrolls = await Payroll.find({ employee: emp._id, status: { $ne: 'CANCELLED' } }).select('payrollCode status').session(session).lean();
  const final = payrolls.filter((p) => ['APPROVED', 'PARTIALLY_PAID', 'PAID'].includes(p.status));
  const draft = payrolls.filter((p) => !final.includes(p));
  const paid = await SalaryPayment.countDocuments({ employee: emp._id, status: 'RECORDED' }).session(session);
  if (final.length || paid) blockers.push({ code: 'SALARY_FINAL', message: `Salary has already been approved or paid in this brand${final.length ? ` (${final.map((p) => p.payrollCode).join(', ')})` : ''}. It stays with this brand, so the employee cannot be moved.` });
  if (draft.length) blockers.push({ code: 'SALARY_DRAFT', message: `Cancel the unfinished payroll first (${draft.map((p) => p.payrollCode).join(', ')}).` });

  const tasks = await EmployeeTask.find({ 'assignedEmployees.employee': emp._id, brandId: emp.brandId }).select('taskId status assignedEmployees').session(session).lean();
  const sole = tasks.filter((t) => t.assignedEmployees.length === 1);
  const sharedOpen = tasks.filter((t) => t.assignedEmployees.length > 1 && !CLOSED_TASK.includes(t.status));
  if (sharedOpen.length) blockers.push({ code: 'SHARED_TASKS', message: `Finish these tasks, or take the employee off them, first. They are shared with others: ${sharedOpen.map((t) => t.taskId).join(', ')}.` });

  const counts = {};
  for (const [name, M] of OWNED) {
    // one after the other: a transaction session allows no parallel queries
    // eslint-disable-next-line no-await-in-loop
    counts[name] = await M.countDocuments({ employee: emp._id, brandId: { $ne: brand.brandId } }).session(session);
  }
  counts.tasks = sole.length;

  const notes = [];
  const departments = await EmployeeDepartment.find({ brandId: { $in: [brand.brandId, 'ALL'] } }).select('name').session(session).lean();
  if (departments.length && !departments.some((d) => d.name === emp.department)) notes.push(`The department "${emp.department}" does not exist in ${brand.name}. Change it after moving.`);
  if (emp.storeId || emp.storeName) notes.push('The store is cleared.');
  const admin = emp.assignedAdmin?.id ? await Admin.findById(emp.assignedAdmin.id).select('role authorizedBrands brandAccess adminType status').session(session).lean() : null;
  const keepAdmin = Boolean(admin && adminCoversBrand(admin, brand.brandId));
  if (emp.assignedAdmin?.id && !keepAdmin) notes.push('The assigned admin does not manage the new brand and is cleared.');
  const manager = emp.reportingManager?.id ? await Employee.findById(emp.reportingManager.id).select('brandId').session(session).lean() : null;
  const keepManager = Boolean(manager && manager.brandId === brand.brandId);
  if (emp.reportingManager?.id && !keepManager) notes.push('The reporting manager is in another brand and is cleared.');
  if (counts.attendance) notes.push('Existing attendance keeps its recorded status and hours; the new brand\'s timings apply from now on.');

  return { from: { brandId: emp.brandId, name: emp.brandName }, to: { brandId: brand.brandId, name: brand.name }, blockers, counts, notes, sole: sole.map((t) => t._id), keepAdmin, keepManager };
};

/** Moves the employee and everything that belongs to them, all or nothing. */
export const changeEmployeeBrand = async (employeeId, toBrandId) =>
  withTxn(async (session) => {
    const emp = await Employee.findById(employeeId).session(session);
    if (!emp) throw new BrandChangeError(404, 'Employee not found.', 'NOT_FOUND');
    // checked again inside the transaction: something may have happened since the preview
    const plan = await previewBrandChange(emp, toBrandId, session);
    if (plan.blockers.length) throw new BrandChangeError(409, plan.blockers.map((b) => b.message).join(' '), 'BLOCKED', { blockers: plan.blockers });
    const to = plan.to.brandId;
    const opt = { session };

    emp.brandId = to;
    emp.brandName = plan.to.name;
    emp.storeId = '';
    emp.storeName = '';
    if (!plan.keepAdmin) emp.set('assignedAdmin', { id: null, name: '' });
    if (!plan.keepManager) emp.set('reportingManager', { id: null, name: '', designation: '' });
    await emp.save(opt);

    /* eslint-disable no-await-in-loop */
    for (const [, M] of OWNED) await M.updateMany({ employee: emp._id }, { $set: { brandId: to } }, opt);
    /* eslint-enable no-await-in-loop */
    if (plan.sole.length) {
      await EmployeeTask.updateMany({ _id: { $in: plan.sole } }, { $set: { brandId: to, brandName: plan.to.name } }, opt);
      await EmployeeTaskSubmission.updateMany({ employee: emp._id, task: { $in: plan.sole } }, { $set: { brandId: to } }, opt);
    }
    // permissions were given by the old brand
    await OvertimePermission.updateMany({ employee: emp._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, opt);
    return { employee: emp, plan };
  });

/**
 * Assign multiple brands to one employee (keeping primary brandId intact unless changed safely).
 * Adding/removing extra brands never touches attendance/salary/payroll on the primary brand.
 */
export const updateEmployeeBrands = async (employeeId, { brandIds = [], primaryBrandId } = {}) => {
  const emp = await Employee.findById(employeeId);
  if (!emp) throw new BrandChangeError(404, 'Employee not found.', 'NOT_FOUND');

  const requested = [...new Set((Array.isArray(brandIds) ? brandIds : []).map((x) => String(x || '').trim()).filter(Boolean))];
  const nextPrimary = String(primaryBrandId || emp.brandId || '').trim();
  if (!nextPrimary) throw new BrandChangeError(400, 'Choose a primary brand.', 'BAD_BRAND');
  if (!requested.includes(nextPrimary)) requested.unshift(nextPrimary);

  const validBrands = await Brand.find({ brandId: { $in: requested }, status: 'Active' }).select('brandId name').lean();
  const nameById = new Map(validBrands.map((b) => [b.brandId, b.name]));
  const missing = requested.filter((id) => !nameById.has(id));
  if (missing.length) {
    throw new BrandChangeError(400, `One or more selected brands are invalid or inactive: ${missing.join(', ')}`, 'BAD_BRAND');
  }

  // Changing the primary brand follows the existing safety check when finalized payroll exists.
  if (nextPrimary !== emp.brandId) {
    const finalPayroll = await Payroll.countDocuments({
      employee: emp._id,
      brandId: emp.brandId,
      status: { $in: ['APPROVED', 'PARTIALLY_PAID', 'PAID'] },
    });
    if (finalPayroll > 0) {
      throw new BrandChangeError(
        409,
        'Cannot change the primary brand because finalized payroll exists under it. You can still add or remove extra brands.',
        'PRIMARY_LOCKED'
      );
    }
  }

  const prevIds = new Set([emp.brandId, ...(emp.brandIds || [])].filter(Boolean));
  const removed = [...prevIds].filter((id) => !requested.includes(id));
  if (removed.length) {
    const openTasks = await EmployeeTask.find({
      brandId: { $in: removed },
      'assignedEmployees.employee': emp._id,
      status: { $nin: CLOSED_TASK },
    }).select('taskId brandName').lean();
    if (openTasks.length) {
      throw new BrandChangeError(
        409,
        `Cannot remove brand(s) with open tasks assigned to this employee: ${openTasks.map((t) => `${t.taskId} (${t.brandName || 'brand'})`).join(', ')}.`,
        'OPEN_TASKS'
      );
    }
  }

  emp.brandId = nextPrimary;
  emp.brandName = nameById.get(nextPrimary) || emp.brandName || nextPrimary;
  emp.brandIds = requested;
  emp.brands = requested.map((id) => ({ brandId: id, brandName: nameById.get(id) || id }));
  await emp.save();

  return { employee: emp, added: requested.filter((id) => !prevIds.has(id)), removed };
};
