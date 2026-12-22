/**
 * One-time fix: an order was filed under the product's seller TEXT (for example "Natural Agro Farm") instead of the real seller
 * record, so it never showed in that seller's panel. This finds those seller-orders and points them at the seller that owns the
 * product (Product.sellerId). Only SellerNotification and OrderFulfillment sellerId / sellerName are written; nothing else.
 *
 *   node scripts/repairMisroutedSellerOrders.js           # dry run: lists what would change, writes nothing
 *   node scripts/repairMisroutedSellerOrders.js --apply   # saves a backup file first, then applies
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import Seller from '../src/models/Seller.model.js';
import Product from '../src/models/Product.model.js';
import SellerNotification from '../src/models/SellerNotification.model.js';
import OrderFulfillment from '../src/models/OrderFulfillment.model.js';

const apply = process.argv.includes('--apply');
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && String(new mongoose.Types.ObjectId(String(v))) === String(v);

await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
try {
  const all = await SellerNotification.find({}).select('_id sellerId sellerName orderId order items.product').lean();
  const sellerIds = new Set((await Seller.find({}).select('_id').lean()).map((s) => String(s._id)));
  const suspects = all.filter((n) => !isId(n.sellerId) || !sellerIds.has(String(n.sellerId)));
  const productIds = [...new Set(suspects.flatMap((n) => (n.items || []).map((i) => String(i.product || ''))).filter(isId))];
  const products = new Map((await Product.find({ _id: { $in: productIds } }).select('_id sellerId').lean()).map((p) => [String(p._id), p]));
  const sellers = new Map((await Seller.find({}).select('_id businessName ownerName').lean()).map((s) => [String(s._id), s]));

  const plan = []; const skipped = [];
  for (const n of suspects) {
    const owners = new Set((n.items || []).map((i) => String(products.get(String(i.product))?.sellerId || '')));
    if (owners.size !== 1 || ![...owners][0] || !sellers.has([...owners][0])) { skipped.push({ orderId: n.orderId, filedUnder: n.sellerId, reason: owners.size > 1 ? 'items belong to different sellers' : 'product has no seller record' }); continue; }
    const target = sellers.get([...owners][0]);
    plan.push({ notification: String(n._id), order: String(n.order), orderId: n.orderId, from: { sellerId: n.sellerId, sellerName: n.sellerName }, to: { sellerId: String(target._id), sellerName: target.businessName || target.ownerName || '' } });
  }

  console.log(`Seller orders checked: ${all.length}. Filed under an unknown seller: ${suspects.length}. Can be fixed: ${plan.length}. Left alone: ${skipped.length}.`);
  plan.forEach((p) => console.log(`  ${p.orderId}: "${p.from.sellerId}" -> ${p.to.sellerName} (${p.to.sellerId})`));
  skipped.forEach((s) => console.log(`  SKIP ${s.orderId} (filed under "${s.filedUnder}"): ${s.reason}`));

  if (!apply) console.log('\nDry run only. Run again with --apply to fix these.');
  else if (plan.length) {
    const file = path.join(process.cwd(), `misrouted-seller-orders-backup-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify(plan, null, 2));
    console.log(`\nBackup written: ${file}`);
    for (const p of plan) {
      await SellerNotification.updateOne({ _id: p.notification }, { $set: { sellerId: p.to.sellerId, sellerName: p.to.sellerName } });
      await OrderFulfillment.updateMany({ order: p.order, sellerId: p.from.sellerId }, { $set: { sellerId: p.to.sellerId, sellerName: p.to.sellerName } });
    }
    console.log(`Fixed ${plan.length} order(s).`);
  }
} finally {
  await mongoose.disconnect();
}
