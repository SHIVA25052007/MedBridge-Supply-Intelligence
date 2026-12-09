import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, ClipboardCheck, ShoppingCart } from 'lucide-react';
import type {
  Facility,
  FacilityMedicineAnalysis,
  Medicine,
  ProcurementRecommendation,
  PurchaseOrderRecord,
} from '../types/supply';

interface ExpiryProcurementViewProps {
  facilities: Facility[];
  medicines: Medicine[];
  analyses: FacilityMedicineAnalysis[];
  procurementPlan: ProcurementRecommendation[];
  purchaseOrders: PurchaseOrderRecord[];
  flaggedPriorityLots: string[];
  onToggleFefoFlag: (batchId: string) => void;
  onCreatePurchaseOrder: (params: {
    medicine: Medicine;
    targetFacility: Facility;
    quantity: number;
  }) => void;
  onJumpToRedistribution: () => void;
}

export const ExpiryProcurementView: React.FC<ExpiryProcurementViewProps> = ({
  facilities,
  medicines,
  analyses,
  procurementPlan,
  purchaseOrders,
  flaggedPriorityLots,
  onToggleFefoFlag,
  onCreatePurchaseOrder,
  onJumpToRedistribution,
}) => {
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [customOrderQtys, setCustomOrderQtys] = useState<Record<string, string>>({});

  const expiryRisks = useMemo(
    () =>
      analyses
        .filter((a) => a.projectedExpiryWastageUnits > 0 || a.daysToExpiry <= 45)
        .sort((a, b) => b.wastageValueUsd - a.wastageValueUsd),
    [analyses]
  );

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const lowestFacilityByMedicine = useMemo(() => {
    const map = new Map<string, Facility>();
    const facilityMap = new Map(facilities.map((f) => [f.id, f]));
    const lowestRowByMed = new Map<string, FacilityMedicineAnalysis>();
    for (const row of analyses) {
      const existing = lowestRowByMed.get(row.medicineId);
      if (!existing || row.daysOfSupply < existing.daysOfSupply) {
        lowestRowByMed.set(row.medicineId, row);
      }
    }
    for (const [medId, row] of lowestRowByMed.entries()) {
      const fac = facilityMap.get(row.facilityId);
      if (fac) map.set(medId, fac);
    }
    return map;
  }, [analyses, facilities]);

  const totalInternalOffsetUnits = useMemo(
    () => procurementPlan.reduce((sum, rec) => sum + rec.internalSurplusOffsetUnits, 0),
    [procurementPlan]
  );
  const totalEstimatedSpendUsd = useMemo(
    () => procurementPlan.reduce((sum, rec) => sum + rec.estimatedCostUsd, 0),
    [procurementPlan]
  );

  return (
    <div className="space-y-6">
      {/* Expiry Intelligence Section */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Medicine Expiry & Wastage Intelligence
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Batches where on-hand volume exceeds projected facility consumption before expiration
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToRedistribution}
            className="px-3.5 py-1.5 text-xs font-medium text-teal-700 border border-teal-700 rounded-md hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Match Surplus to Deficits
          </button>
        </div>

        {expiryRisks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No batches currently face projected expiry wastage.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-2.5 px-4">Medicine & Lot</th>
                  <th scope="col" className="py-2.5 px-4">Holding Facility</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Stock / Burn</th>
                  <th scope="col" className="py-2.5 px-4">Expiry Window</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Projected Wastage</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Recommended Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {expiryRisks.map((row) => {
                  const isFlagged = flaggedPriorityLots.includes(row.batchId);
                  return (
                    <tr key={row.batchId} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{row.medicineName}</div>
                        <div className="text-xs font-mono text-slate-500">{row.lotNumber}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{row.facilityName}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {row.quantity} {row.unit} · {row.effectiveDailyBurn}/d
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                        <span
                          className={
                            row.daysToExpiry <= 35
                              ? 'text-red-600 font-semibold'
                              : 'text-amber-600 font-medium'
                          }
                        >
                          {row.expiryDate} ({row.daysToExpiry}d)
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {row.projectedExpiryWastageUnits > 0 ? (
                          <div>
                            <span className="text-red-600 font-semibold">
                              {row.projectedExpiryWastageUnits} {row.unit}
                            </span>
                            <div className="text-xs text-slate-500">
                              ${row.wastageValueUsd.toFixed(0)} at risk
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">0 units</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {isFlagged ? (
                          <button
                            type="button"
                            onClick={() => onToggleFefoFlag(row.batchId)}
                            aria-pressed={true}
                            aria-label={`Remove FEFO dispensing priority flag for ${row.lotNumber}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            FEFO Priority Flagged
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleFefoFlag(row.batchId)}
                            aria-pressed={false}
                            aria-label={`Flag ${row.lotNumber} for FEFO priority dispensing`}
                            className="px-3 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                          >
                            Flag FEFO Dispensing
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
      </section>

      {/* Intelligent Procurement Planner */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Intelligent Procurement Planner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Net purchase recommendations factoring consumption velocity, supplier lead times, and internal surplus offsets
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            {totalInternalOffsetUnits} units offset internally · $
            {totalEstimatedSpendUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })} planned PO spend
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th scope="col" className="py-2.5 px-4">Medicine</th>
                <th scope="col" className="py-2.5 px-4 text-right">Network Stock</th>
                <th scope="col" className="py-2.5 px-4 text-right">Surplus Offset</th>
                <th scope="col" className="py-2.5 px-4 text-right">Lead Time</th>
                <th scope="col" className="py-2.5 px-4">Urgency & Order By</th>
                <th scope="col" className="py-2.5 px-4">Receiving Facility</th>
                <th scope="col" className="py-2.5 px-4 text-right">Order Qty</th>
                <th scope="col" className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {procurementPlan.map((rec) => {
                const med = medicineMap.get(rec.medicineId);
                if (!med) return null;
                const defaultTarget =
                  lowestFacilityByMedicine.get(rec.medicineId) ?? facilities[0];
                const targetFacId = selectedTargets[rec.medicineId] ?? defaultTarget.id;
                const targetFac =
                  facilities.find((f) => f.id === targetFacId) ?? defaultTarget;
                const qtyVal =
                  customOrderQtys[rec.medicineId] ?? String(rec.recommendedOrderQty);
                const parsedQty = Math.max(0, Math.round(Number(qtyVal) || 0));

                return (
                  <tr key={rec.medicineId} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="font-medium text-slate-900">{rec.medicineName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{rec.rationale}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div>
                        {rec.totalNetworkStock} {rec.unit}
                      </div>
                      <div className="text-xs text-slate-500">
                        {rec.netNetworkDaysOfSupply}d · +{rec.totalIncomingQty} incoming
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-700">
                      {rec.internalSurplusOffsetUnits > 0
                        ? `${rec.internalSurplusOffsetUnits} ${rec.unit}`
                        : '0'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {rec.leadTimeDays}d
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div
                        className={`inline-flex items-center gap-1 font-semibold ${
                          rec.urgency === 'Immediate'
                            ? 'text-red-600'
                            : rec.urgency === 'Scheduled'
                              ? 'text-amber-600'
                              : 'text-slate-600'
                        }`}
                      >
                        {rec.urgency === 'Immediate' ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {rec.urgency}
                      </div>
                      <div className="font-mono tabular-nums text-slate-500 mt-0.5">
                        By {rec.orderByDate}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <label htmlFor={`po-fac-${rec.medicineId}`} className="sr-only">
                        Receiving facility for {rec.medicineName}
                      </label>
                      <select
                        id={`po-fac-${rec.medicineId}`}
                        value={targetFac.id}
                        onChange={(e) =>
                          setSelectedTargets((prev) => ({
                            ...prev,
                            [rec.medicineId]: e.target.value,
                          }))
                        }
                        className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1.5 text-slate-800 max-w-[160px]"
                      >
                        {facilities
                          .filter((f) => !med.coldChainRequired || f.coldChainCertified)
                          .map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <label htmlFor={`po-qty-${rec.medicineId}`} className="sr-only">
                        Order quantity for {rec.medicineName}
                      </label>
                      <input
                        id={`po-qty-${rec.medicineId}`}
                        type="number"
                        min={0}
                        step={10}
                        value={qtyVal}
                        onChange={(e) =>
                          setCustomOrderQtys((prev) => ({
                            ...prev,
                            [rec.medicineId]: e.target.value,
                          }))
                        }
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums text-xs border border-slate-200 rounded bg-white"
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={parsedQty <= 0}
                        onClick={() =>
                          onCreatePurchaseOrder({
                            medicine: med,
                            targetFacility: targetFac,
                            quantity: parsedQty,
                          })
                        }
                        aria-label={`Create purchase order for ${parsedQty} ${rec.unit} of ${rec.medicineName}`}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Create PO
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Purchase Orders Ledger */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Active Purchase Orders
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {purchaseOrders.length} active POs
          </span>
        </div>

        {purchaseOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No purchase orders submitted yet. Use &ldquo;Create PO&rdquo; above to replenish network stock.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-2.5 px-4">PO Number</th>
                  <th scope="col" className="py-2.5 px-4">Medicine</th>
                  <th scope="col" className="py-2.5 px-4">Receiving Facility</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Ordered Qty</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Est. Cost</th>
                  <th scope="col" className="py-2.5 px-4">Expected Arrival</th>
                  <th scope="col" className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {purchaseOrders.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{po.id}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{po.medicineName}</td>
                    <td className="py-2.5 px-4 text-slate-700">{po.targetFacilityName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {po.quantity} {po.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      ${po.estimatedCostUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                      {po.expectedArrivalDate}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-teal-700">
                      {po.status}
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
