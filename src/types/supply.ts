export type FacilityType =
  | 'Tertiary Hospital'
  | 'District Clinic'
  | 'Rural Health Center'
  | 'Maternal Unit'
  | 'Community Pharmacy';

export interface Facility {
  id: string;
  name: string;
  shortCode: string;
  type: FacilityType;
  region: string;
  coldChainCertified: boolean;
  maxDailyTransferUnits: number;
  coordinates: { x: number; y: number };
  contactLead: string;
}

export type MedicineCategory =
  | 'Antibiotics'
  | 'Emergency & Cardiac'
  | 'Maternal & Pediatric'
  | 'Insulin & Cold-Chain'
  | 'IV Fluids & Electrolytes';

export interface Medicine {
  id: string;
  name: string;
  genericName: string;
  sku: string;
  category: MedicineCategory;
  unit: string;
  unitCostUsd: number;
  coldChainRequired: boolean;
  essentialListTier: 'WHO Core' | 'Critical Care';
  leadTimeDays: number;
  safetyBufferDays: number;
  clinicalNotes: string;
}

export interface InventoryBatch {
  id: string;
  facilityId: string;
  medicineId: string;
  lotNumber: string;
  quantity: number;
  dailyConsumptionRate: number;
  consumptionTrendPct: number;
  expiryDate: string; // YYYY-MM-DD
  incomingOrderQty: number;
}

export type StockStatus = 'critical' | 'warning' | 'nominal' | 'surplus';

export interface FacilityMedicineAnalysis {
  batchId: string;
  facilityId: string;
  facilityName: string;
  facilityShortCode: string;
  medicineId: string;
  medicineName: string;
  sku: string;
  unit: string;
  lotNumber: string;
  quantity: number;
  effectiveDailyBurn: number;
  consumptionTrendPct: number;
  daysOfSupply: number;
  projectedStockoutDate: string;
  daysToExpiry: number;
  expiryDate: string;
  stockStatus: StockStatus;
  expiryRiskLevel: 'high' | 'moderate' | 'low';
  projectedExpiryWastageUnits: number;
  wastageValueUsd: number;
  incomingOrderQty: number;
}

export interface RedistributionProposal {
  id: string;
  medicineId: string;
  medicineName: string;
  unit: string;
  coldChainRequired: boolean;
  fromFacilityId: string;
  fromFacilityName: string;
  fromFacilityShortCode: string;
  toFacilityId: string;
  toFacilityName: string;
  toFacilityShortCode: string;
  donorBatchId: string;
  donorLotNumber: string;
  donorDaysToExpiry: number;
  donorAvailableSurplus: number;
  recipientCurrentQty: number;
  recipientDaysOfSupply: number;
  recommendedQty: number;
  recipientDaysAfterTransfer: number;
  unitsSavedFromExpiry: number;
  estimatedSavingsUsd: number;
  distanceKm: number;
  estimatedTransitHours: number;
  priority: 'urgent' | 'recommended' | 'preventive';
  constraintsPassed: string[];
  rationale: string;
}

export interface TransferRecord {
  id: string;
  proposalId?: string;
  medicineId: string;
  medicineName: string;
  unit: string;
  fromFacilityId: string;
  fromFacilityName: string;
  toFacilityId: string;
  toFacilityName: string;
  quantity: number;
  lotNumber: string;
  status: 'Dispatched' | 'Delivered';
  createdAt: string;
  estimatedSavingsUsd: number;
  notes: string;
}

export interface ProcurementRecommendation {
  medicineId: string;
  medicineName: string;
  sku: string;
  category: MedicineCategory;
  unit: string;
  totalNetworkStock: number;
  totalIncomingQty: number;
  networkDailyBurn: number;
  netNetworkDaysOfSupply: number;
  internalSurplusOffsetUnits: number;
  leadTimeDays: number;
  recommendedOrderQty: number;
  estimatedCostUsd: number;
  urgency: 'Immediate' | 'Scheduled' | 'Monitor';
  orderByDate: string;
  affectedFacilitiesCount: number;
  rationale: string;
}

export interface PurchaseOrderRecord {
  id: string;
  medicineId: string;
  medicineName: string;
  unit: string;
  targetFacilityId: string;
  targetFacilityName: string;
  quantity: number;
  estimatedCostUsd: number;
  leadTimeDays: number;
  expectedArrivalDate: string;
  status: 'Submitted' | 'In Transit';
  createdAt: string;
}

export interface NetworkSummaryMetrics {
  totalUnitsAcrossNetwork: number;
  criticalStockoutsCount: number;
  warningStockoutsCount: number;
  expiringSoonUnits: number;
  wastageAtRiskUsd: number;
  recoverableSavingsUsd: number;
  activeRedistributionOpportunities: number;
  immediateProcurementCount: number;
}

export interface SemanticMatchResult {
  id: string;
  kind: 'medicine' | 'facility';
  title: string;
  subtitle: string;
  similarityScore: number;
  metadata: string;
}

export interface HighThinkingDecisionReport {
  executiveSummary: string;
  rootCauses: string[];
  affectedFacilities: Array<{
    facilityName: string;
    medicineName: string;
    riskLevel: string;
    impactDetail: string;
  }>;
  recommendedActions: Array<{
    actionTitle: string;
    ownerRole: string;
    timeframe: string;
    riskReductionImpact: string;
  }>;
  whatIfScenarioOutcome: string;
}

export interface DeepResearchStepView {
  id: string;
  type: string;
  label: string;
  detail: string;
}

export interface DeepResearchCitation {
  title: string;
  url: string;
}
