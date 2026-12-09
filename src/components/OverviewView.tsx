import React from 'react';
import { ArrowRight, CheckCircle2, Clock, PackageCheck, ShieldAlert, TrendingUp } from 'lucide-react';
import type {
  Facility,
  FacilityMedicineAnalysis,
  NetworkSummaryMetrics,
  RedistributionProposal,
} from '../types/supply';
import { NetworkFlowMap } from './NetworkFlowMap';

interface OverviewViewProps {
  facilities: Facility[];
  analyses: FacilityMedicineAnalysis[];
  proposals: RedistributionProposal[];
  summary: NetworkSummaryMetrics;
  selectedFacilityId: string | null;
  onSelectFacility: (facilityId: string | null) => void;
  onApproveProposal: (proposal: RedistributionProposal) => void;
  onCustomizeProposal: (proposal: RedistributionProposal) => void;
  onNavigateTab: (tab: 'overview' | 'matrix' | 'redistribution' | 'procurement' | 'intelligence') => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  facilities,
  analyses,
  proposals,
  summary,
  selectedFacilityId,
  onSelectFacility,
  onApproveProposal,
  onCustomizeProposal,
  onNavigateTab,
}) => {
  const filteredProposals = selectedFacilityId
    ? proposals.filter(
        (p) =>
          p.fromFacilityId === selectedFacilityId ||
          p.toFacilityId === selectedFacilityId
      )
    : proposals;

  const filteredAlerts = (
    selectedFacilityId
      ? analyses.filter((a) => a.facilityId === selectedFacilityId)
      : analyses
  )
    .filter((a) => a.stockStatus === 'critical' || a.stockStatus === 'warning')
    .slice(0, 7);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip - Single elevation flat grid */}
      <section aria-label="Network supply summary metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Imminent Stockout Risks
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-red-600 tabular-nums font-display">
                {summary.criticalStockoutsCount}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                + {summary.warningStockoutsCount} low-buffer lines
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Facilities projected to hit zero within supplier lead time
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Expiry Wastage at Risk
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-amber-600 tabular-nums font-display">
                ${summary.wastageAtRiskUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {summary.expiringSoonUnits} units
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Surplus stock exceeding facility burn before expiry date
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Recoverable Transfer Value
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-teal-700 tabular-nums font-display">
                ${summary.recoverableSavingsUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {summary.activeRedistributionOpportunities} matched routes
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Wastage prevented by matching expiring surplus to shortages
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Immediate Purchase Orders
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 tabular-nums font-display">
                {summary.immediateProcurementCount}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {summary.totalUnitsAcrossNetwork.toLocaleString()} total units
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Medicines lacking internal surplus to cover lead times
            </p>
          </div>
        </div>
      </section>

      {/* Main 2-Column Split: Priority Redistribution Queue + Network Topology */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Smart Redistribution Recommendations */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Priority Redistribution Proposals
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Constraint-verified inter-facility matches preventing stockouts and expiry wastage
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('redistribution')}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all ({proposals.length})
            </button>
          </div>

          {filteredProposals.length === 0 ? (
            <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
              <PackageCheck className="w-8 h-8 text-teal-700 mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">
                No pending redistribution proposals
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                All matched surplus-to-deficit imbalances for the selected scope have been balanced.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 flex-1">
              {filteredProposals.slice(0, 4).map((proposal) => (
                <div key={proposal.id} className="p-5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium">
                        <span
                          className={`whitespace-nowrap ${
                            proposal.priority === 'urgent'
                              ? 'text-red-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {proposal.priority === 'urgent'
                            ? 'Urgent Stockout Rescue'
                            : 'Expiry Prevention'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-500 font-mono tabular-nums whitespace-nowrap">
                          {proposal.distanceKm} km / {proposal.estimatedTransitHours}h transit
                        </span>
                        {proposal.coldChainRequired && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="text-teal-700 whitespace-nowrap">2–8°C Cold Chain</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 mt-1">
                        Transfer {proposal.recommendedQty} {proposal.unit} of{' '}
                        {proposal.medicineName}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                        <span className="font-medium text-slate-800">
                          {proposal.fromFacilityName}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-800">
                          {proposal.toFacilityName}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onCustomizeProposal(proposal)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Adjust Qty
                      </button>
                      <button
                        type="button"
                        onClick={() => onApproveProposal(proposal)}
                        aria-label={`Approve transfer of ${proposal.recommendedQty} ${proposal.unit} of ${proposal.medicineName} to ${proposal.toFacilityName}`}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Approve & Dispatch
                      </button>
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">
                    {proposal.rationale}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
                    <span>
                      Recipient runway:{' '}
                      <strong className="text-red-600 font-medium">
                        {proposal.recipientDaysOfSupply}d
                      </strong>{' '}
                      →{' '}
                      <strong className="text-teal-700 font-medium">
                        {proposal.recipientDaysAfterTransfer}d
                      </strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      Lot <span className="font-mono">{proposal.donorLotNumber}</span> (expires in{' '}
                      {proposal.donorDaysToExpiry}d)
                    </span>
                    {proposal.unitsSavedFromExpiry > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-teal-700 font-medium">
                          Saves {proposal.unitsSavedFromExpiry} {proposal.unit} ($
                          {proposal.estimatedSavingsUsd.toFixed(0)})
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Network Schematic */}
        <div className="xl:col-span-5 flex flex-col">
          <NetworkFlowMap
            facilities={facilities}
            analyses={analyses}
            proposals={proposals}
            selectedFacilityId={selectedFacilityId}
            onSelectFacility={onSelectFacility}
          />
        </div>
      </section>

      {/* Bottom Section: Predictive Stockout Horizon Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Predictive Stockout Horizon
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Facilities ordered by shortest projected days of supply based on consumption velocity and active surges
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('matrix')}
            className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open full inventory matrix
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th scope="col" className="py-2.5 px-4">Medicine</th>
                <th scope="col" className="py-2.5 px-4">Facility</th>
                <th scope="col" className="py-2.5 px-4 text-right">On Hand</th>
                <th scope="col" className="py-2.5 px-4 text-right">Daily Burn</th>
                <th scope="col" className="py-2.5 px-4 text-right">Runway</th>
                <th scope="col" className="py-2.5 px-4">Projected Stockout</th>
                <th scope="col" className="py-2.5 px-4">Risk Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    <CheckCircle2 className="w-5 h-5 text-teal-700 mx-auto mb-1.5" aria-hidden="true" />
                    No critical or warning stockouts detected for the selected filter.
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((row) => (
                  <tr key={row.batchId} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      <div>{row.medicineName}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {row.sku} · {row.lotNumber}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {row.facilityName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.quantity} {row.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.effectiveDailyBurn}/d
                      {row.consumptionTrendPct > 0 && (
                        <span className="ml-1.5 text-xs text-amber-600 inline-flex items-center">
                          <TrendingUp className="w-3 h-3 mr-0.5" aria-hidden="true" />
                          +{row.consumptionTrendPct}%
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          row.stockStatus === 'critical'
                            ? 'text-red-600'
                            : 'text-amber-600'
                        }
                      >
                        {row.daysOfSupply}d
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                      {row.projectedStockoutDate}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      {row.stockStatus === 'critical' ? (
                        <span className="inline-flex items-center gap-1.5 text-red-600">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Critical Stockout Risk
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-600">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Low Safety Buffer
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
