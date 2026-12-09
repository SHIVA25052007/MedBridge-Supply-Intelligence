import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, PackageCheck, Truck } from 'lucide-react';
import type { RedistributionProposal, TransferRecord } from '../types/supply';

interface RedistributionViewProps {
  proposals: RedistributionProposal[];
  transferLog: TransferRecord[];
  onApproveProposal: (proposal: RedistributionProposal) => void;
  onCustomizeProposal: (proposal: RedistributionProposal) => void;
  onMarkDelivered: (transferId: string) => void;
  onOpenNewTransferModal: () => void;
}

export const RedistributionView: React.FC<RedistributionViewProps> = ({
  proposals,
  transferLog,
  onApproveProposal,
  onCustomizeProposal,
  onMarkDelivered,
  onOpenNewTransferModal,
}) => {
  const [filter, setFilter] = useState<'all' | 'urgent' | 'expiry'>('all');

  const filtered = useMemo(
    () =>
      proposals.filter((p) => {
        if (filter === 'urgent') return p.priority === 'urgent';
        if (filter === 'expiry') return p.unitsSavedFromExpiry > 0;
        return true;
      }),
    [proposals, filter]
  );

  const urgentCount = useMemo(
    () => proposals.filter((p) => p.priority === 'urgent').length,
    [proposals]
  );
  const expiryCount = useMemo(
    () => proposals.filter((p) => p.unitsSavedFromExpiry > 0).length,
    [proposals]
  );

  const totalRescuedUsd = useMemo(
    () => transferLog.reduce((sum, t) => sum + t.estimatedSavingsUsd, 0),
    [transferLog]
  );

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
          role="group"
          aria-label="Filter redistribution proposals"
        >
          <button
            type="button"
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Proposals ({proposals.length})
          </button>
          <button
            type="button"
            aria-pressed={filter === 'urgent'}
            onClick={() => setFilter('urgent')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'urgent'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Urgent Rescues ({urgentCount})
          </button>
          <button
            type="button"
            aria-pressed={filter === 'expiry'}
            onClick={() => setFilter('expiry')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'expiry'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Expiry Prevention ({expiryCount})
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenNewTransferModal}
          className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Create Custom Transfer
        </button>
      </div>

      {/* Proposals List */}
      <section className="space-y-3" aria-label="Recommended transfer proposals">
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
            <PackageCheck className="w-8 h-8 text-teal-700 mx-auto mb-2" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              No matching redistribution proposals
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Switch filter tabs or create a custom inter-facility transfer manually.
            </p>
          </div>
        ) : (
          filtered.map((proposal) => (
            <article
              key={proposal.id}
              className="bg-white border border-slate-200 rounded-lg p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                    <span
                      className={
                        proposal.priority === 'urgent'
                          ? 'text-red-600'
                          : 'text-amber-600'
                      }
                    >
                      {proposal.priority === 'urgent'
                        ? 'Urgent Stockout Prevention'
                        : 'Expiry Wastage Prevention'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {proposal.distanceKm} km · {proposal.estimatedTransitHours}h transit
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-mono text-slate-500">
                      Lot {proposal.donorLotNumber}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">
                    {proposal.medicineName} — Transfer {proposal.recommendedQty} {proposal.unit}
                  </h3>

                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                    <span className="font-medium">{proposal.fromFacilityName}</span>
                    <ArrowRight className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                    <span className="font-medium">{proposal.toFacilityName}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onCustomizeProposal(proposal)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Modify Qty
                  </button>
                  <button
                    type="button"
                    onClick={() => onApproveProposal(proposal)}
                    aria-label={`Approve transfer of ${proposal.recommendedQty} ${proposal.unit} of ${proposal.medicineName} to ${proposal.toFacilityName}`}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Approve & Dispatch
                  </button>
                </div>
              </div>

              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                {proposal.rationale}
              </p>

              <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-medium text-slate-700">Verified Supply-Chain Constraints</div>
                  <ul className="space-y-1 text-slate-600">
                    {proposal.constraintsPassed.map((constraint) => (
                      <li key={constraint} className="flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                        <span>{constraint}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-col md:items-end justify-center gap-1 tabular-nums">
                  <div className="text-slate-600">
                    Recipient Supply Impact:{' '}
                    <span className="font-mono font-semibold text-red-600">
                      {proposal.recipientDaysOfSupply}d
                    </span>{' '}
                    →{' '}
                    <span className="font-mono font-semibold text-teal-700">
                      {proposal.recipientDaysAfterTransfer}d
                    </span>
                  </div>
                  {proposal.unitsSavedFromExpiry > 0 && (
                    <div className="text-teal-700 font-medium">
                      Rescues {proposal.unitsSavedFromExpiry} {proposal.unit} ($
                      {proposal.estimatedSavingsUsd.toFixed(2)} saved)
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </section>

      {/* Dispatched Transfers Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Authorized Transfer Log
            </h2>
          </div>
          <span className="text-xs text-slate-600 tabular-nums">
            {transferLog.length} transfers · ${totalRescuedUsd.toFixed(0)} wastage avoided
          </span>
        </div>

        {transferLog.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No transfers dispatched yet. Approve a proposal above to balance regional stock.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-2.5 px-4">Transfer ID</th>
                  <th scope="col" className="py-2.5 px-4">Medicine</th>
                  <th scope="col" className="py-2.5 px-4">Route</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Quantity</th>
                  <th scope="col" className="py-2.5 px-4">Lot</th>
                  <th scope="col" className="py-2.5 px-4">Status</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Confirmation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {transferLog.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{tr.id}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{tr.medicineName}</td>
                    <td className="py-2.5 px-4 text-slate-700 text-xs">
                      {tr.fromFacilityName} → {tr.toFacilityName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {tr.quantity} {tr.unit}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{tr.lotNumber}</td>
                    <td className="py-2.5 px-4 text-xs font-medium text-teal-700">
                      {tr.status}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {tr.status === 'Delivered' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                          Received
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMarkDelivered(tr.id)}
                          aria-label={`Confirm delivery of transfer ${tr.id}`}
                          className="px-2.5 py-1 text-xs font-medium text-teal-700 border border-teal-700 rounded hover:bg-teal-50 whitespace-nowrap cursor-pointer"
                        >
                          Confirm Delivery
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
