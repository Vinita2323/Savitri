import mongoose from 'mongoose';
import Seller from '../models/Seller.model.js';
import Brand from '../models/Brand.model.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import DungPurchase from '../models/DungPurchase.model.js';
import Captain from '../models/Captain.model.js';
import Order from '../models/Order.model.js';
import User from '../models/User.model.js';
import Product from '../models/Product.model.js';
import Category from '../models/Category.model.js';
import TransportBooking from '../models/TransportBooking.model.js';
import CaptainNotification from '../models/CaptainNotification.model.js';
import Referral from '../models/Referral.model.js';
import ReferralSettings from '../models/ReferralSettings.model.js';
import CaptainCashSettlement from '../models/CaptainCashSettlement.model.js';
import CodCashCollection from '../models/CodCashCollection.model.js';
import PlatformLedger from '../models/PlatformLedger.model.js';
import {
  sellerScopeFilter,
  sellerInScope,
  getScopedSellerIds,
  orderScopeFilter,
  orderInScope,
  captainScopeFilter,
  captainInScope,
  getScopedUserIds,
  canAccessAllBrands,
  findBrandByParam,
} from '../middleware/scopeMiddleware.js';

// Combine a scope filter with a query ({} filter = consolidated scope = no restriction).
const withScope = (f, q) => (f && Object.keys(f).length ? { $and: [f, q] } : q);
import { processReferralReward } from './referralController.js';
import { invalidateUserOrdersCache, processSellerSettlement } from './orderController.js';
import SellerNotification from '../models/SellerNotification.model.js';
import { invalidateProductsCache } from './productController.js';
import {
  mapOrderEventToNotificationType,
  notifyUserOrderEvent,
} from '../utils/userNotificationHelper.js';

// ==========================================
// ADMIN DASHBOARD LIVE AGGREGATIONS
// ==========================================
export const getDashboardStats = async (req, res, next) => {
  try {
    const scope = req.scope || { isAll: true };
    const sellerF = sellerScopeFilter(scope);
    const orderF = await orderScopeFilter(scope);
    const captainF = captainScopeFilter(scope);
    const scopedSellerIds = await getScopedSellerIds(scope);
    const productF = scope.isAll ? {} : { sellerId: { $in: scopedSellerIds || [] } };
    const scopedUserIds = await getScopedUserIds(scope);
    const userF = scopedUserIds === null ? {} : { _id: { $in: scopedUserIds } };
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    // Current & previous month bounds (IST) for brand-wise "Purchases this month"
    const istNow = new Date(Date.now() + 330 * 60000);
    const curYear = istNow.getUTCFullYear();
    const curMonth = istNow.getUTCMonth();
    const monthStart = new Date(Date.UTC(curYear, curMonth, 1, 0, 0, 0) - 330 * 60000);
    const prevMonthStart = new Date(Date.UTC(curYear, curMonth - 1, 1, 0, 0, 0) - 330 * 60000);
    const brandOnly = scope.isAll ? {} : { brandId: scope.brandId };
    const sellerPurchaseScope = scope.isAll ? {} : { sellerId: { $in: scopedSellerIds || [] } };

    const [
      totalUsers,
      totalCategories,
      totalSubcategories,
      totalProducts,
      productSoldOut,
      lowStockProducts,
      totalOrders,
      completedOrders,
      pendingOrders,
      cancelledOrders,
      totalSellers,
      pendingSellerApprovals,
      totalCaptains,
      activeCaptains,
      todayRevenueAgg,
      totalVolumeAgg,
      recentOrders,
      topSellers,
      weeklyOrdersAgg,
      adminPurThisAgg,
      adminPurPrevAgg,
      sellerPurThisAgg,
      sellerPurPrevAgg,
      dungPurThisAgg,
      dungPurPrevAgg,
      brandListForPurchases,
    ] = await Promise.all([
      User.countDocuments(withScope(userF, { role: { $ne: 'admin' } })).catch(() => 0),
      Category.countDocuments({ parent: null }).catch(() => 0),
      Category.countDocuments({ parent: { $ne: null } }).catch(() => 0),
      Product.countDocuments(productF).catch(() => 0),
      Product.countDocuments(withScope(productF, { stock: { $lte: 0 } })).catch(() => 0),
      Product.countDocuments(withScope(productF, { stock: { $gt: 0, $lte: 5 } })).catch(() => 0),
      Order.countDocuments(withScope(orderF, { $or: [{ paymentStatus: 'Paid' }, { paymentMethod: 'COD' }] })).catch(() => 0),
      Order.countDocuments(withScope(orderF, { orderStatus: { $in: ['Delivered', 'Completed'] } })).catch(() => 0),
      Order.countDocuments(withScope(orderF, { orderStatus: { $in: ['Placed', 'Processing', 'Out for Delivery'] } })).catch(() => 0),
      Order.countDocuments(withScope(orderF, { orderStatus: 'Cancelled' })).catch(() => 0),
      Seller.countDocuments(sellerF).catch(() => 0),
      Seller.countDocuments(withScope(sellerF, { $or: [{ status: 'pending' }, { status: 'under_review' }, { accountStatus: 'under_review' }] })).catch(() => 0),
      Captain.countDocuments(captainF).catch(() => 0),
      Captain.countDocuments(withScope(captainF, { isOnline: true })).catch(() => 0),
      Order.aggregate([
        { $match: withScope(orderF, { createdAt: { $gte: todayStart }, $or: [{ paymentStatus: 'Paid' }, { paymentMethod: 'COD' }] }) },
        { $group: { _id: null, total: { $sum: '$grandTotal' } } }
      ]).catch(() => []),
      Order.aggregate([
        { $match: withScope(orderF, { $or: [{ paymentStatus: 'Paid' }, { paymentMethod: 'COD' }] }) },
        { $group: { _id: null, total: { $sum: '$grandTotal' } } }
      ]).catch(() => []),
      Order.find(orderF)
        .populate('user', 'name phone email')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean()
        .catch(() => []),
      Seller.find(sellerF)
        .select('businessName ownerName phone totalEarnings walletBalance status createdAt')
        .sort({ totalEarnings: -1, walletBalance: -1 })
        .limit(10)
        .lean()
        .catch(() => []),
      Order.aggregate([
        { $match: withScope(orderF, { createdAt: { $gte: sevenDaysAgo }, $or: [{ paymentStatus: 'Paid' }, { paymentMethod: 'COD' }] }) },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            revenue: { $sum: '$grandTotal' },
            orderCount: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ]).catch(() => []),
      AdminPurchase.aggregate([
        { $match: { ...brandOnly, status: 'RECORDED', purchaseDate: { $gte: monthStart } } },
        { $group: { _id: { $ifNull: ['$brandId', ''] }, paise: { $sum: { $ifNull: ['$finalPaise', 0] } } } },
      ]).catch(() => []),
      AdminPurchase.aggregate([
        { $match: { ...brandOnly, status: 'RECORDED', purchaseDate: { $gte: prevMonthStart, $lt: monthStart } } },
        { $group: { _id: null, paise: { $sum: { $ifNull: ['$finalPaise', 0] } } } },
      ]).catch(() => []),
      SellerPurchase.aggregate([
        { $match: { ...sellerPurchaseScope, status: 'RECORDED', purchaseDate: { $gte: monthStart } } },
        { $lookup: { from: 'sellers', localField: 'sellerId', foreignField: '_id', as: 's' } },
        { $unwind: { path: '$s', preserveNullAndEmptyArrays: true } },
        { $group: { _id: { $ifNull: ['$s.brandId', ''] }, paise: { $sum: { $round: [{ $multiply: [{ $ifNull: ['$totalAmount', 0] }, 100] }, 0] } } } },
      ]).catch(() => []),
      SellerPurchase.aggregate([
        { $match: { ...sellerPurchaseScope, status: 'RECORDED', purchaseDate: { $gte: prevMonthStart, $lt: monthStart } } },
        { $group: { _id: null, paise: { $sum: { $round: [{ $multiply: [{ $ifNull: ['$totalAmount', 0] }, 100] }, 0] } } } },
      ]).catch(() => []),
      DungPurchase.aggregate([
        { $match: { ...brandOnly, status: 'RECORDED', createdAt: { $gte: monthStart } } },
        { $group: { _id: { $ifNull: ['$brandId', ''] }, paise: { $sum: { $ifNull: ['$amountPaise', 0] } } } },
      ]).catch(() => []),
      DungPurchase.aggregate([
        { $match: { ...brandOnly, status: 'RECORDED', createdAt: { $gte: prevMonthStart, $lt: monthStart } } },
        { $group: { _id: null, paise: { $sum: { $ifNull: ['$amountPaise', 0] } } } },
      ]).catch(() => []),
      Brand.find(scope.isAll ? {} : { brandId: scope.brandId }).select('brandId name city').lean().catch(() => []),
    ]);

    // Combine current-month purchases by brand (Admin + Seller + Dung)
    const brandNameById = new Map((brandListForPurchases || []).map((b) => [b.brandId, b.name]));
    const byBrandMap = new Map();
    const ensureBrandBucket = (bId) => {
      const key = bId || '';
      if (!byBrandMap.has(key)) {
        byBrandMap.set(key, {
          brandId: key,
          brandName: key ? (brandNameById.get(key) || key) : 'Unassigned Brand',
          adminPaise: 0,
          sellerPaise: 0,
          dungPaise: 0,
        });
      }
      return byBrandMap.get(key);
    };
    for (const r of adminPurThisAgg || []) ensureBrandBucket(r._id).adminPaise += Number(r.paise || 0);
    for (const r of sellerPurThisAgg || []) ensureBrandBucket(r._id).sellerPaise += Number(r.paise || 0);
    for (const r of dungPurThisAgg || []) ensureBrandBucket(r._id).dungPaise += Number(r.paise || 0);
    const purchasesByBrand = [...byBrandMap.values()]
      .map((b) => ({
        brandId: b.brandId,
        brandName: b.brandName,
        admin: Number((b.adminPaise / 100).toFixed(2)),
        seller: Number((b.sellerPaise / 100).toFixed(2)),
        dung: Number((b.dungPaise / 100).toFixed(2)),
        total: Number(((b.adminPaise + b.sellerPaise + b.dungPaise) / 100).toFixed(2)),
      }))
      .sort((a, b) => b.total - a.total);
    const purAdminRs = Number(((adminPurThisAgg || []).reduce((s, r) => s + Number(r.paise || 0), 0) / 100).toFixed(2));
    const purSellerRs = Number(((sellerPurThisAgg || []).reduce((s, r) => s + Number(r.paise || 0), 0) / 100).toFixed(2));
    const purDungRs = Number(((dungPurThisAgg || []).reduce((s, r) => s + Number(r.paise || 0), 0) / 100).toFixed(2));
    const purchasesThisMonth = Number((purAdminRs + purSellerRs + purDungRs).toFixed(2));
    const purchasesLastMonth = Number((((adminPurPrevAgg?.[0]?.paise || 0) + (sellerPurPrevAgg?.[0]?.paise || 0) + (dungPurPrevAgg?.[0]?.paise || 0)) / 100).toFixed(2));

    const revenueToday = todayRevenueAgg?.[0]?.total || 0;
    const totalVolume = totalVolumeAgg?.[0]?.total || 0;

    // Generate last 7 days chart array (with 0 fills for empty days)
    const chartDays = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
      const found = weeklyOrdersAgg.find(item => item._id === key);
      chartDays.push({
        date: key,
        month: dayName,
        revenue: found ? found.revenue : 0,
        orders: found ? found.orderCount : 0
      });
    }

    // Default regional hubs overview
    const warehouses = [
      { id: 'wh-1', name: 'Noida Central Hub', city: 'Noida, UP', utilization: 72, activeOrders: Math.max(1, Math.round(pendingOrders * 0.45)), capacity: '120,000 sq ft' },
      { id: 'wh-2', name: 'Gurugram Sector-18 Hub', city: 'Gurugram, HR', utilization: 64, activeOrders: Math.max(0, Math.round(pendingOrders * 0.3)), capacity: '95,000 sq ft' },
      { id: 'wh-3', name: 'Delhi Okhla Fulfillment', city: 'Delhi, DL', utilization: 88, activeOrders: Math.max(0, Math.round(pendingOrders * 0.2)), capacity: '85,000 sq ft' },
      { id: 'wh-4', name: 'Faridabad Express Hub', city: 'Faridabad, HR', utilization: 41, activeOrders: Math.max(0, Math.round(pendingOrders * 0.05)), capacity: '60,000 sq ft' }
    ];

    res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        totalCategories: totalCategories || (totalSubcategories > 0 ? 1 : 0),
        totalSubcategories,
        totalProducts,
        productSoldOut,
        lowStockProducts,
        totalOrders,
        completedOrders,
        pendingOrders,
        cancelledOrders,
        totalSellers,
        pendingSellerApprovals,
        totalCaptains,
        activeCaptains,
        totalWarehouses: warehouses.length,
        revenueToday,
        totalVolume,
        purchasesThisMonth,
        purchasesLastMonth,
        purchasesBreakdown: { admin: purAdminRs, seller: purSellerRs, dung: purDungRs },
      },
      purchasesByBrand,
      revenueChartData: chartDays,
      recentOrders,
      topSellers,
      warehouses
    });
  } catch (error) {
    next(error);
  }
};

