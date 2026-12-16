/**
 * Which brand a signed-in seller or captain belongs to, for the brand's own Help & Support page (contacts and FAQs).
 * Returns the brand slug (Brand.brandId) or '' when the caller has no brand (anonymous, customer, or not attributable):
 * those callers see the platform-wide defaults.
 */
import mongoose from 'mongoose';
import Brand from '../models/Brand.model.js';
import Seller from '../models/Seller.model.js';
import Captain from '../models/Captain.model.js';
import { getCityRegex } from '../middleware/scopeMiddleware.js';

/** The one brand operating in a city, or '' when there is none or several (ambiguous: never guess). */
const onlyBrandInCity = async (city) => {
  const re = getCityRegex(city);
  if (!re) return '';
  const brands = await Brand.find({ city: re }).select('brandId').limit(2).lean();
  return brands.length === 1 ? brands[0].brandId || '' : '';
};

export const supportBrandIdForCaller = async (req) => {
  try {
    const role = String(req.user?.role || '');
    const id = req.user?.id;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) return '';

    if (role === 'seller') {
      const seller = await Seller.findById(id).select('brandId brand warehouseLocation.city').lean();
      if (!seller) return '';
      if (seller.brandId) return seller.brandId;
      if (seller.brand) {
        const brand = await Brand.findById(seller.brand).select('brandId').lean();
        if (brand?.brandId) return brand.brandId;
      }
      return onlyBrandInCity(seller.warehouseLocation?.city);
    }

    if (role === 'captain') {
      // captains carry no brand of their own: they belong to the brand of the city they operate in
      const captain = await Captain.findById(id).select('city workingArea.city').lean();
      if (!captain) return '';
      return onlyBrandInCity(captain.city || captain.workingArea?.city);
    }
  } catch (error) {
    console.warn('[supportBrand] could not resolve caller brand:', error?.message);
  }
  return '';
};

/** Mongo filter for records shared by every brand (no brandId). */
export const PLATFORM_WIDE = { $or: [{ brandId: { $exists: false } }, { brandId: '' }, { brandId: null }] };
