/**
 * Brand gating for admin APIs that show platform-wide data to unrestricted staff. Only a brand-RESTRICTED admin is affected:
 * a Super Admin and an all-brand admin keep exactly the behaviour they had.
 */
import { resolveBrandScope, canAccessAllBrands, getScopedSellerIds, getScopedCaptainIds, getScopedUserIds } from '../middleware/scopeMiddleware.js';

export const isRestrictedAdmin = async (user) => String(user?.role || '') === 'admin' && !(await canAccessAllBrands(user));

/** The single brand a request names (same order of precedence as resolveBrandScope), or '' for All Brands / none. */
export const requestedBrand = (req) => {
  const raw = [req.query?.brandId, req.headers?.['x-brand-id'], req.query?.region, req.headers?.['x-region-id'], req.body?.brandId].find(Boolean);
  const value = typeof raw === 'string' ? raw.trim() : '';
  return value && value !== '*' && value.toUpperCase() !== 'ALL' ? value : '';
};

/**
 * An admin who may see every brand but picked ONE of them in the header: from then on the request is limited to that brand,
 * exactly like a restricted admin's. Super Admin is never affected, and "All Brands" (no brand named) stays the combined view.
 */
const isPinnedAllBrandAdmin = async (req) =>
  String(req.user?.role || '') === 'admin' && Boolean(requestedBrand(req)) && !(await isRestrictedAdmin(req.user));

/** Middleware: a restricted admin (or an all-brand admin who picked a brand) is pinned to the selected, authorised brand (req.restricted = true, req.scope set). */
export const scopeRestrictedAdmin = async (req, res, next) => {
  try {
    if (!(await isRestrictedAdmin(req.user)) && !(await isPinnedAllBrandAdmin(req))) return next();
    return resolveBrandScope(req, res, (err) => {
      if (err) return next(err);
      req.restricted = true;
      return next();
    });
  } catch (error) {
    return next(error);
  }
};

/** Middleware for routers that already ran resolveBrandScope: marks restricted admins, and all-brand admins who picked one brand. */
export const markRestrictedAdmin = async (req, res, next) => {
  try {
    req.restricted =
      (await isRestrictedAdmin(req.user)) ||
      (String(req.user?.role || '') === 'admin' && Boolean(req.scope) && !req.scope.isAll);
    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * Creating or changing a brand's records needs ONE brand selected. An admin viewing "All Brands" (the combined, read-only view)
 * is told to pick a brand first. Runs after resolveBrandScope; reads, Super Admin and restricted admins pass through unchanged.
 */
export const requireBrandForWrite = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (String(req.user?.role || '') !== 'admin') return next();
  if (req.scope?.isAll) {
    return res.status(400).json({
      success: false,
      code: 'BRAND_SELECTION_REQUIRED',
      message: 'Select a brand in the header drop-down first. "All Brands" is a combined view only; records are created and changed inside one brand.',
    });
  }
  return next();
};

// All of these fail closed: no match means an empty list, never "no filter".
export const brandSellerIds = async (req) => (await getScopedSellerIds(req.scope)) || [];
export const brandCaptainIds = async (req) => (await getScopedCaptainIds(req.scope)) || [];
export const brandUserIds = async (req) => (await getScopedUserIds(req.scope)) || [];
export const includesId = (list, id) => Boolean(id) && list.some((x) => String(x) === String(id?._id || id));