export const getAllUsers = async (req, res, next) => {
  try {
    const scope = req.scope || { isAll: true };
    const orderF = await orderScopeFilter(scope);
    const scopedUserIds = await getScopedUserIds(scope);
    const userF = scopedUserIds === null ? {} : { _id: { $in: scopedUserIds } };
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = req.query.limit ? Number(req.query.limit) : 200;

    let dbQuery = User.find(withScope(userF, { role: { $ne: 'admin' } }))
      .select('-otp -otpExpiry')
      .sort({ createdAt: -1 })
      .lean();

    if (limit > 0) {
      dbQuery = dbQuery.skip((page - 1) * limit).limit(limit);
    }

    const [users, total, orderStatsAgg, returnOrders] = await Promise.all([
      dbQuery,
      User.countDocuments(withScope(userF, { role: { $ne: 'admin' } })),
      Order.aggregate([
        { $match: orderF },
        {
          $group: {
            _id: '$user',
            totalOrders: { $sum: 1 },
            totalReturns: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      {
                        $in: [
                          '$orderStatus',
                          ['Returned', 'Return Requested', 'Return Approved', 'Return Rejected', 'Return']
                        ]
                      },
                      {
                        $in: [
                          { $ifNull: ['$returnStatus', ''] },
                          ['Requested', 'Pending', 'Approved', 'Completed', 'Refunded', 'PickedUp', 'Received', 'Rejected']
                        ]
                      }
                    ]
                  },
                  1,
                  0
                ]
              }
            },
            totalSpent: {
              $sum: {
                $cond: [
                  { $in: ['$orderStatus', ['Cancelled', 'Rejected']] },
                  0,
                  { $ifNull: ['$grandTotal', 0] }
                ]
              }
            },
            lastOrderDate: { $max: '$createdAt' }
          }
        }
      ]).catch((err) => {
        console.error('[Admin] Error in orderStatsAgg:', err);
        return [];
      }),
      Order.find(withScope(orderF, {
        $or: [
          {
            orderStatus: {
              $in: ['Returned', 'Return Requested', 'Return Approved', 'Return Rejected', 'Return']
            }
          },
          {
            returnStatus: {
              $in: ['Requested', 'Pending', 'Approved', 'Rejected', 'Completed', 'Return Requested']
            }
          }
        ]
      }))
        .populate('user', 'name phone email addresses')
        .sort({ updatedAt: -1, createdAt: -1 })
        .limit(100)
        .lean()
        .catch((err) => {
          console.error('[Admin] Error in returnOrders query:', err);
          return [];
        })
    ]);

    // Map stats by User ObjectId string
    const statsMap = new Map();
    orderStatsAgg.forEach((stat) => {
      if (stat._id) {
        statsMap.set(String(stat._id), stat);
      }
    });

    const enrichedUsers = users.map((u) => {
      const uId = String(u._id);
      const stat = statsMap.get(uId);
      return {
        ...u,
        ordersCount: stat ? stat.totalOrders : 0,
        returnsCount: stat ? stat.totalReturns : 0,
        totalSpent: stat ? stat.totalSpent : 0,
        lastOrderDate: stat ? stat.lastOrderDate : null,
      };
    });

    const totalOrdersPlaced = orderStatsAgg.reduce((acc, s) => acc + (s.totalOrders || 0), 0);
    const totalReturnOrders = orderStatsAgg.reduce((acc, s) => acc + (s.totalReturns || 0), 0);
    const totalRevenue = orderStatsAgg.reduce((acc, s) => acc + (s.totalSpent || 0), 0);

    res.status(200).json({
      success: true,
      count: enrichedUsers.length,
      total,
      page,
      limit: limit || total,
      users: enrichedUsers,
      returnOrders,
      overallStats: {
        totalUsers: total,
        totalOrdersPlaced,
        totalReturnOrders,
        totalRevenue
      }
    });
  } catch (error) {
    next(error);
  }
};

