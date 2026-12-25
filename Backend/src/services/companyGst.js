import Brand from '../models/Brand.model.js';
import { stateOfGstin } from '../utils/gstSplit.js';

/**
 * The buyer's own GST state, from the GSTIN saved on the brand (Super Admin > Brands > Legal & Compliance).
 * A purchase with no brand gets a state only when every active brand's GSTIN is from the same state; otherwise ''.
 */
export const companyState = async (brandId = '') => {
  if (brandId) return stateOfGstin((await Brand.findOne({ brandId }).select('gst').lean())?.gst);
  const brands = await Brand.find({ status: 'Active' }).select('gst').lean();
  const states = [...new Set(brands.map((b) => stateOfGstin(b.gst)).filter(Boolean))];
  return states.length === 1 ? states[0] : '';
};

/** The company GSTIN to print for a purchase: its brand's own, or for no brand the one all active brands share ('' otherwise). */
export const companyGstins = async () => {
  const brands = await Brand.find({}).select('brandId gst status').lean();
  const byBrand = new Map(brands.map((b) => [b.brandId, String(b.gst || '').trim().toUpperCase()]));
  const active = [...new Set(brands.filter((b) => b.status === 'Active').map((b) => byBrand.get(b.brandId)).filter(Boolean))];
  return (brandId = '') => (brandId ? byBrand.get(brandId) || '' : active.length === 1 ? active[0] : '');
};
