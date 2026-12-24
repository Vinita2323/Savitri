/** Purchase quantities may be fractions (5.5 kg), with at most 3 decimals. Money is worked out on whole thousandths. */
export const MAX_QUANTITY = 1000000;

/** "5.5" or 5.5 -> 5500 thousandths. null when it is not a positive quantity with at most 3 decimals. */
export const quantityMilli = (value) => {
  const s = String(value ?? '').trim();
  if (!/^(?=\.?\d)\d*(\.\d{0,3})?$/.test(s)) return null;
  const milli = Math.round(Number(s) * 1000);
  return milli >= 1 && milli <= MAX_QUANTITY * 1000 ? milli : null;
};

/** Removes floating point noise from a sum of quantities (0.1 + 0.2 -> 0.3). */
export const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
