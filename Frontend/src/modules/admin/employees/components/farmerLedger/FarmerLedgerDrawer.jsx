import React, { useCallback, useEffect, useState } from 'react';
import { Badge, Empty, Notice, Spinner, btnGhost, btnPrimary } from '../../../../employee/components/ui';
import { Modal, ProofViewer, day, inr } from '../../../../employee/components/FarmerLogUi';
import OpeningBalanceModal from './OpeningBalanceModal';
import CollectPaymentModal from './CollectPaymentModal';

const KIND_BADGE = {
  OPENING_BALANCE: ['amber', 'Opening'],
  DUNG_PURCHASE: ['amber', 'Dung Purchase'],
  BIOGAS_SALE: ['blue', 'Biogas Sale'],
  GAS_READING: ['blue', 'Meter Reading'],
  PAYMENT: ['green', 'Payment'],
};

/** Full farmer financial ledger keeping Dung Payable and Biogas Receivable strictly separated. */
export const FarmerLedgerDrawer = ({ service, farmer, canManage = true, onClose, onChanged }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [subModal, setSubModal] = useState(null); // { kind: 'opening'|'convert'|'adjust'|'collect', ... }
  const [viewing, setViewing] = useState(null);

  const load = useCallback(() => {
    setError('');
    return service.farmerLedger(farmer.id).then((r) => setData(r.ledger)).catch((e) => setError(e.message));
  }, [service, farmer.id]);

  useEffect(() => { load(); }, [load]);

  const openProof = async (entry) => {
    try {
      let blob;
      if (entry.entryType === 'OPENING_BALANCE') blob = await service.openingProof(entry.refId);
      else if (entry.entryType === 'BIOGAS_SALE') blob = await service.biogasSaleProof(entry.refId);
      else if (entry.entryType === 'GAS_READING') blob = await service.readingProof(entry.refId);
      else if (entry.entryType === 'PAYMENT') blob = await service.paymentProof(entry.refId);
      if (blob) setViewing({ blob, name: entry.code || 'proof' });
    } catch (e) { setError(e.message); }
  };

  return (
    <Modal wide title={`Financial Ledger · ${farmer.name}`} onClose={() => onClose(false)} testId="farmer-ledger-modal">
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <div className="flex flex-col gap-4">
          {/* Action bar */}
          <div className="flex flex-wrap gap-2 justify-end">
            <button type="button" data-perm="employees.manage" className={btnGhost} onClick={() => setSubModal({ kind: 'opening' })} data-testid="ledger-add-opening">
              + Add Previous Dues
            </button>
            <button type="button" data-perm="employees.manage" className={btnPrimary} onClick={() => setSubModal({ kind: 'collect' })} data-testid="ledger-collect-payment">
              Collect / Pay (FIFO)
            </button>
          </div>

          {/* Separate Payables & Receivables KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-800">Dung Payable (Company owes farmer)</div>
              <div className="text-xl font-extrabold text-amber-900 mt-1" data-testid="ledger-dung-payable">{inr(data.balances.dungPayablePaise)}</div>
              <div className="text-xs text-amber-700 mt-1">
                Previous: <b>{inr(data.balances.previousDungOutstandingPaise)}</b> · Current: <b>{inr(data.balances.currentDungOutstandingPaise)}</b>
              </div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
              <div className="text-xs font-bold uppercase tracking-wide text-sky-800">Biogas Receivable (Farmer owes company)</div>
              <div className="text-xl font-extrabold text-sky-900 mt-1" data-testid="ledger-biogas-receivable">{inr(data.balances.biogasReceivablePaise)}</div>
              <div className="text-xs text-sky-700 mt-1">
                Previous: <b>{inr(data.balances.previousBiogasOutstandingPaise)}</b> · Current: <b>{inr(data.balances.currentBiogasOutstandingPaise)}</b>
              </div>
            </div>
          </div>

          {/* Legacy Opening Balance Banner */}
          {data.farmer.legacyOpeningDuePaise !== 0 && (
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-slate-800">Legacy Opening Balance: {inr(Math.abs(data.farmer.legacyOpeningDuePaise))}</span>
                <span className="text-slate-600 ml-1">({data.farmer.legacyOpeningDuePaise < 0 ? 'Company owes farmer' : 'Farmer owes company'})</span>
                {data.farmer.legacyOpeningConverted ? (
                  <span className="ml-2"><Badge tone="green">Converted → {data.farmer.legacyOpeningRecord?.code}</Badge></span>
                ) : (
                  <span className="ml-2"><Badge tone="amber">Not converted</Badge></span>
                )}
              </div>
              {canManage && !data.farmer.legacyOpeningConverted && (
                <button type="button" data-perm="employees.manage" className={btnGhost} onClick={() => setSubModal({ kind: 'convert' })} data-testid="convert-legacy-btn">
                  Convert Legacy Balance
                </button>
              )}
            </div>
          )}

          {/* Opening Balances Table */}
          {data.openingBalances.length > 0 && (
            <div>
              <p className="m-0 mb-1.5 text-xs font-bold uppercase text-slate-500">Opening Balance Entries ({data.openingBalances.length})</p>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="text-left px-3 py-2">Code</th>
                      <th className="text-left px-3 py-2">Type</th>
                      <th className="text-left px-3 py-2">Entry / Due</th>
                      <th className="text-right px-3 py-2">Amount</th>
                      <th className="text-right px-3 py-2">Balance</th>
                      <th className="text-left px-3 py-2">Status</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.openingBalances.map((o) => (
                      <tr key={o.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-semibold">{o.code}{o.isLegacyConversion && <span className="block text-[10px] text-slate-400">Legacy</span>}</td>
                        <td className="px-3 py-2"><Badge tone={o.type === 'DUNG_PURCHASE' ? 'amber' : 'blue'}>{o.type === 'DUNG_PURCHASE' ? 'Dung Payable' : 'Biogas Recv.'}</Badge></td>
                        <td className="px-3 py-2">{day(o.entryDate)}{o.dueDate ? <span className="block text-[10px] text-slate-400">Due {day(o.dueDate)}</span> : ''}</td>
                        <td className="px-3 py-2 text-right font-semibold">{inr(o.amountPaise)}{o.adjustments.length > 0 && <span className="block text-[10px] text-slate-400">{o.adjustments.length} adj.</span>}</td>
                        <td className="px-3 py-2 text-right">{inr(o.balancePaise)}</td>
                        <td className="px-3 py-2"><Badge tone={o.payStatus === 'PAID' ? 'green' : o.payStatus === 'PARTIAL' ? 'amber' : 'slate'}>{o.status === 'VOIDED' ? 'Voided' : o.payStatus}</Badge></td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {canManage && o.status !== 'VOIDED' && (
                            <button type="button" data-perm="employees.manage" className="text-xs font-semibold text-emerald-700 bg-transparent border-0 cursor-pointer hover:underline" onClick={() => setSubModal({ kind: 'adjust', opening: o })}>
                              Adjust
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Chronological Ledger Timeline */}
          <div>
            <p className="m-0 mb-1.5 text-xs font-bold uppercase text-slate-500">Transaction & Allocation History</p>
            {data.timeline.length === 0 ? <Empty>No transactions recorded yet.</Empty> : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="text-left px-3 py-2">Date</th>
                      <th className="text-left px-3 py-2">Ref</th>
                      <th className="text-left px-3 py-2">Type</th>
                      <th className="text-left px-3 py-2">Details & Allocations</th>
                      <th className="text-right px-3 py-2">Amount</th>
                      <th className="text-right px-3 py-2">Remaining</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.timeline.map((t) => {
                      const [tone, label] = KIND_BADGE[t.entryType] || ['slate', t.entryType];
                      return (
                        <tr key={t.id} className="border-t border-slate-100 align-top">
                          <td className="px-3 py-2 whitespace-nowrap">{day(t.date)}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{t.code}</td>
                          <td className="px-3 py-2"><Badge tone={tone}>{label}</Badge></td>
                          <td className="px-3 py-2">
                            <div className="text-slate-800">{t.description}</div>
                            {t.allocations && t.allocations.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {t.allocations.map((a) => (
                                  <span key={a.id} className={`inline-block rounded px-1.5 py-0.5 text-[10px] ${a.status === 'REVERSED' ? 'bg-rose-50 text-rose-600 line-through' : 'bg-emerald-50 text-emerald-700'}`}>
                                    {a.targetCode}: {inr(a.amountPaise)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-bold whitespace-nowrap">{inr(t.amountPaise)}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">{t.entryType === 'PAYMENT' ? '—' : inr(t.balancePaise)}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {t.hasProof && (
                              <button type="button" className="text-xs font-semibold text-sky-700 bg-transparent border-0 cursor-pointer hover:underline" onClick={() => openProof(t)}>
                                Proof
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subModal?.kind === 'opening' && (
        <OpeningBalanceModal service={service} farmer={farmer} mode="create" onClose={(saved) => { setSubModal(null); if (saved) { load(); onChanged?.(); } }} />
      )}
      {subModal?.kind === 'convert' && (
        <OpeningBalanceModal service={service} farmer={data.farmer} mode="convert" onClose={(saved) => { setSubModal(null); if (saved) { load(); onChanged?.(); } }} />
      )}
      {subModal?.kind === 'adjust' && (
        <OpeningBalanceModal service={service} farmer={farmer} mode="adjust" opening={subModal.opening} onClose={(saved) => { setSubModal(null); if (saved) { load(); onChanged?.(); } }} />
      )}
      {subModal?.kind === 'collect' && (
        <CollectPaymentModal service={service} farmer={farmer} allowCombined={canManage} onClose={(saved) => { setSubModal(null); if (saved) { load(); onChanged?.(); } }} />
      )}
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
    </Modal>
  );
};

export default FarmerLedgerDrawer;
