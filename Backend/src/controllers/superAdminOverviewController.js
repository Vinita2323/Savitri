import Order from '../models/Order.model.js';
import User from '../models/User.model.js';
import Seller from '../models/Seller.model.js';
import Captain from '../models/Captain.model.js';
import Product from '../models/Product.model.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import DungPurchase from '../models/DungPurchase.model.js';
import Employee from '../models/Employee.model.js';
import EmployeeTask from '../models/EmployeeTask.model.js';
import Attendance from '../models/Attendance.model.js';
import Brand from '../models/Brand.model.js';
import { orderScopeFilter, sellerScopeFilter, captainScopeFilter } from '../middleware/scopeMiddleware.js';
import { istDateString } from '../services/employeeCore.js';

const DAY = 86400000;
const countBy = (rows) => Object.fromEntries(rows.map((r) => [String(r._id ?? 'Unknown'), r.n]));
const monthKey = (d) => d.toISOString().slice(0, 7);

/** GET /super-admin/dashboard/overview — everything the Super Admin dashboard draws, in one call (brand scoped). */
export const getDashboardOverview = async (req, res) => {
  try {
    const scope = req.scope || { isAll: true };
    const now = new Date();
    const from30 = new Date(now.getTime() - 29 * DAY); from30.setHours(0, 0, 0, 0);
    const from90 = new Date(now.getTime() - 89 * DAY); from90.setHours(0, 0, 0, 0);
    const from6m = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const today = istDateString();

    const [orderFilter, sellerFilter, captainFilter] = [await orderScopeFilter(scope), sellerScopeFilter(scope), captainScopeFilter(scope)];
    const sellerIds = scope.isAll ? null : (await Seller.find(sellerFilter).select('_id').lean()).map((s) => s._id);
    const productFilter = sellerIds ? { sellerId: { $in: sellerIds } } : {};
    const brandOnly = scope.isAll ? {} : { brandId: scope.brandId };

    const base = { ...orderFilter, createdAt: { $gte: from30 } };
    const live = { orderStatus: { $nin: ['Cancelled', 'Rejected'] } };

    const [
      daily, statusRows, payRows, sourceRows, topProducts, ordersTotal, todayAgg,
      sellerStatus, sellerOnline, captainStatus, captainOnline, usersTotal, usersNew,
      prodRows, lowStock, outOfStock,
      adminPur, sellerPur, dungPur, adminDue, sellerDue, dungDue,
      empTotal, attRows, taskRows, salesMonthly, empStatusRows, empDeptRows, empRecent, taskOverdue, refundMonthly,
    ] = await Promise.all([
      Order.aggregate([{ $match: { ...orderFilter, createdAt: { $gte: from90 }, ...live } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, orders: { $sum: 1 }, revenue: { $sum: '$grandTotal' } } }]),
      Order.aggregate([{ $match: base }, { $group: { _id: '$orderStatus', n: { $sum: 1 } } }]),
      Order.aggregate([{ $match: { ...base, ...live } }, { $group: { _id: '$paymentMethod', n: { $sum: 1 }, amount: { $sum: '$grandTotal' } } }]),
      Order.aggregate([{ $match: { ...base, ...live } }, { $group: { _id: '$orderSource', n: { $sum: 1 } } }]),
      Order.aggregate([{ $match: { ...base, ...live } }, { $unwind: '$items' }, { $group: { _id: '$items.name', qty: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } }, { $sort: { revenue: -1 } }, { $limit: 6 }]),
      Order.countDocuments(orderFilter),
      Order.aggregate([{ $match: { ...orderFilter, ...live, createdAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }, { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$grandTotal' } } }]),
      Seller.aggregate([{ $match: sellerFilter }, { $group: { _id: '$accountStatus', n: { $sum: 1 } } }]),
      Seller.countDocuments({ ...sellerFilter, isOnline: true }),
      Captain.aggregate([{ $match: captainFilter }, { $group: { _id: '$accountStatus', n: { $sum: 1 } } }]),
      Captain.countDocuments({ ...captainFilter, isOnline: true }),
      scope.isAll ? User.countDocuments({}) : null,
      scope.isAll ? User.countDocuments({ createdAt: { $gte: new Date(now.getTime() - 7 * DAY) } }) : null,
      Product.aggregate([{ $match: productFilter }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      Product.countDocuments({ ...productFilter, status: 'Published', stock: { $gt: 0, $lte: 10 } }),
      Product.countDocuments({ ...productFilter, status: 'Published', stock: { $lte: 0 } }),
      AdminPurchase.aggregate([{ $match: { ...brandOnly, status: 'RECORDED', purchaseDate: { $gte: from6m } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$purchaseDate' } }, v: { $sum: '$finalPaise' } } }]),
      SellerPurchase.aggregate([{ $match: { ...(sellerIds ? { sellerId: { $in: sellerIds } } : {}), status: 'RECORDED', purchaseDate: { $gte: from6m } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$purchaseDate' } }, v: { $sum: { $multiply: ['$totalAmount', 100] } } } }]),
      DungPurchase.aggregate([{ $match: { ...brandOnly, status: 'RECORDED', createdAt: { $gte: from6m } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, v: { $sum: '$amountPaise' } } }]),
      AdminPurchase.aggregate([{ $match: { ...brandOnly, status: 'RECORDED' } }, { $group: { _id: null, v: { $sum: { $max: [0, { $subtract: ['$finalPaise', '$paidPaise'] }] } } } }]),
      SellerPurchase.aggregate([{ $match: { ...(sellerIds ? { sellerId: { $in: sellerIds } } : {}), status: 'RECORDED' } }, { $group: { _id: null, v: { $sum: { $max: [0, { $subtract: [{ $round: [{ $multiply: ['$totalAmount', 100] }, 0] }, { $ifNull: ['$paidPaise', 0] }] }] } } } }]),
      DungPurchase.aggregate([{ $match: { ...brandOnly, status: 'RECORDED' } }, { $group: { _id: null, v: { $sum: { $ifNull: ['$balancePaise', 0] } } } }]),
      Employee.countDocuments({ ...brandOnly, employmentStatus: { $in: ['Active', 'On Leave'] } }),
      Attendance.aggregate([{ $match: { ...brandOnly, dateString: today } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      EmployeeTask.aggregate([{ $match: brandOnly }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      Order.aggregate([{ $match: { ...orderFilter, ...live, createdAt: { $gte: from6m } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Asia/Kolkata' } }, v: { $sum: '$grandTotal' } } }]),
      Employee.aggregate([{ $match: brandOnly }, { $group: { _id: '$employmentStatus', n: { $sum: 1 } } }]),
      Employee.aggregate([{ $match: { ...brandOnly, employmentStatus: { $in: ['Active', 'On Leave'] } } }, { $group: { _id: '$department', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
      Employee.find({ ...brandOnly, employmentStatus: { $in: ['Active', 'On Leave'] } }).sort({ joiningDate: -1, createdAt: -1 }).limit(8).select('fullName avatar designation department brandId brandName employeeId joiningDate employmentStatus').lean(),
      EmployeeTask.countDocuments({ ...brandOnly, status: { $nin: ['Completed', 'Rejected'] }, dueDate: { $lt: now } }),
      Order.aggregate([{ $match: { ...orderFilter, orderStatus: { $in: ['Refunded', 'RefundCompleted'] }, createdAt: { $gte: from6m } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Asia/Kolkata' } }, v: { $sum: '$grandTotal' } } }]),
    ]);
    const todayAtt = empRecent.length ? await Attendance.find({ employee: { $in: empRecent.map((e) => e._id) }, dateString: today }).select('employee status').lean() : [];
    const attOf = new Map(todayAtt.map((a) => [String(a.employee), a.status]));
    // the brand's current name; the copy saved on the employee is only a fallback
    const brandRows = empRecent.length ? await Brand.find({ brandId: { $in: empRecent.map((e) => e.brandId) } }).select('brandId name').lean() : [];
    const brandOf = new Map(brandRows.map((b) => [b.brandId, b.name]));

    // fill every day of the last 30 so the line has no gaps
    const byDay = new Map(daily.map((d) => [d._id, d]));
    const series = [];
    for (let i = 89; i >= 0; i -= 1) {
      const key = istDateString(new Date(now.getTime() - i * DAY));
      const d = byDay.get(key);
      series.push({ date: key, orders: d?.orders || 0, revenue: Math.round((d?.revenue || 0) * 100) / 100 });
    }
    const months = [];
    for (let i = 5; i >= 0; i -= 1) months.push(monthKey(new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1))));
    const m = (rows) => new Map(rows.map((r) => [r._id, Math.round(r.v || 0)]));
    const [am, sm, dm] = [m(adminPur), m(sellerPur), m(dungPur)];
    const sm2 = new Map(salesMonthly.map((r) => [r._id, Math.round(r.v || 0)]));
    const rm2 = new Map(refundMonthly.map((r) => [r._id, Math.round(r.v || 0)]));
    const purchasesByMonth = months.map((k) => ({ month: k, refunds: rm2.get(k) || 0, sales: sm2.get(k) || 0, admin: am.get(k) || 0, seller: sm.get(k) || 0, dung: dm.get(k) || 0 }));
    const t = todayAgg[0] || {};

    return res.json({
      success: true,
      generatedAt: now,
      sales: { series, ordersTotal, todayOrders: t.orders || 0, todayRevenue: Math.round((t.revenue || 0) * 100) / 100, orderStatus: countBy(statusRows), payment: payRows.map((r) => ({ method: r._id || 'Unknown', orders: r.n, amount: Math.round(r.amount || 0) })), source: countBy(sourceRows), topProducts: topProducts.map((p) => ({ name: p._id, qty: p.qty, revenue: Math.round(p.revenue || 0) })) },
      people: { sellers: { status: countBy(sellerStatus), online: sellerOnline }, captains: { status: countBy(captainStatus), online: captainOnline }, users: { total: usersTotal, newThisWeek: usersNew } },
      catalogue: { status: countBy(prodRows), lowStock, outOfStock },
      purchases: { byMonth: purchasesByMonth, duePaise: { admin: adminDue[0]?.v || 0, seller: sellerDue[0]?.v || 0, dung: dungDue[0]?.v || 0 } },
      team: { employees: empTotal, attendanceToday: countBy(attRows), tasks: countBy(taskRows), overdueTasks: taskOverdue, byStatus: countBy(empStatusRows), byDepartment: empDeptRows.map((d) => ({ department: d._id || 'Other', count: d.n })), recent: empRecent.map((e) => ({ id: e._id, name: e.fullName, avatar: e.avatar || '', designation: e.designation, department: e.department, brand: brandOf.get(e.brandId) || e.brandName || '', employeeId: e.employeeId, joiningDate: e.joiningDate, status: e.employmentStatus, today: attOf.get(String(e._id)) || 'Not marked' })) },
    });
  } catch (err) {
    console.error('[SuperAdmin] dashboard overview', err);
    return res.status(500).json({ success: false, message: 'Could not load the dashboard.' });
  }
};
