import React from 'react';
import { STATE_CODES, STATE_OPTIONS, cleanGstinInput, stateOfGstin } from '../utils/gst';

const LABEL = 'block text-xs font-semibold text-slate-600 mb-1';

/**
 * Supplier GSTIN and state. A full GSTIN fills the state by itself; without one the state is chosen by hand.
 * `buyerState`: pass '' to warn that the buyer's state is unknown; leave it out where that is not known to the screen.
 */
export const SupplierStateFields = ({ gstin, stateCode, buyerState, onChange, inputClass, labelClass = LABEL, warning = 'No company GSTIN for this brand, so CGST / SGST / IGST will not be worked out. Add it in Super Admin > Brands > Edit > Legal & Compliance, or select the brand at the top.' }) => {
  const fromGstin = stateOfGstin(gstin);
  return (
    <>
      <div>
        <label className={labelClass}>Supplier GSTIN</label>
        <input data-testid="gst-gstin" className={inputClass} value={gstin} placeholder="15 characters, if they have one" onChange={(e) => { const v = cleanGstinInput(e.target.value); onChange({ supplierGstin: v, ...(stateOfGstin(v) ? { supplierStateCode: stateOfGstin(v) } : {}) }); }} />
      </div>
      <div>
        <label className={labelClass}>Supplier state</label>
        <select data-testid="gst-state" className={inputClass} value={fromGstin || stateCode} disabled={Boolean(fromGstin)} onChange={(e) => onChange({ supplierStateCode: e.target.value })}>
          <option value="">Select state…</option>
          {STATE_OPTIONS.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
        </select>
        {buyerState === '' && <p className="m-0 mt-1 text-xs text-amber-700" data-testid="gst-nobuyer">{warning}</p>}
        {buyerState && STATE_CODES[buyerState] && <p className="m-0 mt-1 text-xs text-slate-500">Your state: {STATE_CODES[buyerState]}</p>}
      </div>
    </>
  );
};

/** CGST / SGST / IGST under a GST total; nothing when the states were not known. */
export const SplitLines = ({ split, format }) => (split ? (
  <div className="pl-3 text-xs text-slate-500" data-testid="gst-split">
    {['cgst', 'sgst', 'igst'].map((k) => <p key={k} className="m-0 flex justify-between gap-3"><span>{k.toUpperCase()}</span><span>{format(split[k])}</span></p>)}
  </div>
) : null);
