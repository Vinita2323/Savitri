import React, { useCallback, useEffect, useState } from 'react';
import { Badge, Empty, Notice, Spinner, btnGhost, btnPrimary } from './ui';
import { Balance, FarmerSheet, Modal, ProofViewer, TYPE_LABEL, day, inr, num } from './FarmerLogUi';
import OpeningBalanceModal from '../../admin/employees/components/farmerLedger/OpeningBalanceModal';
import CollectPaymentModal from '../../admin/employees/components/farmerLedger/CollectPaymentModal';

const KIND_BADGE = {
  OPENING_BALANCE: ['amber', 'Opening'],
  DUNG_PURCHASE: ['amber', 'Dung Purchase'],
  BIOGAS_SALE: ['blue', 'Biogas Sale'],
  GAS_READING: ['blue', 'Meter Reading'],
  PAYMENT: ['green', 'Payment'],
};

const InfoCell = ({ label, value }) => (
  <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
    <div className="text-sm font-semibold text-slate-900 mt-0.5 break-words">{value}</div>
  </div>
);

/** Single unified "View" modal showing a farmer's full profile, balances, opening dues, ledger & monthly sheet. */
export const FarmerDetailsModal = ({
  service,
  farmer,
  canManage = false,
  onQuickPayment,
  onClose,
  onChanged,
}) => {
  const [tab, setTab] = useState('overview'); // 'overview' | 'ledger' | 'sheet'
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [subModal, setSubModal] = useState(null); // { kind: 'opening'|'collect'|'convert'|'adjust', opening? }
  const [viewing, setViewing] = useState(null);

  const loadLedger = useCallback(() => {
    setError('');
    return service
      .farmerLedger(farmer.id)
      .then((r) => setData(r.ledger))
      .catch((e) => setError(e.message));
  }, [service, farmer.id]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const openProof = async (entry) => {
    try {
      let blob;
      if (entry.entryType === 'OPENING_BALANCE') blob = await service.openingProof(entry.refId);
      else if (entry.entryType === 'BIOGAS_SALE') blob = await service.biogasSaleProof(entry.refId);
      else if (entry.entryType === 'GAS_READING') blob = await service.readingProof(entry.refId);
      else if (entry.entryType === 'PAYMENT') blob = await service.paymentProof(entry.refId);
      if (blob) setViewing({ blob, name: entry.code || 'proof' });
    } catch (e) {
      setError(e.message);
    }
  };

  const refreshAll = () => {
    loadLedger();
    onChanged?.();
  };

  const hasGas = farmer.type !== 'DUNG';

  return (
    <Modal wide title={`${farmer.name} · All Details`} onClose={() => onClose(false)} testId="farmer-details-modal">
      <div className="flex flex-col gap-4">
        {/* Top quick-action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone={farmer.active ? 'blue' : 'slate'}>{farmer.active ? TYPE_LABEL[farmer.type] : 'Stopped'}</Badge>
            <Balance paise={farmer.balancePaise} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnPrimary}
              onClick={() => setSubModal({ kind: 'collect' })}
              data-testid="details-collect"
            >
              Collect / Pay
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => setSubModal({ kind: 'opening' })}
              data-testid="details-prev-dues"
            >
              + Prev. Dues
            </button>
            {onQuickPayment && (
              <button
                type="button"
                className={btnGhost}
                onClick={() => {
                  onClose(false);
                  onQuickPayment(farmer);
                }}
                data-testid="details-quick-payment"
              >
                Quick payment
              </button>
            )}
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
          {[
            ['overview', 'Overview'],
            ['ledger', 'Ledger & Dues'],
            ['sheet', 'Monthly sheet'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              data-testid={`details-tab-${key}`}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-lg border-0 cursor-pointer ${
                tab === key ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && <Notice type="error">{error}</Notice>}

        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <InfoCell label="Farmer Name" value={farmer.name || '—'} />
              <InfoCell label="Phone" value={farmer.phone || '—'} />
              <InfoCell label="Village" value={farmer.village || '—'} />
              <InfoCell label="Brand / Site" value={farmer.brandName || '—'} />
              <InfoCell label="Type" value={TYPE_LABEL[farmer.type] || farmer.type} />
              <InfoCell label="Status" value={farmer.active ? 'Active' : 'Stopped'} />
              {hasGas && (
                <>
                  <InfoCell label="Meter No." value={farmer.meterNo || '—'} />
                  <InfoCell label="Opening Reading" value={num(farmer.openingReading)} />
                  <InfoCell
                    label="Last Reading"
                    value={`${num(farmer.lastReading)}${farmer.lastReadingDate ? ` (${day(farmer.lastReadingDate)})` : ''}`}
                  />
                  <InfoCell label="Gas Rate" value={`${inr(farmer.gasRatePaise)} / unit`} />
                </>
              )}
              <InfoCell
                label="Legacy Opening Balance"
                value={
                  farmer.openingDuePaise
                    ? `${inr(Math.abs(farmer.openingDuePaise))} (${farmer.openingDuePaise < 0 ? 'Company owes' : 'Farmer owes'})`
                    : '₹0.00'
                }
              />
            </div>

            {!data && !error && <Spinner />}
            {data && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                    <div className="text-xs font-bold uppercase tracking-wide text-amber-800">Dung Payable (Company owes farmer)</div>
                    <div className="text-xl font-extrabold text-amber-900 mt-1">{inr(data.balances.dungPayablePaise)}</div>
                    <div className="text-xs text-amber-700 mt-1">
                      Previous: <b>{inr(data.balances.previousDungOutstandingPaise)}</b> · Current: <b>{inr(data.balances.currentDungOutstandingPaise)}</b>
                    </div>
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
                    <div className="text-xs font-bold uppercase tracking-wide text-sky-800">Biogas Receivable (Farmer owes company)</div>
                    <div className="text-xl font-extrabold text-sky-900 mt-1">{inr(data.balances.biogasReceivablePaise)}</div>
                    <div className="text-xs text-sky-700 mt-1">
                      Previous: <b>{inr(data.balances.previousBiogasOutstandingPaise)}</b> · Current: <b>{inr(data.balances.currentBiogasOutstandingPaise)}</b>
                    </div>
                  </div>
                </div>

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
                      <button type="button" className={btnGhost} onClick={() => setSubModal({ kind: 'convert' })}>
                        Convert Legacy Balance
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <div className="text-slate-500">Opening Entries</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">{data.openingBalances.length}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <div className="text-slate-500">Payments</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">{data.payments.length}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <div className="text-slate-500">Total Records</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">{data.timeline.length}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* LEDGER & DUES TAB */}
        {tab === 'ledger' && (
          <div className="flex flex-col gap-4">
            {!data && !error && <Spinner />}
            {data && (
              <>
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
                            {canManage && <th className="px-3 py-2"></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {data.openingBalances.map((o) => (
                            <tr key={o.id} className="border-t border-slate-100">
                              <td className="px-3 py-2 font-semibold">
                                {o.code}
                                {o.isLegacyConversion && <span className="block text-[10px] text-slate-400">Legacy</span>}
                              </td>
                              <td className="px-3 py-2">
                                <Badge tone={o.type === 'DUNG_PURCHASE' ? 'amber' : 'blue'}>
                                  {o.type === 'DUNG_PURCHASE' ? 'Dung Payable' : 'Biogas Recv.'}
                                </Badge>
                              </td>
                              <td className="px-3 py-2">
                                {day(o.entryDate)}
                                {o.dueDate ? <span className="block text-[10px] text-slate-400">Due {day(o.dueDate)}</span> : ''}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold">{inr(o.amountPaise)}</td>
                              <td className="px-3 py-2 text-right">{inr(o.balancePaise)}</td>
                              <td className="px-3 py-2">
                                <Badge tone={o.payStatus === 'PAID' ? 'green' : o.payStatus === 'PARTIAL' ? 'amber' : 'slate'}>
                                  {o.status === 'VOIDED' ? 'Voided' : o.payStatus}
                                </Badge>
                              </td>
                              {canManage && (
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  {o.status !== 'VOIDED' && (
                                    <button
                                      type="button"
                                      className="text-xs font-semibold text-emerald-700 bg-transparent border-0 cursor-pointer hover:underline"
                                      onClick={() => setSubModal({ kind: 'adjust', opening: o })}
                                    >
                                      Adjust
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div>
                  <p className="m-0 mb-1.5 text-xs font-bold uppercase text-slate-500">Transaction &amp; Allocation History</p>
                  {data.timeline.length === 0 ? (
                    <Empty>No transactions recorded yet.</Empty>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-500">
                          <tr>
                            <th className="text-left px-3 py-2">Date</th>
                            <th className="text-left px-3 py-2">Ref</th>
                            <th className="text-left px-3 py-2">Type</th>
                            <th className="text-left px-3 py-2">Details &amp; Allocations</th>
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
                                        <span
                                          key={a.id}
                                          className={`inline-block rounded px-1.5 py-0.5 text-[10px] ${
                                            a.status === 'REVERSED'
                                              ? 'bg-rose-50 text-rose-600 line-through'
                                              : 'bg-emerald-50 text-emerald-700'
                                          }`}
                                        >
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
                                    <button
                                      type="button"
                                      className="text-xs font-semibold text-sky-700 bg-transparent border-0 cursor-pointer hover:underline"
                                      onClick={() => openProof(t)}
                                    >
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
              </>
            )}
          </div>
        )}

        {/* MONTHLY SHEET TAB */}
        {tab === 'sheet' && (
          <FarmerSheet service={service} farmerId={farmer.id} canCancel onChanged={refreshAll} />
        )}
      </div>

      {subModal?.kind === 'opening' && (
        <OpeningBalanceModal
          service={service}
          farmer={farmer}
          mode="create"
          onClose={(saved) => {
            setSubModal(null);
            if (saved) refreshAll();
          }}
        />
      )}
      {subModal?.kind === 'convert' && data && (
        <OpeningBalanceModal
          service={service}
          farmer={data.farmer}
          mode="convert"
          onClose={(saved) => {
            setSubModal(null);
            if (saved) refreshAll();
          }}
        />
      )}
      {subModal?.kind === 'adjust' && (
        <OpeningBalanceModal
          service={service}
          farmer={farmer}
          mode="adjust"
          opening={subModal.opening}
          onClose={(saved) => {
            setSubModal(null);
            if (saved) refreshAll();
          }}
        />
      )}
      {subModal?.kind === 'collect' && (
        <CollectPaymentModal
          service={service}
          farmer={farmer}
          allowCombined={canManage}
          onClose={(saved) => {
            setSubModal(null);
            if (saved) refreshAll();
          }}
        />
      )}
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
    </Modal>
  );
};

export default FarmerDetailsModal;
