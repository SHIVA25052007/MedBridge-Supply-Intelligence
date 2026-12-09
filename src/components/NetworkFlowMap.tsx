import React, { useMemo } from 'react';
import type {
  Facility,
  FacilityMedicineAnalysis,
  RedistributionProposal,
} from '../types/supply';

interface NetworkFlowMapProps {
  facilities: Facility[];
  analyses: FacilityMedicineAnalysis[];
  proposals: RedistributionProposal[];
  selectedFacilityId: string | null;
  onSelectFacility: (facilityId: string | null) => void;
}

const FACILITY_MAP_LABELS: Record<string, string> = {
  'fac-a': 'Metro General',
  'fac-b': 'District North',
  'fac-c': 'Rural East',
  'fac-d': 'Maternal South',
  'fac-e': 'Pharmacy West',
};

export const NetworkFlowMap: React.FC<NetworkFlowMapProps> = ({
  facilities,
  analyses,
  proposals,
  selectedFacilityId,
  onSelectFacility,
}) => {
  const facilityMap = useMemo(
    () => new Map(facilities.map((f) => [f.id, f])),
    [facilities]
  );

  const facilityHealthMap = useMemo(() => {
    const map = new Map<
      string,
      { critical: number; warning: number; expiryRisk: number; total: number }
    >();
    for (const fac of facilities) {
      map.set(fac.id, { critical: 0, warning: 0, expiryRisk: 0, total: 0 });
    }
    for (const row of analyses) {
      const bucket = map.get(row.facilityId);
      if (!bucket) continue;
      bucket.total += 1;
      if (row.stockStatus === 'critical') bucket.critical += 1;
      else if (row.stockStatus === 'warning') bucket.warning += 1;
      if (row.projectedExpiryWastageUnits > 0) bucket.expiryRisk += 1;
    }
    return map;
  }, [facilities, analyses]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-start h-full gap-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Regional Facility Redistribution Topology
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any facility node or row to filter alerts · Dashed lines show active transfers
          </p>
        </div>
        {selectedFacilityId && (
          <button
            type="button"
            onClick={() => onSelectFacility(null)}
            className="text-xs font-medium text-teal-700 hover:text-teal-900 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear filter
          </button>
        )}
      </div>

      <div className="relative w-full aspect-[16/10] bg-slate-50 border border-slate-200 rounded-md overflow-hidden">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full"
          role="img"
          aria-label="Regional healthcare facility network map showing active redistribution corridors"
        >
          <defs>
            <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
              <path
                d="M 10 0 L 0 0 0 10"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="0.3"
              />
            </pattern>
            <marker
              id="arrow-teal"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="4"
              markerHeight="4"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0F766E" />
            </marker>
          </defs>
          <rect width="100" height="100" fill="url(#grid)" />

          {proposals.slice(0, 6).map((prop) => {
            const from = facilityMap.get(prop.fromFacilityId);
            const to = facilityMap.get(prop.toFacilityId);
            if (!from || !to) return null;

            const isUrgent = prop.priority === 'urgent';
            return (
              <line
                key={prop.id}
                x1={from.coordinates.x}
                y1={from.coordinates.y}
                x2={to.coordinates.x}
                y2={to.coordinates.y}
                stroke={isUrgent ? '#0F766E' : '#64748B'}
                strokeWidth={isUrgent ? '0.85' : '0.55'}
                strokeDasharray="2 1.5"
                markerEnd="url(#arrow-teal)"
                opacity={0.85}
              />
            );
          })}

          {facilities.map((fac) => {
            const health = facilityHealthMap.get(fac.id) ?? {
              critical: 0,
              warning: 0,
              expiryRisk: 0,
              total: 0,
            };
            const isSelected = selectedFacilityId === fac.id;
            const strokeColor =
              health.critical > 0
                ? '#DC2626'
                : health.warning > 0
                  ? '#D97706'
                  : '#0F766E';
            const fillColor = isSelected ? '#0F766E' : '#FFFFFF';
            const textColor = isSelected ? '#FFFFFF' : '#0F172A';
            const label = FACILITY_MAP_LABELS[fac.id] ?? fac.shortCode;

            return (
              <g
                key={fac.id}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Filter alerts for ${fac.name}: ${health.critical} critical, ${health.expiryRisk} expiry risks`}
                onClick={() => onSelectFacility(isSelected ? null : fac.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectFacility(isSelected ? null : fac.id);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <circle
                  cx={fac.coordinates.x}
                  cy={fac.coordinates.y}
                  r={isSelected ? 5.6 : 4.8}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 1.3 : 1}
                />
                <text
                  x={fac.coordinates.x}
                  y={fac.coordinates.y + 0.9}
                  textAnchor="middle"
                  fontSize="2.7"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                  fill={textColor}
                >
                  {fac.shortCode.replace('FAC-', '')}
                </text>
                <text
                  x={fac.coordinates.x}
                  y={fac.coordinates.y + 8.5}
                  textAnchor="middle"
                  fontSize="3.1"
                  fontWeight="600"
                  fill="#0F172A"
                >
                  {label}
                </text>
                <text
                  x={fac.coordinates.x}
                  y={fac.coordinates.y + 11.8}
                  textAnchor="middle"
                  fontSize="2.4"
                  fill={health.critical > 0 ? '#DC2626' : '#64748B'}
                >
                  {health.critical > 0
                    ? `${health.critical} critical`
                    : health.expiryRisk > 0
                      ? `${health.expiryRisk} expiry risk`
                      : 'Nominal'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact Facility Readiness Summary to balance column height and aid filtering */}
      <div className="border border-slate-200 rounded-md overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-medium text-slate-600">
          <span>Facility Network Readiness</span>
          <span className="font-mono tabular-nums text-slate-500">
            {facilities.filter((f) => f.coldChainCertified).length}/{facilities.length} Cold-Chain
          </span>
        </div>
        <div className="divide-y divide-slate-200">
          {facilities.map((fac) => {
            const health = facilityHealthMap.get(fac.id) ?? {
              critical: 0,
              warning: 0,
              expiryRisk: 0,
              total: 0,
            };
            const isSelected = selectedFacilityId === fac.id;
            return (
              <button
                key={fac.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectFacility(isSelected ? null : fac.id)}
                className={`w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                  isSelected ? 'bg-teal-50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">
                    {fac.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {fac.shortCode} · {fac.coldChainCertified ? '2–8°C Certified' : 'Ambient Only'}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  {health.critical > 0 ? (
                    <span className="text-red-600 font-semibold">
                      {health.critical} critical
                    </span>
                  ) : (
                    <span className="text-teal-700 font-medium">Balanced</span>
                  )}
                  {health.expiryRisk > 0 && (
                    <div className="text-[11px] text-amber-600">
                      {health.expiryRisk} expiry risk
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
