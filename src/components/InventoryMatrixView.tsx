import React, { useMemo, useState } from 'react';
import { Download, Search, SlidersHorizontal } from 'lucide-react';
import { sanitizeCsvCell } from '../utils/validation';
import type {
  Facility,
  FacilityMedicineAnalysis,
  InventoryBatch,
  Medicine,
} from '../types/supply';

interface InventoryMatrixViewProps {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  analyses: FacilityMedicineAnalysis[];
  onSimulateConsumptionSurge: (batchId: string, newDailyRate: number, newTrendPct: number) => void;
  onUpdateBatchQuantity: (batchId: string, newQty: number) => void;
}

export const InventoryMatrixView: React.FC<InventoryMatrixViewProps> = ({
  facilities,
  medicines,
  batches,
  analyses,
  onSimulateConsumptionSurge,
  onUpdateBatchQuantity,
}) => {
  const [viewMode, setViewMode] = useState<'matrix' | 'batches'>('matrix');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'critical' | 'warning' | 'surplus'>('all');
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState<string>('');
  const [editTrend, setEditTrend] = useState<string>('');

  const analysisByFacMed = useMemo(() => {
    const map = new Map<string, FacilityMedicineAnalysis>();
    for (const a of analyses) {
      map.set(`${a.facilityId}:${a.medicineId}`, a);
    }
    return map;
  }, [analyses]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return medicines;
    return medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.sku.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
    );
  }, [medicines, searchQuery]);

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analyses.filter((row) => {
      const matchesSearch =
        !q ||
        row.medicineName.toLowerCase().includes(q) ||
        row.facilityName.toLowerCase().includes(q) ||
        row.lotNumber.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || row.stockStatus === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [analyses, searchQuery, statusFilter]);

  const startEditing = (row: FacilityMedicineAnalysis) => {
    setEditingBatchId(row.batchId);
    setEditQty(String(row.quantity));
    setEditTrend(String(row.consumptionTrendPct));
  };

  const commitEdit = (batchId: string) => {
    const original = batches.find((b) => b.id === batchId);
    if (!original) return;
    const parsedQty = Math.max(0, Math.min(1000000, Math.round(Number(editQty))));
    const parsedTrend = Math.max(-50, Math.min(200, Math.round(Number(editTrend))));
    if (Number.isFinite(parsedQty)) {
      onUpdateBatchQuantity(batchId, parsedQty);
    }
    if (Number.isFinite(parsedTrend)) {
      onSimulateConsumptionSurge(batchId, original.dailyConsumptionRate, parsedTrend);
    }
    setEditingBatchId(null);
  };

  const handleEditKeyDown = (e: React.KeyboardEvent, batchId: string) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit(batchId);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingBatchId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Facility',
      'Medicine',
      'SKU',
      'Lot Number',
      'Quantity',
      'Unit',
      'Effective Daily Burn',
      'Days of Supply',
      'Projected Stockout Date',
      'Expiry Date',
      'Projected Expiry Wastage Units',
      'Risk Status',
    ];
    const rows = analyses.map((row) => [
      row.facilityName,
      row.medicineName,
      row.sku,
      row.lotNumber,
      row.quantity,
      row.unit,
      row.effectiveDailyBurn,
      row.daysOfSupply,
      row.projectedStockoutDate,
      row.expiryDate,
      row.projectedExpiryWastageUnits,
      row.stockStatus,
    ]);
    const csvContent = [headers, ...rows]
      .map((line) => line.map((cell) => sanitizeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'medbridge-network-inventory.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="inventory-search" className="sr-only">
              Search medicines, facilities, or lot numbers
            </label>
            <input
              id="inventory-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter medicine, SKU, facility, or lot..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
            />
          </div>

          {viewMode === 'batches' && (
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Filter batches by stock status"
            >
              {(['all', 'critical', 'warning', 'surplus'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'all'
                    ? 'All'
                    : status === 'critical'
                      ? 'Critical'
                      : status === 'warning'
                        ? 'Low Buffer'
                        : 'Surplus'}
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
          role="group"
          aria-label="Inventory view layout"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'matrix'}
            onClick={() => setViewMode('matrix')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'matrix'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cross-Facility Matrix
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'batches'}
            onClick={() => setViewMode('batches')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'batches'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Batch & Demand Ledger
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export CSV
        </button>
      </div>

      {viewMode === 'matrix' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Multi-Facility Stock Visibility Matrix
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live stock counts and projected days of supply across all regional facilities
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredMedicines.length} essential medicines
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-2.5 px-4 min-w-[200px]">
                    Essential Medicine
                  </th>
                  {facilities.map((fac) => (
                    <th
                      key={fac.id}
                      scope="col"
                      className="py-2.5 px-4 text-right min-w-[135px]"
                    >
                      <div className="text-slate-800">{fac.name}</div>
                      <div className="text-[11px] font-normal text-slate-500">
                        {fac.shortCode} · {fac.coldChainCertified ? 'Cold-Chain' : 'Ambient'}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredMedicines.length === 0 ? (
                  <tr>
                    <td
                      colSpan={facilities.length + 1}
                      className="py-8 text-center text-xs text-slate-500"
                    >
                      No medicines match &ldquo;{searchQuery}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredMedicines.map((med) => (
                    <tr key={med.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{med.name}</div>
                        <div className="text-xs text-slate-500">
                          {med.category} · Lead {med.leadTimeDays}d
                          {med.coldChainRequired ? ' · 2–8°C' : ''}
                        </div>
                      </td>
                      {facilities.map((fac) => {
                        const cell = analysisByFacMed.get(`${fac.id}:${med.id}`);
                        if (!cell) {
                          return (
                            <td
                              key={fac.id}
                              className="py-3 px-4 text-right text-xs text-slate-400 font-mono"
                            >
                              —
                            </td>
                          );
                        }

                        const statusTextClass =
                          cell.stockStatus === 'critical'
                            ? 'text-red-600 font-semibold'
                            : cell.stockStatus === 'warning'
                              ? 'text-amber-600 font-semibold'
                              : cell.stockStatus === 'surplus'
                                ? 'text-teal-700 font-medium'
                                : 'text-slate-700';

                        return (
                          <td key={fac.id} className="py-3 px-4 text-right">
                            <div className={`font-mono tabular-nums text-sm ${statusTextClass}`}>
                              {cell.quantity} {med.unit}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-slate-500">
                              {cell.daysOfSupply}d left
                              {cell.projectedExpiryWastageUnits > 0 && (
                                <span className="text-amber-600 ml-1">
                                  · {cell.projectedExpiryWastageUnits} exp
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Batch-Level Stockout & Demand Surge Simulator
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Edit stock quantities or simulate consumption trend surges to test predictive alerts
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredBatches.length} active batches
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-2.5 px-4">Medicine & Lot</th>
                  <th scope="col" className="py-2.5 px-4">Facility</th>
                  <th scope="col" className="py-2.5 px-4 text-right">On Hand</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Trend / Burn</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Runway</th>
                  <th scope="col" className="py-2.5 px-4">Expiry Date</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredBatches.map((row) => {
                  const isEditing = editingBatchId === row.batchId;
                  return (
                    <tr key={row.batchId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{row.medicineName}</div>
                        <div className="text-xs font-mono text-slate-500">{row.lotNumber}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{row.facilityName}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            min={0}
                            aria-label={`Edit quantity for ${row.medicineName} at ${row.facilityName}`}
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            onKeyDown={(e) => handleEditKeyDown(e, row.batchId)}
                            className="w-20 px-2 py-1 text-right text-xs border border-teal-600 rounded bg-white"
                          />
                        ) : (
                          <span>
                            {row.quantity} {row.unit}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={-50}
                              max={200}
                              aria-label={`Edit demand surge percentage for ${row.medicineName}`}
                              value={editTrend}
                              onChange={(e) => setEditTrend(e.target.value)}
                              onKeyDown={(e) => handleEditKeyDown(e, row.batchId)}
                              className="w-16 px-2 py-1 text-right text-xs border border-teal-600 rounded bg-white"
                            />
                            <span className="text-xs text-slate-500">%</span>
                          </div>
                        ) : (
                          <span>
                            {row.effectiveDailyBurn}/d{' '}
                            <span className="text-xs text-slate-500">
                              ({row.consumptionTrendPct >= 0 ? `+${row.consumptionTrendPct}%` : `${row.consumptionTrendPct}%`})
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            row.stockStatus === 'critical'
                              ? 'text-red-600'
                              : row.stockStatus === 'warning'
                                ? 'text-amber-600'
                                : row.stockStatus === 'surplus'
                                  ? 'text-teal-700'
                                  : 'text-slate-700'
                          }
                        >
                          {row.daysOfSupply}d
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                        {row.expiryDate} ({row.daysToExpiry}d)
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => commitEdit(row.batchId)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800 cursor-pointer"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBatchId(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditing(row)}
                            aria-label={`Simulate stock or surge for ${row.medicineName} at ${row.facilityName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                            Simulate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