// Toggle user block status (Block / Unblock Customer)
export const toggleUserBlock = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isBlocked, reason = '', status } = req.body;
    const adminIdentifier = req.user?.email || req.user?.name || 'Admin';

    // Customer accounts are shared across brands, so blocking is a platform-wide action.
    if (!(await canAccessAllBrands(req.user))) {
      return res.status(403).json({ success: false, message: 'Forbidden: blocking a customer requires all-brand access' });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Determine target blocked state
    let targetBlocked;
    if (isBlocked !== undefined) {
      targetBlocked = Boolean(isBlocked);
    } else if (status) {
      targetBlocked = (status.toLowerCase() === 'blocked' || status.toLowerCase() === 'suspended');
    } else {
      targetBlocked = !user.isBlocked;
    }

    user.isBlocked = targetBlocked;
    user.status = targetBlocked ? 'blocked' : 'active';
    if (targetBlocked) {
      user.blockReason = reason ? String(reason).trim() : 'Blocked by Administrator';
      user.blockedAt = new Date();
      user.blockedBy = adminIdentifier;
    } else {
      user.blockReason = '';
      user.blockedAt = null;
      user.blockedBy = '';
    }

    await user.save();

    console.log(`[Admin] User ${user.phone} (${user._id}) ${targetBlocked ? 'BLOCKED' : 'UNBLOCKED'} by ${adminIdentifier}. Reason: ${user.blockReason || 'None'}`);

    res.status(200).json({
      success: true,
      message: targetBlocked
        ? `Customer ${user.name || user.phone} has been blocked successfully.`
        : `Customer ${user.name || user.phone} has been unblocked successfully.`,
      user: {
        _id: user._id,
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        isBlocked: user.isBlocked,
        status: user.status,
        blockReason: user.blockReason,
        blockedAt: user.blockedAt,
        blockedBy: user.blockedBy,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Fast In-Memory Cache for Admin Listings
let sellersCache = { data: null, timestamp: 0 };
let captainsCache = { data: null, timestamp: 0 };

export const invalidateSellersCache = () => { sellersCache = { data: null, timestamp: 0 }; };
export const invalidateCaptainsCache = () => { captainsCache = { data: null, timestamp: 0 }; };

export const getAllSellers = async (req, res, next) => {
  try {
    const now = Date.now();
    const scope = req.scope || { isAll: true };
    const cacheKey = scope.brandId || 'ALL';
    // Cache for 15 seconds unless forced with ?fresh=true (cache is per brand scope)
    if (!req.query.fresh && sellersCache.data && sellersCache.key === cacheKey && (now - sellersCache.timestamp < 15000)) {
      return res.status(200).json(sellersCache.data);
    }

    const sellers = await Seller.find(sellerScopeFilter(scope))
      .select('-password -otp -otpExpiry -fcmTokens -fcmTokenMobile')
      .populate('referredBy', 'ownerName businessName phone email')
      .sort({ _id: -1 })
      .lean()
      .exec();

    const payload = {
      success: true,
      count: sellers ? sellers.length : 0,
      sellers: sellers || []
    };

    sellersCache = { data: payload, timestamp: now, key: cacheKey };
    return res.status(200).json(payload);
  } catch (error) {
    console.error('[Admin] Error fetching sellers:', error);
    next(error);
  }
};

// Toggle seller status (Approve / Pending / Under Review / Reject / Suspend)
export const toggleSellerStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const rawStatus = (req.body.accountStatus || req.body.status || '').toLowerCase().trim();

    const validStatuses = ['approved', 'under_review', 'pending', 'rejected', 'suspended', 'pending_otp'];
    if (!validStatuses.includes(rawStatus)) {
      return res.status(400).json({ success: false, message: `Invalid status: ${rawStatus}` });
    }

    const seller = await Seller.findById(id);
    if (!seller || !sellerInScope(req.scope, seller)) {
      return res.status(404).json({ success: false, message: 'Seller not found' });
    }

    if (rawStatus === 'approved') {
      // Do not waive unpaid registration fee — selling eligibility still requires paid/not_required
      if (
        seller.registrationFeeStatus === 'pending' ||
        seller.registrationFeeStatus === 'failed'
      ) {
        return res.status(400).json({
          success: false,
          message:
            'Cannot approve seller until the registration fee is paid (or marked not_required when fee is disabled).',
          registrationFeeStatus: seller.registrationFeeStatus,
        });
      }
      seller.accountStatus = 'approved';
      seller.status = 'approved';
      seller.isVerified = true;

      // Handle referral trigger on seller approval
      try {
        const cleanPhone = seller.phone ? String(seller.phone).replace(/\D/g, '').slice(-10) : '';
        let referral = await Referral.findOne({
          $or: [
            { referredId: seller._id, referredRole: 'seller' },
            ...(cleanPhone ? [
              { referredPhone: cleanPhone, referredRole: 'seller' },
              { referredPhone: `+91${cleanPhone}`, referredRole: 'seller' },
              { referredPhone: seller.phone, referredRole: 'seller' }
            ] : []),
            ...(seller.referredBy ? [{ referrerId: seller.referredBy, referredId: seller._id, referrerRole: 'seller' }] : [])
          ]
        });

        // If no referral record exists yet, but seller has referredBy, auto-create the referral record!
        if (!referral && seller.referredBy) {
          const referrerSeller = await Seller.findById(seller.referredBy);
          if (referrerSeller) {
            const settings = await ReferralSettings.getOrCreateSettings();
            referral = await Referral.create({
              referrerId: referrerSeller._id,
              referrerRole: 'seller',
              referredId: seller._id,
              referredRole: 'seller',
              referralCode: referrerSeller.referralCode || 'PROMO',
              status: 'Registered',
              rewardAmount: settings.sellerRewardAmount,
              referredPhone: cleanPhone || seller.phone || '',
              referredName: seller.businessName || seller.ownerName || 'Seller',
            });
          }
        }

        if (referral) {
          if (!referral.referredId) referral.referredId = seller._id;
          if (seller.businessName && (!referral.referredName || referral.referredName === 'Seller')) {
            referral.referredName = seller.businessName || seller.ownerName;
          }
          if (referral.status !== 'Rewarded') {
            referral.status = 'Approved';
            referral.approvedAt = new Date();
            await referral.save();

            const settings = await ReferralSettings.getOrCreateSettings();
            if (settings.sellerReferralEnabled && (settings.sellerRewardTrigger === 'admin_approval' || settings.sellerRewardTrigger === 'registration')) {
              await processReferralReward(referral._id);
            }
          }
        }
      } catch (refErr) {
        console.warn('[Admin] Referral trigger error on seller approval:', refErr.message);
      }
    } else if (rawStatus === 'rejected') {
      seller.accountStatus = 'rejected';
      seller.status = 'rejected';
    } else if (rawStatus === 'suspended') {
      seller.accountStatus = 'suspended';
      seller.status = 'suspended';
    } else if (rawStatus === 'under_review' || rawStatus === 'pending') {
      seller.accountStatus = 'under_review';
      seller.status = 'pending';
    } else if (rawStatus === 'pending_otp') {
      seller.accountStatus = 'pending_otp';
      seller.status = 'pending';
    }

    await seller.save();
    invalidateSellersCache();

    console.log(`[Admin] Updated Seller "${seller.businessName}" Status to "${seller.accountStatus.toUpperCase()}"`);

    res.status(200).json({
      success: true,
      message: `Seller status updated to ${seller.accountStatus.toUpperCase()}`,
      seller
    });
  } catch (error) {
    next(error);
  }
};

// Delete Seller
export const deleteSeller = async (req, res, next) => {
  try {
    const { id } = req.params;
    let seller = null;

    const found = mongoose.Types.ObjectId.isValid(id)
      ? await Seller.findById(id)
      : await Seller.findOne({ $or: [{ businessName: id }, { phone: id }] });
    if (found && sellerInScope(req.scope, found)) {
      await Seller.deleteOne({ _id: found._id });
      seller = found;
    }

    if (!seller) {
      return res.status(404).json({ success: false, message: 'Seller not found' });
    }

    invalidateSellersCache();
    invalidateProductsCache();

    // Clean up associated products for this seller
    try {
      await Product.deleteMany({
        $or: [
          { sellerId: seller._id },
          { seller: seller._id.toString() },
          { seller: seller.businessName }
        ]
      });
    } catch (cleanErr) {
      console.warn('[Admin] Note: Error cleaning up products for deleted seller:', cleanErr.message);
    }

    console.log(`[Admin] Deleted Seller "${seller.businessName || seller.ownerName}" (${seller._id}) and associated products.`);

    res.status(200).json({
      success: true,
      message: `Seller "${seller.businessName || seller.ownerName || 'Store'}" deleted successfully`,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// CAPTAIN (DRIVER) MANAGEMENT CONTROLLERS
// ==========================================

export const getAllCaptains = async (req, res, next) => {
  try {
    const now = Date.now();
    const scope = req.scope || { isAll: true };
    const cacheKey = scope.brandId || 'ALL';
    // Cache for 15 seconds unless forced with ?fresh=true (cache is per brand scope)
    if (!req.query.fresh && captainsCache.data && captainsCache.key === cacheKey && (now - captainsCache.timestamp < 15000)) {
      return res.status(200).json(captainsCache.data);
    }

    const captains = await Captain.find(captainScopeFilter(scope))
      .select('_id name phone email alternateMobile dob age fatherName currentAddress permanentAddress emergencyContact city state pinCode vehicleType drivingLicenseNumber aadhaarNumber rcNumber vehicleInsuranceNumber insuranceValidTill panCardNumber bankDetails documents walletBalance cashCollected status accountStatus membershipStatus isVerified isOnline liveLocation workingArea createdAt updatedAt')
      .sort({ _id: -1 })
      .lean()
      .exec();

    const payload = {
      success: true,
      count: captains ? captains.length : 0,
      captains: captains || [],
    };

    captainsCache = { data: payload, timestamp: now, key: cacheKey };
    return res.status(200).json(payload);
  } catch (error) {
    console.error('[Admin] Error fetching captains:', error);
    next(error);
  }
};

// Toggle Captain Status (Approve / Pending / Under Review / Reject / Suspend)
export const toggleCaptainStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const rawStatus = (req.body.accountStatus || req.body.status || '').toLowerCase().trim();

    const validStatuses = ['approved', 'under_review', 'pending', 'rejected', 'suspended', 'pending_otp'];
    if (!validStatuses.includes(rawStatus)) {
      return res.status(400).json({ success: false, message: `Invalid status: ${rawStatus}` });
    }

    const captain = await Captain.findById(id);
    if (!captain || !captainInScope(req.scope, captain)) {
      return res.status(404).json({ success: false, message: 'Captain not found' });
    }

    if (rawStatus === 'approved') {
      captain.accountStatus = 'approved';
      captain.status = 'approved';
      captain.isVerified = true;

      // Handle referral trigger on captain approval
      try {
        const cleanPhone = captain.phone ? String(captain.phone).replace(/\D/g, '').slice(-10) : '';
        let referral = await Referral.findOne({
          $or: [
            { referredId: captain._id, referredRole: 'captain' },
            ...(cleanPhone ? [
              { referredPhone: cleanPhone, referredRole: 'captain' },
              { referredPhone: `+91${cleanPhone}`, referredRole: 'captain' },
              { referredPhone: captain.phone, referredRole: 'captain' }
            ] : []),
            ...(captain.referredBy ? [{ referrerId: captain.referredBy, referredId: captain._id, referrerRole: 'captain' }] : [])
          ]
        });

        // If no referral record exists yet, but captain has referredBy, auto-create the referral record!
        if (!referral && captain.referredBy) {
          const referrerCaptain = await Captain.findById(captain.referredBy);
          if (referrerCaptain) {
            const settings = await ReferralSettings.getOrCreateSettings();
            referral = await Referral.create({
              referrerId: referrerCaptain._id,
              referrerRole: 'captain',
              referredId: captain._id,
              referredRole: 'captain',
              referralCode: referrerCaptain.referralCode || 'PROMO',
              status: 'Registered',
              rewardAmount: settings.captainRewardAmount,
              referredPhone: cleanPhone || captain.phone || '',
              referredName: captain.name || 'Captain',
            });
          }
        }

        if (referral) {
          if (!referral.referredId) referral.referredId = captain._id;
          if (captain.name && (!referral.referredName || referral.referredName === 'Captain')) {
            referral.referredName = captain.name;
          }
          if (referral.status !== 'Rewarded') {
            referral.status = 'Approved';
            referral.approvedAt = new Date();
            await referral.save();

            const settings = await ReferralSettings.getOrCreateSettings();
            if (settings.captainReferralEnabled && (settings.captainRewardTrigger === 'admin_approval' || settings.captainRewardTrigger === 'registration')) {
              await processReferralReward(referral._id);
            }
          }
        }
      } catch (refErr) {
        console.warn('[Admin] Referral trigger error on captain approval:', refErr.message);
      }
    } else if (rawStatus === 'rejected') {
      captain.accountStatus = 'rejected';
      captain.status = 'rejected';
    } else if (rawStatus === 'suspended') {
      captain.accountStatus = 'suspended';
      captain.status = 'suspended';
    } else if (rawStatus === 'under_review' || rawStatus === 'pending') {
      captain.accountStatus = 'under_review';
      captain.status = 'pending';
    } else if (rawStatus === 'pending_otp') {
      captain.accountStatus = 'pending_otp';
      captain.status = 'pending';
    }

    await captain.save();
    invalidateCaptainsCache();

    console.log(`[Admin] Updated Captain "${captain.name}" (${captain.phone}) Status to "${captain.accountStatus.toUpperCase()}"`);

    res.status(200).json({
      success: true,
      message: `Captain "${captain.name}" status updated to ${captain.accountStatus.toUpperCase()}`,
      captain,
    });
  } catch (error) {
    next(error);
  }
};

// Delete Captain
export const deleteCaptain = async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await Captain.findById(id);
    if (!existing || !captainInScope(req.scope, existing)) {
      return res.status(404).json({ success: false, message: 'Captain not found' });
    }
    const captain = await Captain.findByIdAndDelete(existing._id);

    invalidateCaptainsCache();

    res.status(200).json({
      success: true,
      message: `Captain "${captain.name}" deleted successfully`,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// CAPTAIN ASSIGNMENT TO ORDER
// ==========================================

// Get available (online + approved) captains for assignment
export const getAvailableCaptains = async (req, res, next) => {
  try {
    const captains = await Captain.find(withScope(captainScopeFilter(req.scope), { status: 'approved', isOnline: true }))
      .select('name phone vehicleType city workingArea liveLocation walletBalance')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ success: true, captains, count: captains.length });
  } catch (error) {
    next(error);
  }
};

// Assign a captain to an order
export const assignCaptainToOrder = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { captainId, captainEarnings = 0 } = req.body;

    if (!captainId) {
      return res.status(400).json({ success: false, message: 'captainId is required' });
    }

    const captain = await Captain.findById(captainId);
    if (!captain || !captainInScope(req.scope, captain)) {
      return res.status(404).json({ success: false, message: 'Captain not found' });
    }

    const isMongoId = mongoose.Types.ObjectId.isValid(orderId);
    const order = await Order.findOne(
      isMongoId ? { $or: [{ _id: orderId }, { orderId }] } : { orderId }
    );

    if (!order || !(await orderInScope(req.scope, order))) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Generate 4-digit delivery OTP
    const deliveryOtp = Math.floor(1000 + Math.random() * 9000).toString();

    const updates = {
      captainId,
      captainStatus: 'Assigned',
      deliveryOtp,
      captainEarnings: Number(captainEarnings),
      captainAssignedAt: new Date(),
    };
    if (order.orderStatus === 'Processing') {
      updates.orderStatus = 'Out for Delivery';
    }

    const updatedOrder = await Order.findByIdAndUpdate(
      order._id,
      { $set: updates },
      { new: true }
    );

    // Customer inbox only when admin moves order to Out for Delivery (not on assign alone)
    if (updates.orderStatus === 'Out for Delivery' && updatedOrder?.user && updatedOrder?.orderId) {
      notifyUserOrderEvent({
        userId: updatedOrder.user,
        orderId: updatedOrder.orderId,
        order: updatedOrder._id,
        type: 'ORDER_OUT_FOR_DELIVERY',
      });
    }

    // Notify the captain
    await CaptainNotification.create({
      captainId,
      type: 'JOB_ASSIGNED',
      title: 'New Delivery Assigned!',
      message: `Order #${order.orderId} has been assigned to you. Payout: ₹${captainEarnings}. Report to pickup location.`,
      orderId: order.orderId,
      order: order._id,
      amount: Number(captainEarnings),
      icon: 'local_shipping',
    });

    console.log(`[Admin] Assigned Captain "${captain.name}" to Order #${order.orderId}. OTP: ${deliveryOtp}`);

    res.status(200).json({
      success: true,
      message: `Captain "${captain.name}" assigned to Order #${order.orderId}`,
      deliveryOtp,
      order,
    });
  } catch (error) {
    next(error);
  }
};

// Get all orders with captain assignment status (for admin order management)
export const getAdminOrders = async (req, res, next) => {
  try {
    const orders = await Order.find(await orderScopeFilter(req.scope || { isAll: true }))
      .populate('user', 'name phone email')
      .populate('captainId', 'name phone vehicleType')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.status(200).json({ success: true, orders, count: orders.length });
  } catch (error) {
    next(error);
  }
};

const ACTIVE_ORDER_STATUSES = [
  'Placed',
  'Accepted',
  'Packed',
  'Processing',
  'Reached Store / Pickup',
  'Out for Delivery',
];
const CANCELLED_RETURNED_STATUSES = [
  'Cancelled',
  'Returned',
  'Return to Origin',
  'Returned to Seller',
  'Return Requested',
  'Return Approved',
  'Return Rejected',
  'Refund Completed',
  'Refunded',
];
const escapeRegexSafe = (v) => String(v || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Read-only unified orders overview for Admin & Super Admin.
 * Supports brand scoping, All-Brands filterBrandId (only when req.scope.isAll),
 * seller/status/payment/date filters, search, pagination, KPIs, and batched
 * enrichment of Brand, Seller Store, SellerNotification (commission/OTP/settlement),
 * Captain, and itemized Products.
 */
export const getAdminOrdersOverview = async (req, res, next) => {
  try {
    const baseScope = req.scope || { isAll: false };
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const {
      search,
      filterBrandId,
      sellerId,
      status,
      paymentMethod,
      paymentStatus,
      startDate,
      endDate,
    } = req.query;

    // Resolve effective brand scope securely
    let effectiveScope = baseScope;
    const requestedFilterBrand = typeof filterBrandId === 'string' ? filterBrandId.trim() : '';
    if (requestedFilterBrand && requestedFilterBrand.toUpperCase() !== 'ALL') {
      const targetBrand = await findBrandByParam(requestedFilterBrand);
      if (!targetBrand) {
        return res.status(400).json({
          success: false,
          message: 'Selected brand filter was not found.',
        });
      }
      if (!baseScope.isAll && targetBrand.brandId !== baseScope.brandId) {
        return res.status(403).json({
          success: false,
          code: 'BRAND_FORBIDDEN',
          message: `Forbidden: You are not authorized to access records for brand "${targetBrand.name}".`,
        });
      }
      if (baseScope.isAll) {
        const brandsInCity = await Brand.countDocuments({
          city: new RegExp(`^${escapeRegexSafe(targetBrand.city)}$`, 'i'),
        });
        effectiveScope = {
          isAll: false,
          brandId: targetBrand.brandId,
          brand: targetBrand,
          city: targetBrand.city,
          state: targetBrand.state,
          legacyCityFallback: brandsInCity === 1,
        };
      }
    }

    const andClauses = [];
    const scopeFilter = await orderScopeFilter(effectiveScope);
    if (scopeFilter && Object.keys(scopeFilter).length > 0) {
      andClauses.push(scopeFilter);
    }

    // Seller store filter (validated against effective scope)
    const cleanSellerId = typeof sellerId === 'string' ? sellerId.trim() : '';
    if (cleanSellerId && cleanSellerId.toUpperCase() !== 'ALL') {
      if (!mongoose.Types.ObjectId.isValid(cleanSellerId)) {
        return res.status(200).json({
          success: true,
          scope: {
            isAll: baseScope.isAll,
            brandId: effectiveScope.brandId,
            brandName: effectiveScope.isAll ? 'All Brands' : (effectiveScope.brand?.name || effectiveScope.brandId),
          },
          summary: {
            totalOrders: 0,
            pendingActiveOrders: 0,
            deliveredOrders: 0,
            cancelledReturnedOrders: 0,
            totalOrderValue: 0,
          },
          filters: { brands: [], sellers: [] },
          orders: [],
          count: 0,
          total: 0,
          page,
          pages: 1,
        });
      }
      const sellerDoc = await Seller.findById(cleanSellerId).select('_id brand brandId warehouseLocation.city').lean();
      if (!sellerDoc || !sellerInScope(effectiveScope, sellerDoc)) {
        return res.status(403).json({
          success: false,
          code: 'BRAND_FORBIDDEN',
          message: 'Forbidden: Selected seller does not belong to the authorized brand scope.',
        });
      }
      const sellerOrderIds = await SellerNotification.distinct('order', { sellerId: String(sellerDoc._id) });
      andClauses.push({
        $or: [
          { _id: { $in: sellerOrderIds } },
          { 'items.sellerId': String(sellerDoc._id) },
        ],
      });
    }

    // Order status filter
    const cleanStatus = typeof status === 'string' ? status.trim() : '';
    if (cleanStatus && cleanStatus.toUpperCase() !== 'ALL') {
      if (cleanStatus === 'PENDING_ACTIVE') {
        andClauses.push({ orderStatus: { $in: ACTIVE_ORDER_STATUSES } });
      } else if (cleanStatus === 'CANCELLED_RETURNED') {
        andClauses.push({ orderStatus: { $in: CANCELLED_RETURNED_STATUSES } });
      } else if (cleanStatus === 'DELIVERED') {
        andClauses.push({ orderStatus: 'Delivered' });
      } else {
        andClauses.push({ orderStatus: cleanStatus });
      }
    }

    // Payment method & status filters
    const cleanPayMethod = typeof paymentMethod === 'string' ? paymentMethod.trim().toUpperCase() : '';
    if (cleanPayMethod && cleanPayMethod !== 'ALL') {
      if (cleanPayMethod === 'ONLINE') {
        andClauses.push({ paymentMethod: { $in: ['ONLINE', 'UPI', 'CARD', 'NETBANKING', 'WALLET'] } });
      } else {
        andClauses.push({ paymentMethod: cleanPayMethod });
      }
    }
    const cleanPayStatus = typeof paymentStatus === 'string' ? paymentStatus.trim() : '';
    if (cleanPayStatus && cleanPayStatus.toUpperCase() !== 'ALL') {
      andClauses.push({ paymentStatus: cleanPayStatus });
    }

    // Date range filter (inclusive)
    if (startDate || endDate) {
      const range = {};
      if (startDate) {
        const s = new Date(`${String(startDate).slice(0, 10)}T00:00:00.000+05:30`);
        if (!Number.isNaN(s.getTime())) range.$gte = s;
      }
      if (endDate) {
        const e = new Date(`${String(endDate).slice(0, 10)}T23:59:59.999+05:30`);
        if (!Number.isNaN(e.getTime())) range.$lte = e;
      }
      if (Object.keys(range).length > 0) andClauses.push({ createdAt: range });
    }

    // Search across Order ID, customer, shipping address, product name/SKU, seller store name
    if (typeof search === 'string' && search.trim()) {
      const rx = new RegExp(escapeRegexSafe(search.trim().slice(0, 100)), 'i');
      const [matchedUsers, matchedNotifOrderIds, matchedSellerDocs] = await Promise.all([
        User.find({ $or: [{ name: rx }, { phone: rx }, { email: rx }] }).select('_id').limit(200).lean(),
        SellerNotification.distinct('order', { sellerName: rx }),
        Seller.find({ businessName: rx }).select('_id').limit(200).lean(),
      ]);
      const matchedSellerIds = matchedSellerDocs.map((s) => String(s._id));
      const matchedBySellerOrderIds = matchedSellerIds.length
        ? await SellerNotification.distinct('order', { sellerId: { $in: matchedSellerIds } })
        : [];
      const orderOr = [
        { orderId: rx },
        { 'shippingAddress.fullName': rx },
        { 'shippingAddress.phone': rx },
        { 'shippingAddress.email': rx },
        { 'shippingAddress.city': rx },
        { 'items.name': rx },
        { 'items.sku': rx },
        { 'items.variantSku': rx },
        { 'items.seller': rx },
      ];
      if (matchedUsers.length > 0) orderOr.push({ user: { $in: matchedUsers.map((u) => u._id) } });
      if (matchedNotifOrderIds.length > 0 || matchedBySellerOrderIds.length > 0) {
        orderOr.push({ _id: { $in: [...matchedNotifOrderIds, ...matchedBySellerOrderIds] } });
      }
      if (matchedSellerIds.length > 0) {
        orderOr.push({ 'items.sellerId': { $in: matchedSellerIds } });
      }
      andClauses.push({ $or: orderOr });
    }

    const finalQuery = andClauses.length === 0 ? {} : (andClauses.length === 1 ? andClauses[0] : { $and: andClauses });

    // Run paginated fetch, count, KPI summary, and dropdown metadata in parallel
    const sellerDropdownFilter = sellerScopeFilter(baseScope);
    const [orders, total, summaryAgg, allBrands, scopedSellers] = await Promise.all([
      Order.find(finalQuery)
        .populate('user', 'name phone email')
        .populate('captainId', 'name phone vehicleType')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.countDocuments(finalQuery),
      Order.aggregate([
        { $match: finalQuery },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            pendingActiveOrders: {
              $sum: { $cond: [{ $in: ['$orderStatus', ACTIVE_ORDER_STATUSES] }, 1, 0] },
            },
            deliveredOrders: {
              $sum: { $cond: [{ $eq: ['$orderStatus', 'Delivered'] }, 1, 0] },
            },
            cancelledReturnedOrders: {
              $sum: { $cond: [{ $in: ['$orderStatus', CANCELLED_RETURNED_STATUSES] }, 1, 0] },
            },
            totalOrderValue: { $sum: { $ifNull: ['$grandTotal', 0] } },
          },
        },
      ]),
      Brand.find().select('brandId name shortName code city status').sort({ name: 1 }).lean(),
      Seller.find(sellerDropdownFilter).select('_id businessName brand brandId warehouseLocation.city').sort({ businessName: 1 }).lean(),
    ]);

    // Build brand lookup maps (never confuse brand with seller store name)
    const brandByKey = new Map();
    const cityBrandCounts = new Map();
    for (const b of allBrands) {
      brandByKey.set(String(b._id), b);
      if (b.brandId) brandByKey.set(b.brandId, b);
      const cityKey = String(b.city || '').trim().toLowerCase();
      if (cityKey) cityBrandCounts.set(cityKey, (cityBrandCounts.get(cityKey) || 0) + 1);
    }
    const uniqueBrandByCity = new Map();
    for (const b of allBrands) {
      const cityKey = String(b.city || '').trim().toLowerCase();
      if (cityKey && cityBrandCounts.get(cityKey) === 1) uniqueBrandByCity.set(cityKey, b);
    }
    const resolveBrandForSeller = (sellerDoc) => {
      if (!sellerDoc) return null;
      if (sellerDoc.brandId && brandByKey.has(sellerDoc.brandId)) return brandByKey.get(sellerDoc.brandId);
      if (sellerDoc.brand && brandByKey.has(String(sellerDoc.brand))) return brandByKey.get(String(sellerDoc.brand));
      const cityKey = String(sellerDoc.warehouseLocation?.city || '').trim().toLowerCase();
      if (cityKey && uniqueBrandByCity.has(cityKey)) return uniqueBrandByCity.get(cityKey);
      return null;
    };

    // Batch-load SellerNotification & Seller documents for orders on this page (no N+1)
    const orderIds = orders.map((o) => o._id);
    const notifications = orderIds.length
      ? await SellerNotification.find({ order: { $in: orderIds } }).lean()
      : [];

    const notifsByOrder = new Map();
    const sellerObjIds = new Set();
    for (const n of notifications) {
      const key = String(n.order);
      if (!notifsByOrder.has(key)) notifsByOrder.set(key, []);
      notifsByOrder.get(key).push(n);
      if (n.sellerId && mongoose.Types.ObjectId.isValid(String(n.sellerId))) sellerObjIds.add(String(n.sellerId));
    }
    for (const o of orders) {
      for (const it of o.items || []) {
        if (it.sellerId && mongoose.Types.ObjectId.isValid(String(it.sellerId))) sellerObjIds.add(String(it.sellerId));
      }
    }

    const sellerDocs = sellerObjIds.size
      ? await Seller.find({ _id: { $in: [...sellerObjIds] } })
          .select('_id businessName ownerName phone brand brandId warehouseLocation.city')
          .lean()
      : [];
    const sellerById = new Map(sellerDocs.map((s) => [String(s._id), s]));

    // Shape enriched orders
    const enrichedOrders = orders.map((o) => {
      const orderNotifs = notifsByOrder.get(String(o._id)) || [];
      const sellersMap = new Map();
      const brandsMap = new Map();

      const registerSellerBrand = (sId, fallbackStoreName, notif = null) => {
        const sDoc = sId ? sellerById.get(String(sId)) : null;
        const resolvedBrand = resolveBrandForSeller(sDoc);
        const storeName = sDoc?.businessName || notif?.sellerName || fallbackStoreName || 'Unknown Store';
        const brandId = resolvedBrand?.brandId || sDoc?.brandId || '';
        const brandName = resolvedBrand?.name || 'Unassigned Brand';
        if (resolvedBrand) {
          brandsMap.set(resolvedBrand.brandId, {
            brandId: resolvedBrand.brandId,
            name: resolvedBrand.name,
            shortName: resolvedBrand.shortName || resolvedBrand.name,
            code: resolvedBrand.code || '',
            city: resolvedBrand.city || '',
          });
        }

        const key = sId ? String(sId) : `name:${storeName.toLowerCase()}`;
        if (!sellersMap.has(key)) {
          const totalAmount = notif ? Number(notif.totalAmount || 0) : 0;
          const commRate = notif
            ? Number(notif.commissionRate ?? o.sellerCommissionRate ?? 10)
            : Number(o.sellerCommissionRate ?? 10);
          const storedComm = notif ? Number(notif.commissionAmount || 0) : 0;
          const commAmount = storedComm > 0
            ? storedComm
            : Number(((totalAmount * commRate) / 100).toFixed(2));
          const storedNet = notif ? Number(notif.netSellerAmount || 0) : 0;
          const netSellerAmount = storedNet > 0
            ? storedNet
            : Number(Math.max(0, totalAmount - commAmount).toFixed(2));

          sellersMap.set(key, {
            sellerId: sId ? String(sId) : '',
            storeName,
            ownerName: sDoc?.ownerName || '',
            phone: sDoc?.phone || '',
            brandId,
            brandName,
            notificationId: notif ? String(notif._id) : null,
            status: notif?.status || o.sellerStatus || 'Pending',
            rejectionReason: notif?.rejectionReason || o.rejectionReason || '',
            totalAmount,
            commissionRate: commRate,
            commissionAmount: commAmount,
            netSellerAmount,
            settlementStatus: notif?.settlementStatus || 'PENDING',
            pickupOtp: notif?.pickupOtp || o.pickupOtp || null,
            pickupOtpVerified: Boolean(notif?.pickupOtpVerified || o.pickupOtpVerified),
            pickupOtpVerifiedAt: notif?.pickupOtpVerifiedAt || o.pickupOtpVerifiedAt || null,
            viewedAt: notif?.viewedAt || null,
            acceptedAt: notif?.acceptedAt || o.acceptedAt || null,
            rejectedAt: notif?.rejectedAt || o.rejectedAt || null,
            settledAt: notif?.settledAt || null,
            proofOfDeliveryUrl: notif?.proofOfDeliveryUrl || '',
            captainName: notif?.captainName || '',
            captainPhone: notif?.captainPhone || '',
          });
        }
        return { storeName, brandId, brandName };
      };

      for (const n of orderNotifs) {
        registerSellerBrand(n.sellerId, n.sellerName, n);
      }

      // Helper to resolve the real SellerNotification for a legacy order item that lacks item.sellerId
      const findNotifForItem = (it) => {
        if (!orderNotifs.length) return null;
        if (it.sellerId) {
          const byId = orderNotifs.find((n) => String(n.sellerId) === String(it.sellerId));
          if (byId) return byId;
        }
        const byProd = orderNotifs.find((n) =>
          (n.items || []).some((ni) =>
            (it.product && ni.product && String(ni.product) === String(it.product)) ||
            ((it.variantSku || it.sku) && (ni.variantSku || ni.sku) === (it.variantSku || it.sku)) ||
            (ni.name && it.name && ni.name === it.name)
          )
        );
        if (byProd) return byProd;
        if (orderNotifs.length === 1) return orderNotifs[0];
        return null;
      };

      const items = (Array.isArray(o.items) ? o.items : []).map((it) => {
        const matchedNotif = findNotifForItem(it);
        const resolvedSellerId = it.sellerId || matchedNotif?.sellerId || '';
        const resolvedSellerFallback = matchedNotif?.sellerName || it.seller;
        const sInfo = registerSellerBrand(resolvedSellerId, resolvedSellerFallback, matchedNotif);
        const qty = Number(it.quantity) || 1;
        const price = Number(it.price) || 0;
        const sku = String(it.variantSku || it.sku || '').trim();
        return {
          productId: it.product ? String(it.product) : '',
          name: it.name || 'Product',
          price,
          originalPrice: it.originalPrice != null ? Number(it.originalPrice) : null,
          quantity: qty,
          lineTotal: Number((price * qty).toFixed(2)),
          image: it.image || '',
          sku,
          variantTitle: it.variantTitle || '',
          selectedAttributes: it.selectedAttributes || null,
          selectedVariants: Array.isArray(it.selectedVariants) ? it.selectedVariants : [],
          sellerId: resolvedSellerId ? String(resolvedSellerId) : '',
          sellerStoreName: sInfo.storeName,
          brandId: sInfo.brandId,
          brandName: sInfo.brandName,
        };
      });

      const sellers = [...sellersMap.values()];
      const brands = [...brandsMap.values()];

      return {
        _id: String(o._id),
        orderId: o.orderId || String(o._id),
        orderSource: o.orderSource || 'ONLINE',
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        customer: {
          id: o.user?._id ? String(o.user._id) : '',
          name: o.shippingAddress?.fullName || o.user?.name || 'Customer',
          phone: o.shippingAddress?.phone || o.user?.phone || '',
          email: o.shippingAddress?.email || o.user?.email || '',
        },
        shippingAddress: o.shippingAddress || {},
        deliverySlot: o.deliverySlot || {},
        deliveryInstructions: o.deliveryInstructions || '',
        brands,
        primaryBrandName: brands[0]?.name || 'Unassigned Brand',
        primaryBrandId: brands[0]?.brandId || '',
        sellers,
        primarySellerName: sellers[0]?.storeName || 'Unknown Store',
        items,
        totalQuantity: items.reduce((sum, it) => sum + (it.quantity || 1), 0),
        pricing: {
          itemsTotal: Number(o.itemsTotal || 0),
          shippingFee: Number(o.shippingFee || 0),
          codCharge: Number(o.codCharge || 0),
          discount: Number(o.discount || 0),
          gst: Number(o.gst || 0),
          grandTotal: Number(o.grandTotal || 0),
        },
        paymentMethod: String(o.paymentMethod || 'COD').toUpperCase(),
        paymentStatus: o.paymentStatus || 'Pending',
        razorpay: o.razorpay || null,
        orderStatus: o.orderStatus || 'Placed',
        sellerStatus: o.sellerStatus || 'Pending',
        rejectionReason: o.rejectionReason || '',
        returnStatus: o.returnStatus || null,
        returnReason: o.returnReason || '',
        refundStatus: o.refundStatus || null,
        commission: {
          rate: Number(o.sellerCommissionRate || 0),
          amount: sellers.length
            ? Number(sellers.reduce((s, x) => s + (x.commissionAmount || 0), 0).toFixed(2))
            : Number(o.sellerCommissionAmount || 0),
          sellerPayable: sellers.length
            ? Number(sellers.reduce((s, x) => s + (x.netSellerAmount || 0), 0).toFixed(2))
            : Number(o.sellerEarning || 0),
        },
        captain: o.captainId
          ? {
              id: String(o.captainId._id),
              name: o.captainId.name || '',
              phone: o.captainId.phone || '',
              vehicleType: o.captainId.vehicleType || '',
              status: o.captainStatus || null,
            }
          : (sellers[0]?.captainName
              ? {
                  id: '',
                  name: sellers[0].captainName,
                  phone: sellers[0].captainPhone || '',
                  vehicleType: '',
                  status: o.captainStatus || null,
                }
              : null),
        pickupOtp: o.pickupOtp || sellers[0]?.pickupOtp || null,
        pickupOtpVerified: Boolean(o.pickupOtpVerified || sellers.some((s) => s.pickupOtpVerified)),
        deliveryOtpVerified: Boolean(o.deliveryOtpVerified),
        proofOfDeliveryUrl: o.proofOfDeliveryUrl || sellers.find((s) => s.proofOfDeliveryUrl)?.proofOfDeliveryUrl || '',
        timeline: {
          placedAt: o.createdAt,
          acceptedAt: o.acceptedAt || sellers.find((s) => s.acceptedAt)?.acceptedAt || null,
          rejectedAt: o.rejectedAt || sellers.find((s) => s.rejectedAt)?.rejectedAt || null,
          captainAssignedAt: o.captainAssignedAt || null,
          captainPickedUpAt: o.captainPickedUpAt || null,
          captainDeliveredAt: o.captainDeliveredAt || null,
          returnedAt: o.returnedAt || null,
          refundedAt: o.refundedAt || null,
        },
      };
    });

    const agg = summaryAgg[0] || {};
    const availableBrands = baseScope.isAll
      ? allBrands.map((b) => ({
          brandId: b.brandId,
          name: b.name,
          shortName: b.shortName || b.name,
          code: b.code || '',
          city: b.city || '',
          status: b.status || 'Active',
        }))
      : (baseScope.brand
          ? [{
              brandId: baseScope.brand.brandId,
              name: baseScope.brand.name,
              shortName: baseScope.brand.shortName || baseScope.brand.name,
              code: baseScope.brand.code || '',
              city: baseScope.brand.city || '',
              status: baseScope.brand.status || 'Active',
            }]
          : []);

    const availableSellers = scopedSellers.map((s) => {
      const b = resolveBrandForSeller(s);
      return {
        _id: String(s._id),
        businessName: s.businessName || 'Seller Store',
        brandId: b?.brandId || s.brandId || '',
        brandName: b?.name || 'Unassigned Brand',
        city: s.warehouseLocation?.city || '',
      };
    });

    return res.status(200).json({
      success: true,
      scope: {
        isAll: baseScope.isAll,
        effectiveIsAll: effectiveScope.isAll,
        brandId: effectiveScope.brandId,
        brandName: effectiveScope.isAll ? 'All Brands' : (effectiveScope.brand?.name || effectiveScope.brandId),
      },
      summary: {
        totalOrders: agg.totalOrders || 0,
        pendingActiveOrders: agg.pendingActiveOrders || 0,
        deliveredOrders: agg.deliveredOrders || 0,
        cancelledReturnedOrders: agg.cancelledReturnedOrders || 0,
        totalOrderValue: Number((agg.totalOrderValue || 0).toFixed(2)),
      },
      filters: {
        brands: availableBrands,
        sellers: availableSellers,
      },
      count: enrichedOrders.length,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      orders: enrichedOrders,
    });
  } catch (error) {
    next(error);
  }
};

// Update order status from Admin panel
export const updateAdminOrderStatus = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { orderStatus, sellerStatus, captainStatus, paymentStatus } = req.body;

    const isMongoId = mongoose.Types.ObjectId.isValid(orderId);
    const order = await Order.findOne(
      isMongoId ? { $or: [{ _id: orderId }, { orderId }] } : { orderId }
    );

    if (!order || !(await orderInScope(req.scope, order))) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (orderStatus && !Order.schema.path('orderStatus').enumValues.includes(orderStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid orderStatus: ' + orderStatus });
    }

    if (orderStatus) order.orderStatus = orderStatus;
    if (sellerStatus) order.sellerStatus = sellerStatus;
    if (captainStatus) order.captainStatus = captainStatus;
    if (paymentStatus) order.paymentStatus = paymentStatus;

    if (orderStatus === 'Delivered') {
      order.deliveredAt = new Date();
      if (order.paymentMethod === 'COD') {
        order.paymentStatus = 'Paid';
      }
    }

    await order.save();

    // Delivered by an admin must reach the sellers and the finance ledger exactly like a seller-side
    // delivery: mark the seller notifications delivered/paid and run the (atomic, idempotent)
    // settlement that credits the seller wallet and writes the SELLER_EARNING / PLATFORM_COMMISSION rows.
    if (orderStatus === 'Delivered') {
      try {
        await SellerNotification.updateMany(
          { order: order._id },
          { $set: { status: 'DELIVERED', ...(order.paymentStatus === 'Paid' ? { paymentStatus: 'Paid' } : {}) } }
        );
        const pending = await SellerNotification.find({ order: order._id, settlementStatus: 'PENDING' }).select('_id').lean();
        for (const n of pending) await processSellerSettlement(n._id);
      } catch (settleErr) {
        console.warn('[Admin] Settlement after admin delivery failed:', settleErr.message);
      }
    }

    const notifType = mapOrderEventToNotificationType({
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      preferFailed: paymentStatus === 'Failed',
    });
    if (notifType && order.user && order.orderId) {
      notifyUserOrderEvent({
        userId: order.user,
        orderId: order.orderId,
        order: order._id,
        type: notifType,
      });
    }

    console.log(`[Admin] Updated Order #${order.orderId} status to "${order.orderStatus}"`);

    res.status(200).json({
      success: true,
      message: `Order #${order.orderId} updated successfully`,
      order
    });
  } catch (error) {
    next(error);
  }
};

