/**
 * CGST / SGST / IGST on purchases. Supplier and buyer in the same state: half CGST, half SGST. Different states: all IGST.
 * The total GST is never changed here, only divided. When either state is unknown nothing is guessed: all three stay null.
 */
export const STATE_CODES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar',
  11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand',
  21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra & Nagar Haveli and Daman & Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa',
  31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman & Nicobar', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other Territory',
};

export const cleanGstin = (v) => String(v ?? '').replace(/\s+/g, '').toUpperCase();
const GSTIN_RX = /^\d{2}[A-Z0-9]{13}$/;
export const validState = (v) => Object.prototype.hasOwnProperty.call(STATE_CODES, String(v || ''));
/** The state code in a GSTIN ('' when the GSTIN is missing or not usable). */
export const stateOfGstin = (gstin) => { const g = cleanGstin(gstin); return GSTIN_RX.test(g) && validState(g.slice(0, 2)) ? g.slice(0, 2) : ''; };

/** Reads the supplier part of a request. A GSTIN decides the state; without one the chosen state is used. */
export const readSupplierState = (body = {}) => {
  const supplierGstin = cleanGstin(body.supplierGstin);
  if (supplierGstin && !stateOfGstin(supplierGstin)) return { error: 'The supplier GSTIN is not valid. It has 15 characters and starts with the 2-digit state code.' };
  const chosen = String(body.supplierStateCode || '').trim();
  if (!supplierGstin && chosen && !validState(chosen)) return { error: 'Choose a valid supplier state.' };
  return { supplierGstin, supplierStateCode: stateOfGstin(supplierGstin) || chosen };
};
export const SUPPLIER_STATE_REQUIRED = 'Enter the supplier GSTIN or choose the supplier state, so CGST/SGST or IGST can be decided.';

/**
 * Divide several GST amounts (in paise). Returns one {cgstPaise, sgstPaise, igstPaise} per amount.
 * An odd paisa goes to CGST and SGST in turn, so their totals never differ by more than 1 paisa.
 */
export const splitGstList = (amounts, supplierState, buyerState) => {
  if (!validState(supplierState) || !validState(buyerState)) return amounts.map(() => ({ cgstPaise: null, sgstPaise: null, igstPaise: null }));
  if (String(supplierState) !== String(buyerState)) return amounts.map((a) => ({ cgstPaise: 0, sgstPaise: 0, igstPaise: a || 0 }));
  let extraToCgst = true;
  return amounts.map((a) => {
    const total = a || 0;
    let cgstPaise = Math.floor(total / 2);
    if (total % 2) { if (extraToCgst) cgstPaise += 1; extraToCgst = !extraToCgst; }
    return { cgstPaise, sgstPaise: total - cgstPaise, igstPaise: 0 };
  });
};
export const splitGst = (amount, supplierState, buyerState) => splitGstList([amount], supplierState, buyerState)[0];
export const sumSplit = (list) => (list.every((x) => x.cgstPaise === null)
  ? { cgstPaise: null, sgstPaise: null, igstPaise: null }
  : list.reduce((t, x) => ({ cgstPaise: t.cgstPaise + (x.cgstPaise || 0), sgstPaise: t.sgstPaise + (x.sgstPaise || 0), igstPaise: t.igstPaise + (x.igstPaise || 0) }), { cgstPaise: 0, sgstPaise: 0, igstPaise: 0 }));
