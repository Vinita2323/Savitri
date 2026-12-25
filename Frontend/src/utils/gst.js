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

/** GST in rupees on a rupee amount, worked out in whole paise (same rounding as the server). */
export const gstRupees = (amount, rate) => Math.round((Math.round(Number(amount || 0) * 100) * Math.round(Number(rate || 0) * 100)) / 10000) / 100;
