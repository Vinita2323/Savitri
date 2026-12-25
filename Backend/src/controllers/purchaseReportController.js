import mongoose from 'mongoose';
import { unitLabel } from '../utils/unitLabel.js';
import Product from '../models/Product.model.js';
import { hsnLabel, rateLabel } from '../utils/gstFields.js';
import { round3 } from '../utils/quantity.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import Seller from '../models/Seller.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import PurchaseHead from '../models/PurchaseHead.model.js';
import PurchaseSubHead from '../models/PurchaseSubHead.model.js';
import { istStart, istEnd, isValidDay } from '../utils/reportPeriods.js';
import { scopedSellerIds } from './sellerPurchaseController.js';

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round2 = (n) => Number(Number(n || 0).toFixed(2));
const day = (v, end = false) => (isValidDay(v) ? (end ? istEnd(v) : istStart(v)) : null);
const paiseToInr = (p) => round2((Number(p) || 0) / 100);
const inrToPaise = (r) => Math.round((Number(r) || 0) * 100);

const applyHeadFilters = (match, q) => {
  if (q.purchaseHeadId === 'UNCATEGORIZED') {
    match.purchaseHead = null;
  } else if (q.purchaseHeadId && isId(q.purchaseHeadId)) {
    match.purchaseHead = new mongoose.Types.ObjectId(String(q.purchaseHeadId));
  }

  if (q.purchaseSubHeadId === 'UNCATEGORIZED') {
    match.purchaseSubHead = null;
  } else if (q.purchaseSubHeadId && isId(q.purchaseSubHeadId)) {
    match.purchaseSubHead = new mongoose.Types.ObjectId(String(q.purchaseSubHeadId));
  }
};

const applyDateFilter = (match, q) => {
  const from = day(q.from);
  const to = day(q.to, true);
  if (from || to) {
    match.purchaseDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  }
};

/**
 * Core aggregation shared between Super Admin and Admin categorized purchase reports.
 * Always counts RECORDED purchases only.
 */