// Fetch orders placed by a specific user for Admin User Detail view
export const getUserOrdersForAdmin = async (req, res, next) => {
  try {
    const { userId } = req.params;

    const isMongoId = mongoose.Types.ObjectId.isValid(userId);
    const filter = withScope(await orderScopeFilter(req.scope || { isAll: true }), isMongoId ? { user: userId } : { user: userId });

    const orders = await Order.find(filter)
      .populate('captainId', 'name phone vehicleType')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      orders,
      count: orders.length,
    });
  } catch (error) {
    next(error);
  }
};

// Update Return Order status (Approve / Reject / Complete Return)
export const updateReturnOrderStatus = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { returnStatus, orderStatus, returnReason } = req.body;

    const isMongoId = mongoose.Types.ObjectId.isValid(orderId);
    const order = await Order.findOne(
      isMongoId ? { $or: [{ _id: orderId }, { orderId }] } : { orderId }
    );

    if (!order || !(await orderInScope(req.scope, order))) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (returnStatus) order.returnStatus = returnStatus;
    if (orderStatus) order.orderStatus = orderStatus;
    if (returnReason) order.returnReason = returnReason;

    if (returnStatus === 'Approved' || orderStatus === 'Returned') {
      order.returnedAt = new Date();
    }

    if (returnStatus === 'Completed' || returnStatus === 'Refunded' || orderStatus === 'Refund Completed' || orderStatus === 'Returned') {
      order.refundStatus = 'Completed';
      order.refundedAt = new Date();
    }

    await order.save();
    if (order.user) invalidateUserOrdersCache(order.user);

    res.status(200).json({
      success: true,
      message: `Return status for Order #${order.orderId} updated to "${order.returnStatus || order.orderStatus}"`,
      order,
    });
  } catch (error) {
    next(error);
  }
};

