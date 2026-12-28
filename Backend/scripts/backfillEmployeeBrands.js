import 'dotenv/config';
import mongoose from 'mongoose';
import Brand from '../src/models/Brand.model.js';
import Employee from '../src/models/Employee.model.js';

/**
 * Idempotent backfill: ensures every Employee has `brandIds` and `brands`
 * populated with at least their primary `brandId` and current Brand name.
 *
 * Run: node scripts/backfillEmployeeBrands.js
 */
const run = async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);

  const brandList = await Brand.find().select('brandId name').lean();
  const nameById = new Map(brandList.map((b) => [b.brandId, b.name]));

  const employees = await Employee.find().lean();
  let updated = 0;

  for (const emp of employees) {
    const primaryId = String(emp.brandId || '').trim();
    if (!primaryId) continue;

    const existingIds = new Set([primaryId, ...(emp.brandIds || []).map((x) => String(x || '').trim()).filter(Boolean)]);
    const brandIds = [...existingIds];
    const existingNames = new Map((emp.brands || []).map((b) => [String(b?.brandId || '').trim(), String(b?.brandName || '').trim()]));
    const brands = brandIds.map((id) => ({
      brandId: id,
      brandName: nameById.get(id) || existingNames.get(id) || (id === primaryId ? emp.brandName : '') || id,
    }));

    const needsUpdate =
      !Array.isArray(emp.brandIds) ||
      emp.brandIds.length !== brandIds.length ||
      brandIds.some((id) => !emp.brandIds.includes(id)) ||
      !Array.isArray(emp.brands) ||
      emp.brands.length !== brands.length;

    if (needsUpdate) {
      await Employee.updateOne({ _id: emp._id }, { $set: { brandIds, brands } });
      updated += 1;
    }
  }

  console.log(`[backfillEmployeeBrands] Scanned ${employees.length} employees, updated ${updated}.`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('[backfillEmployeeBrands] Failed:', err);
  process.exit(1);
});
