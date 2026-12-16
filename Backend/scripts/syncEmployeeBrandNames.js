/**
 * One-time fix: employees and tasks keep a copy of their brand's name (brandName).
 * Brands renamed after employees joined left old names behind. This sets brandName to
 * the brand's current name. Nothing else is written (no brandId, attendance, salary or task data).
 *
 *   node scripts/syncEmployeeBrandNames.js           # dry run: shows what would change, writes a backup
 *   node scripts/syncEmployeeBrandNames.js --apply   # writes a backup, then applies
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import Brand from '../src/models/Brand.model.js';
import Employee from '../src/models/Employee.model.js';
import EmployeeTask from '../src/models/EmployeeTask.model.js';
import { syncBrandNameCopies } from '../src/services/brandNameSync.js';

const apply = process.argv.includes('--apply');

await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
try {
  const brands = await Brand.find({}).select('brandId name').lean();
  const plan = [];
  for (const b of brands) {
    if (!b.brandId || !b.name) continue;
    const filter = { brandId: b.brandId, brandName: { $ne: b.name } };
    const [emps, tasks] = await Promise.all([
      Employee.find(filter).select('_id employeeId fullName brandId brandName').lean(),
      EmployeeTask.find(filter).select('_id brandId brandName').lean(),
    ]);
    if (emps.length || tasks.length) plan.push({ brandId: b.brandId, name: b.name, emps, tasks });
  }

  // brandIds on employees/tasks with no Brand record are reported, never touched
  const known = new Set(brands.map((b) => b.brandId));
  const orphan = [...new Set([...(await Employee.distinct('brandId')), ...(await EmployeeTask.distinct('brandId'))])].filter((id) => !known.has(id));

  const dir = path.resolve('backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `brandName-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ createdAt: new Date(), plan }, null, 2));
  console.log(`Backup of current brandName values: ${file}`);

  for (const p of plan) {
    const old = [...new Set([...p.emps, ...p.tasks].map((x) => x.brandName))];
    console.log(`${p.brandId} -> "${p.name}": ${p.emps.length} employee(s), ${p.tasks.length} task(s); old names ${JSON.stringify(old)}`);
    for (const e of p.emps) console.log(`   employee ${e.employeeId || e._id} ${e.fullName}: "${e.brandName}"`);
  }
  if (orphan.length) console.log(`Not touched (no Brand record): ${orphan.join(', ')}`);
  if (!plan.length) console.log('Nothing to change.');

  if (apply) {
    for (const p of plan) {
      const r = await syncBrandNameCopies(p.brandId, p.name);
      console.log(`Applied ${p.brandId}: ${r.employees} employee(s), ${r.tasks} task(s)`);
    }
  } else {
    console.log('Dry run only. Re-run with --apply to write.');
  }
} finally {
  await mongoose.disconnect();
}