// Update Seller Details (Admin)
// Profile fields ONLY. Commission and wallet balance are deliberately not editable here:
//  - commission: dedicated, audited workflow (PUT /api/admin/sellers/:id/commission)
//  - wallet balance: ledger-based adjustments only (POST /api/super-admin/financial-adjustments)
export const updateSellerDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, storeName, commission, balance } = req.body || {};

    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(404).json({ success: false, message: 'Seller not found' });
    }

    const seller = await Seller.findById(id);
    if (!seller || !sellerInScope(req.scope, seller)) {
      return res.status(404).json({ success: false, message: 'Seller not found' });
    }

    const present = (v) => v !== undefined && v !== null && String(v).trim() !== '';
    const num = (v) => Number(String(v).replace(/[%₹,\s]/g, '').trim());
    // Clients may echo the current values back; only an actual CHANGE is refused.
    if (present(commission) && num(commission) !== Number(seller.commissionPercentage)) {
      return res.status(400).json({
        success: false,
        message: 'Seller commission cannot be changed here. Use the commission management workflow (it is audited).',
      });
    }
    if (present(balance) && num(balance) !== Number(seller.walletBalance || 0)) {
      return res.status(400).json({
        success: false,
        message: 'Wallet balance cannot be edited directly. Use a ledger-based wallet adjustment with a reason.',
      });
    }

    if (name) seller.ownerName = String(name).trim();
    if (storeName) seller.businessName = String(storeName).trim();

    await seller.save();
    invalidateSellersCache();

    res.status(200).json({
      success: true,
      message: 'Seller details updated successfully',
      seller: {
        _id: seller._id,
        ownerName: seller.ownerName,
        businessName: seller.businessName,
        commissionPercentage: seller.commissionPercentage,
        walletBalance: seller.walletBalance,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Update Captain Details (Admin)
export const updateCaptainDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, mobile, city, address, balance, cashCollected } = req.body;

    if (!id) {
      return res.status(400).json({ success: false, message: 'Captain ID is required' });
    }

    const captain = await Captain.findById(id);
    if (!captain || !captainInScope(req.scope, captain)) {
      return res.status(404).json({ success: false, message: 'Captain not found' });
    }

    // Update fields if provided
    if (name) captain.name = name;
    if (mobile) captain.phone = mobile;
    if (city) captain.city = city;
    if (address) captain.currentAddress = address;
    if (balance !== undefined) captain.walletBalance = Number(balance);
    if (cashCollected !== undefined) captain.cashCollected = Number(cashCollected);

    await captain.save();
    invalidateCaptainsCache();

    res.status(200).json({
      success: true,
      message: 'Captain details updated successfully',
      captain: {
        _id: captain._id,
        name: captain.name,
        phone: captain.phone,
        city: captain.city,
        currentAddress: captain.currentAddress,
        walletBalance: captain.walletBalance,
        cashCollected: captain.cashCollected,
      }
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// CAPTAIN COD CASH SETTLEMENTS (Admin)
// ==========================================
export const getCaptainCashSettlements = async (req, res, next) => {
  try {
    const { status } = req.query;

    const query = {};
    if (status && status !== 'ALL') {
      query.status = status;
    }
    const scope = req.scope || { isAll: true };
    let scopedCaptainIds = null;
    if (!scope.isAll) {
      scopedCaptainIds = (await Captain.find(captainScopeFilter(scope)).select('_id').lean()).map((c) => c._id);
      query.captainId = { $in: scopedCaptainIds };
    }

    const settlements = await CaptainCashSettlement.find(query)
      .populate('captainId', 'name phone email city vehicleType outstandingCash cashCollected totalCodCollected')
      .sort({ createdAt: -1 })
      .lean();

    // Summary calculations across all settlements and captains
    const [captainsSummary, pendingAgg, approvedAgg] = await Promise.all([
      Captain.aggregate([
        { $match: captainScopeFilter(scope) },
        {
          $group: {
            _id: null,
            totalOutstanding: { $sum: '$outstandingCash' },
            totalCod: { $sum: '$totalCodCollected' },
            totalCash: { $sum: '$cashCollected' },
          },
        },
      ]).catch(() => []),
      CaptainCashSettlement.aggregate([
        { $match: withScope(scopedCaptainIds ? { captainId: { $in: scopedCaptainIds } } : {}, { status: 'PENDING' }) },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]).catch(() => []),
      CaptainCashSettlement.aggregate([
        { $match: withScope(scopedCaptainIds ? { captainId: { $in: scopedCaptainIds } } : {}, { status: 'APPROVED' }) },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]).catch(() => []),
    ]);

    const summary = {
      totalOutstanding: Number((captainsSummary[0]?.totalOutstanding || 0).toFixed(2)),
      totalCodCollected: Number((captainsSummary[0]?.totalCod || captainsSummary[0]?.totalCash || 0).toFixed(2)),
      pendingSettlementAmount: Number((pendingAgg[0]?.total || 0).toFixed(2)),
      pendingSettlementCount: pendingAgg[0]?.count || 0,
      approvedSettlementAmount: Number((approvedAgg[0]?.total || 0).toFixed(2)),
      approvedSettlementCount: approvedAgg[0]?.count || 0,
    };

    res.json({
      success: true,
      settlements,
      summary,
    });
  } catch (error) {
    next(error);
  }
};

export const processCaptainCashSettlement = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, adminRemarks = '' } = req.body;

    if (!['APPROVE', 'REJECT'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action. Must be APPROVE or REJECT.' });
    }

    const isMongoId = mongoose.Types.ObjectId.isValid(id);
    const query = isMongoId ? { $or: [{ _id: id }, { settlementId: id }] } : { settlementId: id };

    const settlement = await CaptainCashSettlement.findOne(query);
    if (!settlement) {
      return res.status(404).json({ success: false, message: 'Settlement request not found' });
    }

    if (settlement.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: `This settlement request is already ${settlement.status}.` });
    }

    const captain = await Captain.findById(settlement.captainId);
    if (captain && !captainInScope(req.scope, captain)) {
      return res.status(404).json({ success: false, message: 'Settlement request not found' });
    }
    if (!captain) {
      return res.status(404).json({ success: false, message: 'Captain associated with this settlement was not found' });
    }

    const now = new Date();
    settlement.processedAt = now;
    settlement.processedBy = req.user?.id || req.user?._id || null;
    settlement.adminRemarks = adminRemarks || (action === 'APPROVE' ? 'Approved by Administrator' : 'Rejected by Administrator');

    if (action === 'APPROVE') {
      const settleAmount = Number(settlement.amount);
      const currentOutstanding = Number(captain.outstandingCash || 0);

      // Deduct from captain's outstanding cash
      const newOutstanding = Math.max(0, Number((currentOutstanding - settleAmount).toFixed(2)));
      captain.outstandingCash = newOutstanding;
      await captain.save();

      settlement.status = 'APPROVED';
      settlement.outstandingBefore = currentOutstanding;
      settlement.outstandingAfter = newOutstanding;
      await settlement.save();

      // COD cash handed in by the captain: queue it for the cash / bank account it was received into
      try {
        const { queueUnlinked, brandForCaptain } = await import('../services/treasuryInbox.js');
        await queueUnlinked({
          brandId: await brandForCaptain(captain), source: 'COD_CASH', sourceRef: String(settlement.settlementId || settlement._id),
          amountPaise: Math.round(settleAmount * 100), direction: 'CREDIT', description: `COD cash handed in by ${captain.name || 'captain'} (${settlement.settlementId || ''})`,
          date: now, suggestedCategory: 'COD Collection',
        });
      } catch (err) {
        console.warn('[Treasury] Could not queue COD cash settlement:', err.message);
      }

      // Record in Platform Central Ledger
      try {
        await PlatformLedger.create({
          transactionId: `TXN-LED-SET-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
          category: 'CAPTAIN_CASH_SETTLEMENT',
          type: 'CREDIT',
          amount: settleAmount,
          source: 'CAPTAIN',
          destination: 'PLATFORM_TREASURY',
          entityType: 'CAPTAIN',
          entityId: String(captain._id),
          entityName: captain.name || 'Captain',
          referenceModel: 'CaptainCashSettlement',
          referenceId: settlement.settlementId,
          referenceObjId: settlement._id,
          status: 'SUCCESS',
          balanceBefore: currentOutstanding,
          balanceAfter: newOutstanding,
          description: `COD Cash Settlement #${settlement.settlementId} verified and settled (Amount: ₹${settleAmount})`,
          metadata: { settlementId: settlement.settlementId, amount: settleAmount, paymentMode: settlement.paymentMode },
        });
      } catch (ledErr) {
        console.warn('[PlatformLedger] Failed to log settlement:', ledErr.message);
      }

      // Notify captain
      try {
        await CaptainNotification.create({
          captainId: captain._id,
          type: 'PAYMENT',
          title: 'Cash Settlement Approved',
          message: `Your COD cash settlement of ₹${settleAmount.toFixed(2)} (#${settlement.settlementId}) has been verified and approved. Remaining outstanding: ₹${newOutstanding.toFixed(2)}.`,
          amount: settleAmount,
          icon: 'verified',
        });
      } catch (notifErr) {
        console.warn('[CaptainNotification] Settlement notice failed:', notifErr.message);
      }

      return res.json({
        success: true,
        message: `Settlement #${settlement.settlementId} approved. ₹${settleAmount.toFixed(2)} deducted from captain's outstanding cash balance.`,
        settlement,
        captain: {
          _id: captain._id,
          outstandingCash: captain.outstandingCash,
        },
      });
    } else {
      // REJECT
      settlement.status = 'REJECTED';
      await settlement.save();

      // Notify captain
      try {
        await CaptainNotification.create({
          captainId: captain._id,
          type: 'PAYMENT',
          title: 'Cash Settlement Rejected',
          message: `Your COD cash settlement request of ₹${settlement.amount.toFixed(2)} (#${settlement.settlementId}) was rejected. Reason: ${adminRemarks || 'Verification unsuccessful'}.`,
          amount: settlement.amount,
          icon: 'cancel',
        });
      } catch (notifErr) {
        console.warn('[CaptainNotification] Settlement reject notice failed:', notifErr.message);
      }

      return res.json({
        success: true,
        message: `Settlement #${settlement.settlementId} has been rejected.`,
        settlement,
      });
    }
  } catch (error) {
    console.error('[processCaptainCashSettlement ERROR]', error);
    next(error);
  }
};