export const buildCategorizedReport = async ({
  source = 'all',
  query = {},
  adminMatchExtra = {},
  sellerMatchExtra = {},
}) => {
  const normalizedSource = ['admin', 'seller', 'all'].includes(String(source || '').toLowerCase())
    ? String(source).toLowerCase()
    : 'all';

  const includeAdmin = normalizedSource === 'all' || normalizedSource === 'admin';
  const includeSeller = normalizedSource === 'all' || normalizedSource === 'seller';

  const search = String(query.search || '').trim().slice(0, 80);
  const searchRx = search ? new RegExp(esc(search), 'i') : null;

  const adminMatch = { status: 'RECORDED', ...adminMatchExtra };
  applyDateFilter(adminMatch, query);
  applyHeadFilters(adminMatch, query);
  if (query.adminId && isId(query.adminId)) {
    adminMatch.adminId = new mongoose.Types.ObjectId(String(query.adminId));
  }
  if (searchRx) {
    adminMatch.$or = [
      { purchaseId: searchRx },
      { supplierName: searchRx },
      { purchaseHeadName: searchRx },
      { purchaseSubHeadName: searchRx },
      { 'lines.productName': searchRx },
      { 'lines.sku': searchRx },
    ];
  }

  const sellerMatch = { status: 'RECORDED', ...sellerMatchExtra };
  applyDateFilter(sellerMatch, query);
  applyHeadFilters(sellerMatch, query);
  if (query.sellerId && isId(query.sellerId)) {
    sellerMatch.sellerId = new mongoose.Types.ObjectId(String(query.sellerId));
  }
  if (searchRx) {
    sellerMatch.$or = [
      { purchaseId: searchRx },
      { supplierName: searchRx },
      { purchaseHeadName: searchRx },
      { purchaseSubHeadName: searchRx },
      { productName: searchRx },
      { sku: searchRx },
    ];
  }

  const [allHeads, allSubs, adminRows, sellerRows] = await Promise.all([
    PurchaseHead.find().select('name code status').lean(),
    PurchaseSubHead.find().select('headId name code status').lean(),
    includeAdmin
      ? AdminPurchase.find(adminMatch)
          .select('purchaseId purchaseDate adminName supplierName invoiceNumber purchaseHead purchaseHeadName purchaseSubHead purchaseSubHeadName totalQuantity subtotalPaise gstPaise additionalExpensesPaise discountPaise finalPaise lines')
          .lean()
      : Promise.resolve([]),
    includeSeller
      ? SellerPurchase.find(sellerMatch)
          .select('purchaseId purchaseDate sellerId supplierName invoiceNumber purchaseHead purchaseHeadName purchaseSubHead purchaseSubHeadName product productName sku variantSku variantTitle unit quantity totalAmount hsnCode gstPercent gstAmount cgstPaise sgstPaise igstPaise')
          .lean()
      : Promise.resolve([]),
  ]);

  const productIds = [...new Set([...adminRows.flatMap((r) => (r.lines || []).map((l) => l.product)), ...sellerRows.map((r) => r.product)].filter(Boolean).map(String))];
  const productHsn = new Map((productIds.length ? await Product.find({ _id: { $in: productIds } }).select('hsnCode').lean() : []).map((x) => [String(x._id), x.hsnCode || '']));
  const sellerIdsUsed = [...new Set(sellerRows.map((r) => r.sellerId).filter(Boolean).map(String))];
  const sellerNameMap = new Map((sellerIdsUsed.length ? await Seller.find({ _id: { $in: sellerIdsUsed } }).select('businessName').lean() : []).map((x) => [String(x._id), x.businessName || 'Seller']));
  const dayOf = (d) => (d ? new Date(new Date(d).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) : '');

  const headNameMap = new Map(allHeads.map((h) => [String(h._id), h.name]));
  const subNameMap = new Map(allSubs.map((s) => [String(s._id), s.name]));

  const resolveHead = (doc) => {
    const id = doc.purchaseHead ? String(doc.purchaseHead) : 'UNCATEGORIZED';
    const name = id === 'UNCATEGORIZED' ? 'Uncategorized' : headNameMap.get(id) || doc.purchaseHeadName || 'Uncategorized';
    return { id, name };
  };

  const resolveSubHead = (doc) => {
    const id = doc.purchaseSubHead ? String(doc.purchaseSubHead) : 'UNCATEGORIZED';
    const name = id === 'UNCATEGORIZED' ? 'Uncategorized' : subNameMap.get(id) || doc.purchaseSubHeadName || 'Uncategorized';
    return { id, name };
  };

  const headMap = new Map();
  const subMap = new Map();
  const productMap = new Map();

  const ensureHead = (head) => {
    if (!headMap.has(head.id)) {
      headMap.set(head.id, {
        headId: head.id,
        headName: head.name,
        purchaseCount: 0,
        totalQuantity: 0,
        totalPaise: 0,
        adjustmentsPaise: 0,
        adminPurchaseCount: 0,
        adminQuantity: 0,
        adminPaise: 0,
        sellerPurchaseCount: 0,
        sellerQuantity: 0,
        sellerPaise: 0,
        _productIds: new Set(),
        _subKeys: new Set(),
      });
    }
    return headMap.get(head.id);
  };

  const ensureSubHead = (head, sub) => {
    const key = `${head.id}::${sub.id}`;
    if (!subMap.has(key)) {
      subMap.set(key, {
        key,
        subHeadId: sub.id,
        subHeadName: sub.name,
        headId: head.id,
        headName: head.name,
        purchaseCount: 0,
        totalQuantity: 0,
        totalPaise: 0,
        adjustmentsPaise: 0,
        adminPurchaseCount: 0,
        adminQuantity: 0,
        adminPaise: 0,
        sellerPurchaseCount: 0,
        sellerQuantity: 0,
        sellerPaise: 0,
        _productIds: new Set(),
      });
    }
    return subMap.get(key);
  };

  const ensureProduct = (head, sub, pInfo) => {
    const pid = pInfo.productId || pInfo.productName;
    const key = `${head.id}::${sub.id}::${pid}`;
    if (!productMap.has(key)) {
      productMap.set(key, {
        key,
        productId: pInfo.productId || '',
        productName: pInfo.productName || 'Unknown Product',
        sku: pInfo.sku || '',
        unit: unitLabel(pInfo.unit),
        headId: head.id,
        headName: head.name,
        subHeadId: sub.id,
        subHeadName: sub.name,
        purchaseCount: 0,
        totalQuantity: 0,
        totalPaise: 0,
        adminQuantity: 0,
        adminPaise: 0,
        sellerQuantity: 0,
        sellerPaise: 0,
        gstPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        _hsn: [],
        _rates: [],
        _purchaseIds: new Set(),
        _entries: [],
      });
    }
    return productMap.get(key);
  };

  const distinctProducts = new Set();
  let totalAdminPaise = 0;
  let totalAdminQty = 0;
  let totalSellerPaise = 0;
  let totalSellerQty = 0;

  // 1) Process Admin Purchases (multi-line)
  for (const p of adminRows) {
    const head = resolveHead(p);
    const sub = resolveSubHead(p);
    const hRec = ensureHead(head);
    const sRec = ensureSubHead(head, sub);
    hRec._subKeys.add(sRec.key);

    const purchaseLevelSearchHit =
      !searchRx ||
      searchRx.test(p.purchaseId || '') ||
      searchRx.test(p.supplierName || '') ||
      searchRx.test(head.name) ||
      searchRx.test(sub.name);

    const matchedLines = (p.lines || []).filter((line) => {
      if (purchaseLevelSearchHit) return true;
      return searchRx.test(line.productName || '') || searchRx.test(line.sku || '') || searchRx.test(line.variantSku || '');
    });
    if (matchedLines.length === 0) continue;

    const finalPaise = purchaseLevelSearchHit
      ? Number(p.finalPaise) || 0
      : matchedLines.reduce((t, l) => t + (Number(l.subtotalPaise) || 0) + (Number(l.gstPaise) || 0), 0);
    const adjPaise = purchaseLevelSearchHit ? (Number(p.additionalExpensesPaise) || 0) - (Number(p.discountPaise) || 0) : 0;
    const qty = purchaseLevelSearchHit
      ? Number(p.totalQuantity) || 0
      : matchedLines.reduce((t, l) => t + (Number(l.quantity) || 0), 0);

    hRec.purchaseCount += 1;
    hRec.totalQuantity += qty;
    hRec.totalPaise += finalPaise;
    hRec.adjustmentsPaise += adjPaise;
    hRec.adminPurchaseCount += 1;
    hRec.adminQuantity += qty;
    hRec.adminPaise += finalPaise;

    sRec.purchaseCount += 1;
    sRec.totalQuantity += qty;
    sRec.totalPaise += finalPaise;
    sRec.adjustmentsPaise += adjPaise;
    sRec.adminPurchaseCount += 1;
    sRec.adminQuantity += qty;
    sRec.adminPaise += finalPaise;

    totalAdminPaise += finalPaise;
    totalAdminQty += qty;

    for (const line of matchedLines) {
      const productId = line.product ? String(line.product) : '';
      const lineName = line.productName || 'Unknown Product';
      const lineQty = Number(line.quantity) || 0;
      const linePaise = (Number(line.subtotalPaise) || 0) + (Number(line.gstPaise) || 0);
      const pr = ensureProduct(head, sub, {
        productId,
        productName: lineName,
        sku: line.variantSku || line.sku || '',
        unit: unitLabel(line.unit),
      });
      if (!pr.sku && (line.variantSku || line.sku)) pr.sku = line.variantSku || line.sku;
      if (!pr.unit) pr.unit = unitLabel(line.unit);

      const lineHsn = line.hsnCode || productHsn.get(productId) || '';
      const lineRate = (Number(line.gstPercentX100) || 0) / 100;
      pr._hsn.push(lineHsn);
      pr._rates.push(lineRate);
      pr.gstPaise += Number(line.gstPaise) || 0;
      pr.cgstPaise += line.cgstPaise || 0;
      pr.sgstPaise += line.sgstPaise || 0;
      pr.igstPaise += line.igstPaise || 0;
      pr.totalQuantity += lineQty;
      pr.totalPaise += linePaise;
      pr.adminQuantity += lineQty;
      pr.adminPaise += linePaise;
      if (!pr._purchaseIds.has(String(p._id))) {
        pr._purchaseIds.add(String(p._id));
        pr.purchaseCount += 1;
      }
      pr._entries.push({ id: String(p._id), purchaseId: p.purchaseId, date: dayOf(p.purchaseDate), by: 'admin', buyer: p.adminName || 'Admin', supplier: p.supplierName || '', invoiceNo: p.invoiceNumber || '', quantity: lineQty, amount: paiseToInr(linePaise), hsnCode: lineHsn, gstPercent: lineRate, gst: paiseToInr(Number(line.gstPaise) || 0), cgst: line.cgstPaise == null ? null : paiseToInr(line.cgstPaise), sgst: line.sgstPaise == null ? null : paiseToInr(line.sgstPaise), igst: line.igstPaise == null ? null : paiseToInr(line.igstPaise) });

      const prodIdentity = productId || lineName;
      distinctProducts.add(prodIdentity);
      hRec._productIds.add(prodIdentity);
      sRec._productIds.add(prodIdentity);
    }
  }

  // 2) Process Seller Purchases (single product per record)
  for (const p of sellerRows) {
    const head = resolveHead(p);
    const sub = resolveSubHead(p);
    const hRec = ensureHead(head);
    const sRec = ensureSubHead(head, sub);
    hRec._subKeys.add(sRec.key);

    const amountPaise = inrToPaise(p.totalAmount);
    const qty = Number(p.quantity) || 0;

    hRec.purchaseCount += 1;
    hRec.totalQuantity += qty;
    hRec.totalPaise += amountPaise;
    hRec.sellerPurchaseCount += 1;
    hRec.sellerQuantity += qty;
    hRec.sellerPaise += amountPaise;

    sRec.purchaseCount += 1;
    sRec.totalQuantity += qty;
    sRec.totalPaise += amountPaise;
    sRec.sellerPurchaseCount += 1;
    sRec.sellerQuantity += qty;
    sRec.sellerPaise += amountPaise;

    totalSellerPaise += amountPaise;
    totalSellerQty += qty;

    const productId = p.product ? String(p.product) : '';
    const pr = ensureProduct(head, sub, {
      productId,
      productName: p.productName,
      sku: p.variantSku || p.sku || '',
      unit: unitLabel(p.unit),
    });
    if (!pr.sku && (p.variantSku || p.sku)) pr.sku = p.variantSku || p.sku;
    if (!pr.unit) pr.unit = unitLabel(p.unit);

    const hsnCode = p.hsnCode || productHsn.get(productId) || '';
    pr._hsn.push(hsnCode);
    pr._rates.push(p.gstPercent ?? null);
    pr.gstPaise += inrToPaise(p.gstAmount || 0);
    pr.cgstPaise += p.cgstPaise || 0;
    pr.sgstPaise += p.sgstPaise || 0;
    pr.igstPaise += p.igstPaise || 0;
    pr.totalQuantity += qty;
    pr.totalPaise += amountPaise;
    pr.sellerQuantity += qty;
    pr.sellerPaise += amountPaise;
    if (!pr._purchaseIds.has(String(p._id))) {
      pr._purchaseIds.add(String(p._id));
      pr.purchaseCount += 1;
    }
    pr._entries.push({ id: String(p._id), purchaseId: p.purchaseId, date: dayOf(p.purchaseDate), by: 'seller', buyer: sellerNameMap.get(String(p.sellerId)) || 'Seller', supplier: p.supplierName || '', invoiceNo: p.invoiceNumber || '', quantity: qty, amount: paiseToInr(amountPaise), hsnCode, gstPercent: p.gstPercent ?? null, gst: p.gstPercent == null ? null : Number(p.gstAmount) || 0, cgst: p.cgstPaise == null ? null : paiseToInr(p.cgstPaise), sgst: p.sgstPaise == null ? null : paiseToInr(p.sgstPaise), igst: p.igstPaise == null ? null : paiseToInr(p.igstPaise) });

    const prodIdentity = productId || p.productName;
    distinctProducts.add(prodIdentity);
    hRec._productIds.add(prodIdentity);
    sRec._productIds.add(prodIdentity);
  }

  const shapeProduct = (pr) => ({
    productId: pr.productId,
    productName: pr.productName,
    sku: pr.sku,
    unit: pr.unit,
    hsnCode: hsnLabel(pr._hsn),
    gstRate: rateLabel(pr._rates),
    gstAmount: paiseToInr(pr.gstPaise),
    cgst: paiseToInr(pr.cgstPaise),
    sgst: paiseToInr(pr.sgstPaise),
    igst: paiseToInr(pr.igstPaise),
    headId: pr.headId,
    headName: pr.headName,
    subHeadId: pr.subHeadId,
    subHeadName: pr.subHeadName,
    purchaseCount: pr.purchaseCount,
    totalQuantity: round3(pr.totalQuantity),
    totalAmount: paiseToInr(pr.totalPaise),
    adminQuantity: pr.adminQuantity,
    adminAmount: paiseToInr(pr.adminPaise),
    sellerQuantity: pr.sellerQuantity,
    sellerAmount: paiseToInr(pr.sellerPaise),
    entries: pr._entries.sort((a, b) => (a.date < b.date ? 1 : -1)),
  });

  const productsFlat = [...productMap.values()]
    .map(shapeProduct)
    .sort((a, b) => b.totalAmount - a.totalAmount || a.productName.localeCompare(b.productName));

  const productsBySubKey = new Map();
  for (const pr of productsFlat) {
    const k = `${pr.headId}::${pr.subHeadId}`;
    if (!productsBySubKey.has(k)) productsBySubKey.set(k, []);
    productsBySubKey.get(k).push(pr);
  }

  const shapeSubHead = (s) => ({
    subHeadId: s.subHeadId,
    subHeadName: s.subHeadName,
    headId: s.headId,
    headName: s.headName,
    purchaseCount: s.purchaseCount,
    totalQuantity: round3(s.totalQuantity),
    totalAmount: paiseToInr(s.totalPaise),
    adjustmentsAmount: paiseToInr(s.adjustmentsPaise),
    adminPurchaseCount: s.adminPurchaseCount,
    adminQuantity: s.adminQuantity,
    adminAmount: paiseToInr(s.adminPaise),
    sellerPurchaseCount: s.sellerPurchaseCount,
    sellerQuantity: s.sellerQuantity,
    sellerAmount: paiseToInr(s.sellerPaise),
    productCount: s._productIds.size,
  });

  const subHeadsFlat = [...subMap.values()]
    .map(shapeSubHead)
    .sort((a, b) => b.totalAmount - a.totalAmount || a.subHeadName.localeCompare(b.subHeadName));

  const subHeadsByHead = new Map();
  for (const s of subHeadsFlat) {
    if (!subHeadsByHead.has(s.headId)) subHeadsByHead.set(s.headId, []);
    subHeadsByHead.get(s.headId).push({
      ...s,
      products: productsBySubKey.get(`${s.headId}::${s.subHeadId}`) || [],
    });
  }

  const headsTree = [...headMap.values()]
    .map((h) => ({
      headId: h.headId,
      headName: h.headName,
      purchaseCount: h.purchaseCount,
      totalQuantity: round3(h.totalQuantity),
      totalAmount: paiseToInr(h.totalPaise),
      adjustmentsAmount: paiseToInr(h.adjustmentsPaise),
      adminPurchaseCount: h.adminPurchaseCount,
      adminQuantity: h.adminQuantity,
      adminAmount: paiseToInr(h.adminPaise),
      sellerPurchaseCount: h.sellerPurchaseCount,
      sellerQuantity: h.sellerQuantity,
      sellerAmount: paiseToInr(h.sellerPaise),
      productCount: h._productIds.size,
      subHeadCount: h._subKeys.size,
      subHeads: subHeadsByHead.get(h.headId) || [],
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount || a.headName.localeCompare(b.headName));

  const totalPaise = totalAdminPaise + totalSellerPaise;
  const totalQuantity = totalAdminQty + totalSellerQty;
  const purchaseCount = adminRows.length + sellerRows.length;

  return {
    source: normalizedSource,
    summary: {
      totalAmount: paiseToInr(totalPaise),
      totalQuantity: round3(totalQuantity),
      purchaseCount,
      headCount: headsTree.length,
      subHeadCount: subHeadsFlat.length,
      productCount: distinctProducts.size,
      adminPurchases: {
        purchaseCount: adminRows.length,
        totalQuantity: round3(totalAdminQty),
        totalAmount: paiseToInr(totalAdminPaise),
      },
      sellerPurchases: {
        purchaseCount: sellerRows.length,
        totalQuantity: round3(totalSellerQty),
        totalAmount: paiseToInr(totalSellerPaise),
      },
    },
    heads: headsTree,
    subHeads: subHeadsFlat,
    products: productsFlat,
  };
};

const csvCell = (value) => {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

const sendReportCsv = (res, report, filenamePrefix) => {
  const head = [
    'Purchase Head',
    'Purchase Sub-Head',
    'Product Name',
    'SKU',
    'HSN Code',
    'GST Rate',
    'CGST (INR)',
    'SGST (INR)',
    'IGST (INR)',
    'GST Amount (INR)',
    'Unit',
    'Purchases',
    'Total Quantity',
    'Total Amount (INR)',
    'Admin Quantity',
    'Admin Amount (INR)',
    'Seller Quantity',
    'Seller Amount (INR)',
  ];
  const lines = [head.map(csvCell).join(',')];
  for (const p of report.products) {
    lines.push(
      [
        p.headName,
        p.subHeadName,
        p.productName,
        p.sku,
        p.hsnCode,
        p.gstRate,
        p.cgst,
        p.sgst,
        p.igst,
        p.gstAmount,
        p.unit,
        p.purchaseCount,
        p.totalQuantity,
        p.totalAmount,
        p.adminQuantity,
        p.adminAmount,
        p.sellerQuantity,
        p.sellerAmount,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv"`);
  return res.status(200).send('\uFEFF' + lines.join('\r\n'));
};

/** GET /api/super-admin/purchase-reports */
export const getSuperAdminCategorizedPurchaseReport = async (req, res, next) => {
  try {
    const sellerIds = await scopedSellerIds(req.scope);
    const adminMatchExtra = req.scope && !req.scope.isAll ? { brandId: req.scope.brandId } : {};
    const sellerMatchExtra = sellerIds ? { sellerId: { $in: sellerIds } } : {};

    const report = await buildCategorizedReport({
      source: req.query.source || 'all',
      query: req.query,
      adminMatchExtra,
      sellerMatchExtra,
    });

    return res.json({
      success: true,
      scope: {
        isAll: Boolean(req.scope?.isAll),
        brandId: req.scope?.brandId || 'ALL',
        brandName: req.scope?.brand?.name || 'All Regions',
      },
      ...report,
    });
  } catch (err) {
    return next(err);
  }
};

/** GET /api/super-admin/purchase-reports/export */
export const exportSuperAdminCategorizedPurchaseReport = async (req, res, next) => {
  try {
    const sellerIds = await scopedSellerIds(req.scope);
    const adminMatchExtra = req.scope && !req.scope.isAll ? { brandId: req.scope.brandId } : {};
    const sellerMatchExtra = sellerIds ? { sellerId: { $in: sellerIds } } : {};

    const report = await buildCategorizedReport({
      source: req.query.source || 'all',
      query: req.query,
      adminMatchExtra,
      sellerMatchExtra,
    });

    return sendReportCsv(res, report, 'purchase-category-report');
  } catch (err) {
    return next(err);
  }
};

/** GET /api/admin-purchases/reports/categorized */
export const getAdminCategorizedPurchaseReport = async (req, res, next) => {
  try {
    const sellerIds = await scopedSellerIds(req.scope);
    const ownBrand = req.restricted ? { brandId: { $in: [req.scope.brandId, '', null] } } : {};
    const adminMatchExtra = {
      adminId: new mongoose.Types.ObjectId(String(req.user.id)),
      ...ownBrand,
    };
    const sellerMatchExtra = sellerIds ? { sellerId: { $in: sellerIds } } : {};

    const report = await buildCategorizedReport({
      source: req.query.source || 'admin',
      query: req.query,
      adminMatchExtra,
      sellerMatchExtra,
    });

    return res.json({ success: true, ...report });
  } catch (err) {
    return next(err);
  }
};

/** GET /api/admin-purchases/reports/categorized/export */
export const exportAdminCategorizedPurchaseReport = async (req, res, next) => {
  try {
    const sellerIds = await scopedSellerIds(req.scope);
    const ownBrand = req.restricted ? { brandId: { $in: [req.scope.brandId, '', null] } } : {};
    const adminMatchExtra = {
      adminId: new mongoose.Types.ObjectId(String(req.user.id)),
      ...ownBrand,
    };
    const sellerMatchExtra = sellerIds ? { sellerId: { $in: sellerIds } } : {};

    const report = await buildCategorizedReport({
      source: req.query.source || 'admin',
      query: req.query,
      adminMatchExtra,
      sellerMatchExtra,
    });

    return sendReportCsv(res, report, 'admin-purchase-category-report');
  } catch (err) {
    return next(err);
  }
};
