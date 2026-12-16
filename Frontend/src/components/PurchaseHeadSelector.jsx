import React, { useEffect, useMemo, useState } from 'react';
import purchaseHeadService from '../services/purchaseHeadService';

/**
 * Cascading Purchase Head (category) + Sub-Head (subcategory) dropdowns.
 * - For purchase entry forms (`mode="form"`): loads active heads/sub-heads and marks both required.
 * - For filter bars (`mode="filter"`): includes "All Heads" / "All Sub-Heads" (and optional "Uncategorized").
 */
export default function PurchaseHeadSelector({
  headId = '',
  subHeadId = '',
  onChange,
  mode = 'form',
  includeInactive = false,
  includeUncategorized = false,
  disabled = false,
  selectClassName = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500',
  labelClassName = 'mb-1 block text-xs font-semibold text-slate-600',
  headTestId = 'ph-select',
  subHeadTestId = 'psh-select',
  reloadKey = 0,
}) {
  const [heads, setHeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    purchaseHeadService
      .list(includeInactive ? { includeInactive: 1 } : {})
      .then((res) => {
        if (alive) setHeads(res?.heads || []);
      })
      .catch((err) => {
        if (alive) setLoadError(err.message || 'Could not load purchase heads.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [includeInactive, reloadKey]);

  const selectedHead = useMemo(() => heads.find((h) => h.id === headId) || null, [heads, headId]);
  const subHeads = useMemo(() => selectedHead?.subHeads || [], [selectedHead]);

  const isFilter = mode === 'filter';

  const handleHeadChange = (nextHeadId) => {
    const nextHead = heads.find((h) => h.id === nextHeadId) || null;
    onChange?.({
      purchaseHeadId: nextHeadId,
      purchaseHeadName: nextHead?.name || '',
      purchaseSubHeadId: '',
      purchaseSubHeadName: '',
    });
  };

  const handleSubHeadChange = (nextSubHeadId) => {
    const nextSub = subHeads.find((s) => s.id === nextSubHeadId) || null;
    onChange?.({
      purchaseHeadId: headId,
      purchaseHeadName: selectedHead?.name || '',
      purchaseSubHeadId: nextSubHeadId,
      purchaseSubHeadName: nextSub?.name || '',
    });
  };

  return (
    <>
      <div>
        <label className={labelClassName}>{isFilter ? 'Purchase Head' : 'Purchase Head *'}</label>
        <select
          data-testid={headTestId}
          className={selectClassName}
          value={headId}
          disabled={disabled || loading}
          onChange={(e) => handleHeadChange(e.target.value)}
        >
          <option value="">
            {loading
              ? 'Loading heads…'
              : isFilter
                ? 'All Purchase Heads'
                : heads.length === 0
                  ? 'No active Purchase Heads found'
                  : 'Select Purchase Head…'}
          </option>
          {includeUncategorized && isFilter && <option value="UNCATEGORIZED">Uncategorized (Legacy)</option>}
          {heads.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
              {h.code ? ` (${h.code})` : ''}
              {h.status === 'INACTIVE' ? ' [Inactive]' : ''}
            </option>
          ))}
        </select>
        {!isFilter && !loading && !loadError && heads.length === 0 && (
          <p className="m-0 mt-1 text-[11px] text-amber-700">
            No active Purchase Heads available yet. Ask Admin / Super Admin to create one first.
          </p>
        )}
        {loadError && <p className="m-0 mt-1 text-[11px] text-rose-600">{loadError}</p>}
      </div>

      <div>
        <label className={labelClassName}>{isFilter ? 'Purchase Sub-Head' : 'Purchase Sub-Head *'}</label>
        <select
          data-testid={subHeadTestId}
          className={selectClassName}
          value={subHeadId}
          disabled={disabled || loading || !headId || headId === 'UNCATEGORIZED'}
          onChange={(e) => handleSubHeadChange(e.target.value)}
        >
          <option value="">
            {!headId || headId === 'UNCATEGORIZED'
              ? isFilter
                ? 'All Sub-Heads'
                : 'Select Purchase Head first…'
              : subHeads.length === 0
                ? isFilter
                  ? 'No Sub-Heads'
                  : 'No active Sub-Heads under this Head'
                : isFilter
                  ? 'All Sub-Heads'
                  : 'Select Sub-Head…'}
          </option>
          {subHeads.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.code ? ` (${s.code})` : ''}
              {s.status === 'INACTIVE' ? ' [Inactive]' : ''}
            </option>
          ))}
        </select>
        {!isFilter && headId && !loading && subHeads.length === 0 && (
          <p className="m-0 mt-1 text-[11px] text-amber-700">
            This Purchase Head has no active Sub-Heads yet.
          </p>
        )}
      </div>
    </>
  );
}
