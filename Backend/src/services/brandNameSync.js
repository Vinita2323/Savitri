import Employee from '../models/Employee.model.js';
import EmployeeTask from '../models/EmployeeTask.model.js';

/**
 * Employees and tasks store a copy of their brand's name (brandName) for display.
 * When a brand is renamed, bring those copies in line. Only `brandName` is written;
 * brand assignment, attendance, salary and task data are untouched.
 */
export const syncBrandNameCopies = async (brandId, name) => {
  if (!brandId || !name) return { employees: 0, tasks: 0 };
  const filter = { brandId, brandName: { $ne: name } };
  const [e, t] = await Promise.all([
    Employee.updateMany(filter, { $set: { brandName: name } }, { timestamps: false }),
    EmployeeTask.updateMany(filter, { $set: { brandName: name } }, { timestamps: false }),
  ]);
  return { employees: e.modifiedCount || 0, tasks: t.modifiedCount || 0 };
};
