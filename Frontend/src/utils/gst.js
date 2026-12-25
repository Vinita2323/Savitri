/** HSN code and GST rate helpers shared by product forms, purchase entry and purchase reports. */
export const GST_RATES = ['0', '3', '5', '12', '18', '28'];
export const cleanHsnInput = (v) => String(v || '').replace(/\D/g, '').slice(0, 8);
export const validHsn = (v) => /^\d{4,8}$/.test(String(v || ''));
/** A product's stored rate ('5%', '12% GST', '') as plain digits, or '' when there is none. */
export const rateDigits = (v) => (String(v ?? '').match(/^\s*(\d{1,3}(?:\.\d{1,2})?)/)?.[1] ?? '');
export const validRate = (v) => /^\d{1,3}(\.\d{1,2})?$/.test(String(v ?? '')) && Number(v) <= 100;
/** '-' means no GST was recorded on that purchase, which is different from 0%. */
export const rateText = (v) => (v === null || v === undefined || v === '' ? '—' : `${Number(v)}%`);
/** Several lines of one purchase as one label: "5%, 18%" or "0713, 1006" ('—' when none). */
export const ratesOf = (lines) => [...new Set(lines.map((l) => l.gstPercent).filter((r) => r !== null && r !== undefined))].sort((a, b) => a - b).map((r) => `${r}%`).join(', ') || '—';
export const hsnOf = (lines) => [...new Set(lines.map((l) => l.hsnCode).filter(Boolean))].join(', ') || '—';

// State codes are the first 2 digits of a GSTIN. The server makes the real decision; these only preview it.
export const STATE_CODES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar',
  11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand',
  21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra & Nagar Haveli and Daman & Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa',
  31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman & Nicobar', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other Territory',
};
export const STATE_OPTIONS = Object.entries(STATE_CODES).sort((a, b) => a[1].localeCompare(b[1]));
export const cleanGstinInput = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
export const stateOfGstin = (v) => { const g = cleanGstinInput(v); return g.length === 15 && /^\d{2}/.test(g) && STATE_CODES[g.slice(0, 2)] ? g.slice(0, 2) : ''; };
/** CGST / SGST / IGST of a GST amount in paise; null when a state is not known. */
export const splitPreview = (paise, supplierState, buyerState) => {
  if (!supplierState || !buyerState) return null;
  if (supplierState !== buyerState) return { cgst: 0, sgst: 0, igst: paise };
  const cgst = Math.ceil(paise / 2);
  return { cgst, sgst: paise - cgst, igst: 0 };
};

/** GST in rupees on a rupee amount, worked out in whole paise (same rounding as the server). */
export const gstRupees = (amount, rate) => Math.round((Math.round(Number(amount || 0) * 100) * Math.round(Number(rate || 0) * 100)) / 10000) / 100;
