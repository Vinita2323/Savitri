/** HSN code and GST rules shared by product forms, purchase entry and purchase reports. */
export const HSN_RX = /^\d{4,8}$/;
export const HSN_REQUIRED = 'Enter the HSN code (4 to 8 digits).';
export const cleanHsn = (v) => String(v ?? '').replace(/\s+/g, '');

/** '' / missing -> null (not given); a valid 0-100 rate -> number; anything else -> undefined (invalid). */
export const parseGstRate = (v) => {
  const s = String(v ?? '').replace('%', '').trim();
  if (s === '') return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s) || Number(s) > 100) return undefined;
  return Number(s);
};

/** GST in rupees on a rupee amount, worked out in whole paise. */
export const gstOn = (rupees, rate) => Math.round((Math.round(Number(rupees) * 100) * Math.round((Number(rate) || 0) * 100)) / 10000) / 100;

/** The rates of several lines as one label, e.g. "5%, 18%" ('' when none was recorded). */
export const rateLabel = (rates) => [...new Set(rates.filter((r) => r !== null && r !== undefined))].sort((a, b) => a - b).map((r) => `${r}%`).join(', ');
export const hsnLabel = (codes) => [...new Set(codes.filter(Boolean))].join(', ');

/** A product with no HSN code keeps the one typed on a purchase. A code already on the product is never overwritten. */
export const fillProductHsn = (Product, id, hsnCode) =>
  Product.updateOne({ _id: id, $or: [{ hsnCode: '' }, { hsnCode: null }, { hsnCode: { $exists: false } }] }, { $set: { hsnCode } });
