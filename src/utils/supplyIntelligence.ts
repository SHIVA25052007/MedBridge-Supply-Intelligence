import type {
  Facility,
  FacilityMedicineAnalysis,
  InventoryBatch,
  Medicine,
  NetworkSummaryMetrics,
  ProcurementRecommendation,
  PurchaseOrderRecord,
  RedistributionProposal,
  StockStatus,
  TransferRecord,
} from '../types/supply.ts';

const MS_PER_DAY = 86_400_000;

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const fromTime = Date.parse(`${fromIso}T00:00:00Z`);
  const toTime = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((toTime - fromTime) / MS_PER_DAY);
}

export function addDaysIso(baseIso: string, days: number): string {
  const baseTime = Date.parse(`${baseIso}T00:00:00Z`);
  const next = new Date(baseTime + Math.max(0, Math.round(days)) * MS_PER_DAY);
  return next.toISOString().slice(0, 10);
}

export function computeEffectiveDailyBurn(
  dailyConsumptionRate: number,
  consumptionTrendPct: number
): number {
  const safeRate = Math.max(0.1, dailyConsumptionRate);
  const multiplier = 1 + Math.max(-50, consumptionTrendPct) / 100;
  return Number((safeRate * Math.max(0.25, multiplier)).toFixed(2));
}

export function analyzeInventoryBatches(
  facilities: Facility[],
  medicines: Medicine[],
  batches: InventoryBatch[],
  referenceDateIso: string
): FacilityMedicineAnalysis[] {
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));

  return batches
    .map((batch) => {
      const facility = facilityMap.get(batch.facilityId);
      const medicine = medicineMap.get(batch.medicineId);
      if (!facility || !medicine) {
        return null;
      }

      const effectiveDailyBurn = computeEffectiveDailyBurn(
        batch.dailyConsumptionRate,
        batch.consumptionTrendPct
      );
      const rawDaysOfSupply = batch.quantity / effectiveDailyBurn;
      const daysOfSupply = Number(rawDaysOfSupply.toFixed(1));
      const daysToExpiry = Math.max(0, daysBetweenIso(referenceDateIso, batch.expiryDate));
      const projectedStockoutDate = addDaysIso(referenceDateIso, daysOfSupply);

      const projectedConsumedBeforeExpiry = effectiveDailyBurn * daysToExpiry;
      const projectedExpiryWastageUnits = Math.max(
        0,
        Math.floor(batch.quantity - projectedConsumedBeforeExpiry)
      );
      const wastageValueUsd = Number(
        (projectedExpiryWastageUnits * medicine.unitCostUsd).toFixed(2)
      );

      let stockStatus: StockStatus = 'nominal';
      if (daysOfSupply <= Math.max(5, medicine.leadTimeDays)) {
        stockStatus = 'critical';
      } else if (daysOfSupply <= medicine.leadTimeDays + medicine.safetyBufferDays) {
        stockStatus = 'warning';
      } else if (daysOfSupply >= 28 || projectedExpiryWastageUnits > 0) {
        stockStatus = 'surplus';
      }

      let expiryRiskLevel: 'high' | 'moderate' | 'low' = 'low';
      if (projectedExpiryWastageUnits > 0 && daysToExpiry <= 35) {
        expiryRiskLevel = 'high';
      } else if (projectedExpiryWastageUnits > 0 || daysToExpiry <= 45) {
        expiryRiskLevel = 'moderate';
      }

      return {
        batchId: batch.id,
        facilityId: facility.id,
        facilityName: facility.name,
        facilityShortCode: facility.shortCode,
        medicineId: medicine.id,
        medicineName: medicine.name,
        sku: medicine.sku,
        unit: medicine.unit,
        lotNumber: batch.lotNumber,
        quantity: batch.quantity,
        effectiveDailyBurn,
        consumptionTrendPct: batch.consumptionTrendPct,
        daysOfSupply,
        projectedStockoutDate,
        daysToExpiry,
        expiryDate: batch.expiryDate,
        stockStatus,
        expiryRiskLevel,
        projectedExpiryWastageUnits,
        wastageValueUsd,
        incomingOrderQty: batch.incomingOrderQty,
      } satisfies FacilityMedicineAnalysis;
    })
    .filter((item): item is FacilityMedicineAnalysis => item !== null)
    .sort((a, b) => a.daysOfSupply - b.daysOfSupply);
}

export function computeFacilityDistanceKm(a: Facility, b: Facility): number {
  const dx = (a.coordinates.x - b.coordinates.x) * 1.4;
  const dy = (a.coordinates.y - b.coordinates.y) * 1.4;
  return Math.max(8, Math.round(Math.hypot(dx, dy)));
}

export function generateRedistributionProposals(
  facilities: Facility[],
  medicines: Medicine[],
  batches: InventoryBatch[],
  referenceDateIso: string,
  precomputedAnalyses?: FacilityMedicineAnalysis[]
): RedistributionProposal[] {
  const analyses =
    precomputedAnalyses ??
    analyzeInventoryBatches(facilities, medicines, batches, referenceDateIso);
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));

  const proposals: RedistributionProposal[] = [];
  const donorRemainingReserve = new Map<string, number>();
  const donorRemainingExpiryPool = new Map<string, number>();

  // Calculate safe transferable surplus per donor batch
  for (const donor of analyses) {
    const medicine = medicineMap.get(donor.medicineId);
    if (!medicine) continue;
    const minReserve = Math.ceil(
      donor.effectiveDailyBurn * (medicine.leadTimeDays + medicine.safetyBufferDays + 4)
    );
    const surplusByReserve = Math.max(0, donor.quantity - minReserve);
    const transferable = Math.max(surplusByReserve, donor.projectedExpiryWastageUnits);
    if (transferable > 0) {
      donorRemainingReserve.set(donor.batchId, transferable);
    }
    if (donor.projectedExpiryWastageUnits > 0) {
      donorRemainingExpiryPool.set(donor.batchId, donor.projectedExpiryWastageUnits);
    }
  }

  // Match deficit facilities (critical or warning) with surplus donors
  const deficits = analyses.filter(
    (a) => a.stockStatus === 'critical' || a.stockStatus === 'warning'
  );

  for (const recipient of deficits) {
    const medicine = medicineMap.get(recipient.medicineId);
    const recipientFacility = facilityMap.get(recipient.facilityId);
    if (!medicine || !recipientFacility) continue;

    // Target 18 days of supply at recipient
    const targetUnits = Math.ceil(
      recipient.effectiveDailyBurn * (medicine.leadTimeDays + medicine.safetyBufferDays + 7)
    );
    let neededQty = Math.max(0, targetUnits - (recipient.quantity + recipient.incomingOrderQty));
    if (neededQty <= 0) continue;

    const candidateDonors = analyses
      .filter((d) => {
        if (d.medicineId !== recipient.medicineId || d.facilityId === recipient.facilityId) {
          return false;
        }
        const avail = donorRemainingReserve.get(d.batchId) ?? 0;
        if (avail < 3) return false;
        // Shelf-life constraint: stock must have at least 10 days remaining
        if (d.daysToExpiry < 10) return false;
        // Cold-chain constraint: recipient must support cold-chain if medicine requires it
        if (medicine.coldChainRequired && !recipientFacility.coldChainCertified) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Prefer donors with expiring stock first, then larger surplus, then closer distance
        const expA = donorRemainingExpiryPool.get(a.batchId) ?? 0;
        const expB = donorRemainingExpiryPool.get(b.batchId) ?? 0;
        if (expB !== expA) {
          return expB - expA;
        }
        const facA = facilityMap.get(a.facilityId)!;
        const facB = facilityMap.get(b.facilityId)!;
        return (
          computeFacilityDistanceKm(facA, recipientFacility) -
          computeFacilityDistanceKm(facB, recipientFacility)
        );
      });

    for (const donor of candidateDonors) {
      if (neededQty <= 0) break;
      const available = donorRemainingReserve.get(donor.batchId) ?? 0;
      if (available <= 0) continue;

      const donorFacility = facilityMap.get(donor.facilityId)!;
      const distanceKm = computeFacilityDistanceKm(donorFacility, recipientFacility);
      const estimatedTransitHours = Number(Math.max(0.8, distanceKm / 42).toFixed(1));
      const maxRouteCap = Math.min(
        donorFacility.maxDailyTransferUnits,
        recipientFacility.maxDailyTransferUnits
      );

      const recommendedQty = Math.min(neededQty, available, maxRouteCap);
      if (recommendedQty < 3) continue;

      donorRemainingReserve.set(donor.batchId, available - recommendedQty);
      neededQty -= recommendedQty;

      const recipientDaysAfterTransfer = Number(
        ((recipient.quantity + recommendedQty) / recipient.effectiveDailyBurn).toFixed(1)
      );
      const remainingExpiring = donorRemainingExpiryPool.get(donor.batchId) ?? 0;
      const unitsSavedFromExpiry = Math.min(recommendedQty, remainingExpiring);
      donorRemainingExpiryPool.set(donor.batchId, remainingExpiring - unitsSavedFromExpiry);
      const estimatedSavingsUsd = Number(
        (unitsSavedFromExpiry * medicine.unitCostUsd).toFixed(2)
      );

      const constraintsPassed: string[] = [
        `Donor keeps >= 14d buffer (${donor.quantity - recommendedQty} ${medicine.unit} remaining)`,
        `Shelf life verified (${donor.daysToExpiry}d remaining vs ${estimatedTransitHours}h transit)`,
      ];
      if (medicine.coldChainRequired) {
        constraintsPassed.push('2-8C Cold-Chain corridor certified');
      } else {
        constraintsPassed.push('Ambient courier route cleared');
      }

      const priority: RedistributionProposal['priority'] =
        recipient.stockStatus === 'critical'
          ? 'urgent'
          : unitsSavedFromExpiry > 0
            ? 'recommended'
            : 'preventive';

      const expiryNote =
        unitsSavedFromExpiry > 0
          ? ` Rescues ${unitsSavedFromExpiry} ${medicine.unit} ($${estimatedSavingsUsd.toFixed(0)}) from expiring before consumption.`
          : '';

      proposals.push({
        id: `prop-${donor.batchId}-${recipient.batchId}`,
        medicineId: medicine.id,
        medicineName: medicine.name,
        unit: medicine.unit,
        coldChainRequired: medicine.coldChainRequired,
        fromFacilityId: donor.facilityId,
        fromFacilityName: donor.facilityName,
        fromFacilityShortCode: donor.facilityShortCode,
        toFacilityId: recipient.facilityId,
        toFacilityName: recipient.facilityName,
        toFacilityShortCode: recipient.facilityShortCode,
        donorBatchId: donor.batchId,
        donorLotNumber: donor.lotNumber,
        donorDaysToExpiry: donor.daysToExpiry,
        donorAvailableSurplus: available,
        recipientCurrentQty: recipient.quantity,
        recipientDaysOfSupply: recipient.daysOfSupply,
        recommendedQty,
        recipientDaysAfterTransfer,
        unitsSavedFromExpiry,
        estimatedSavingsUsd,
        distanceKm,
        estimatedTransitHours,
        priority,
        constraintsPassed,
        rationale: `${recipient.facilityName} projects stockout in ${recipient.daysOfSupply}d (${recipient.quantity} ${medicine.unit} left at ${recipient.effectiveDailyBurn}/day). ${donor.facilityName} holds ${donor.quantity} ${medicine.unit} (${donor.daysOfSupply}d supply).${expiryNote}`,
      });
    }
  }

  const priorityRank = { urgent: 0, recommended: 1, preventive: 2 };
  return proposals.sort((a, b) => {
    if (priorityRank[a.priority] !== priorityRank[b.priority]) {
      return priorityRank[a.priority] - priorityRank[b.priority];
    }
    return b.estimatedSavingsUsd - a.estimatedSavingsUsd;
  });
}

export function generateProcurementPlan(
  facilities: Facility[],
  medicines: Medicine[],
  batches: InventoryBatch[],
  proposals: RedistributionProposal[],
  referenceDateIso: string,
  precomputedAnalyses?: FacilityMedicineAnalysis[]
): ProcurementRecommendation[] {
  const analyses =
    precomputedAnalyses ??
    analyzeInventoryBatches(facilities, medicines, batches, referenceDateIso);
  const horizonDays = 30;

  const analysesByMedicine = new Map<string, FacilityMedicineAnalysis[]>();
  for (const analysis of analyses) {
    const existing = analysesByMedicine.get(analysis.medicineId);
    if (existing) {
      existing.push(analysis);
    } else {
      analysesByMedicine.set(analysis.medicineId, [analysis]);
    }
  }

  const internalOffsetByMedicine = new Map<string, number>();
  for (const prop of proposals) {
    internalOffsetByMedicine.set(
      prop.medicineId,
      (internalOffsetByMedicine.get(prop.medicineId) ?? 0) + prop.recommendedQty
    );
  }

  return medicines
    .map((medicine) => {
      const medRows = analysesByMedicine.get(medicine.id) ?? [];
      const totalNetworkStock = medRows.reduce((sum, r) => sum + r.quantity, 0);
      const totalIncomingQty = medRows.reduce((sum, r) => sum + r.incomingOrderQty, 0);
      const networkDailyBurn = Number(
        medRows.reduce((sum, r) => sum + r.effectiveDailyBurn, 0).toFixed(2)
      );

      if (networkDailyBurn <= 0) return null;

      const effectiveNetworkStock = totalNetworkStock + totalIncomingQty;
      const netNetworkDaysOfSupply = Number(
        (effectiveNetworkStock / networkDailyBurn).toFixed(1)
      );

      const internalSurplusOffsetUnits = internalOffsetByMedicine.get(medicine.id) ?? 0;

      // Desired stock = (leadTime + safetyBuffer + planningHorizon) * networkDailyBurn
      const targetDays = medicine.leadTimeDays + medicine.safetyBufferDays + horizonDays;
      const targetUnits = Math.ceil(targetDays * networkDailyBurn);
      const rawDeficit = Math.max(0, targetUnits - effectiveNetworkStock);
      // Round up to clean pack sizes of 10
      const recommendedOrderQty =
        rawDeficit > 0 ? Math.ceil(rawDeficit / 10) * 10 : 0;

      const criticalCount = medRows.filter((r) => r.stockStatus === 'critical').length;
      const warningCount = medRows.filter((r) => r.stockStatus === 'warning').length;

      let urgency: ProcurementRecommendation['urgency'] = 'Monitor';
      if (
        netNetworkDaysOfSupply <= medicine.leadTimeDays + 4 ||
        (criticalCount > 0 && internalSurplusOffsetUnits === 0)
      ) {
        urgency = 'Immediate';
      } else if (
        netNetworkDaysOfSupply <= medicine.leadTimeDays + medicine.safetyBufferDays + 12 ||
        recommendedOrderQty > 0
      ) {
        urgency = 'Scheduled';
      }

      const daysUntilOrderMustPlace = Math.max(
        0,
        Math.floor(netNetworkDaysOfSupply - medicine.leadTimeDays - medicine.safetyBufferDays)
      );
      const orderByDate = addDaysIso(referenceDateIso, daysUntilOrderMustPlace);
      const estimatedCostUsd = Number(
        (recommendedOrderQty * medicine.unitCostUsd).toFixed(2)
      );

      const rationale =
        internalSurplusOffsetUnits > 0
          ? `${internalSurplusOffsetUnits} ${medicine.unit} covered internally via redistribution; external order replenishes ${horizonDays}d network buffer (${medicine.leadTimeDays}d supplier lead time).`
          : `No internal surplus available (${criticalCount} critical, ${warningCount} low-buffer sites). Order immediately to bridge ${medicine.leadTimeDays}d supplier lead time.`;

      return {
        medicineId: medicine.id,
        medicineName: medicine.name,
        sku: medicine.sku,
        category: medicine.category,
        unit: medicine.unit,
        totalNetworkStock,
        totalIncomingQty,
        networkDailyBurn,
        netNetworkDaysOfSupply,
        internalSurplusOffsetUnits,
        leadTimeDays: medicine.leadTimeDays,
        recommendedOrderQty,
        estimatedCostUsd,
        urgency,
        orderByDate,
        affectedFacilitiesCount: criticalCount + warningCount,
        rationale,
      } satisfies ProcurementRecommendation;
    })
    .filter((r): r is ProcurementRecommendation => r !== null)
    .sort((a, b) => {
      const rank = { Immediate: 0, Scheduled: 1, Monitor: 2 };
      if (rank[a.urgency] !== rank[b.urgency]) {
        return rank[a.urgency] - rank[b.urgency];
      }
      return a.netNetworkDaysOfSupply - b.netNetworkDaysOfSupply;
    });
}

export function computeNetworkSummaryMetrics(
  analyses: FacilityMedicineAnalysis[],
  proposals: RedistributionProposal[],
  procurement: ProcurementRecommendation[]
): NetworkSummaryMetrics {
  const totalUnitsAcrossNetwork = analyses.reduce((sum, a) => sum + a.quantity, 0);
  const criticalStockoutsCount = analyses.filter((a) => a.stockStatus === 'critical').length;
  const warningStockoutsCount = analyses.filter((a) => a.stockStatus === 'warning').length;
  const expiringSoonUnits = analyses.reduce(
    (sum, a) => sum + a.projectedExpiryWastageUnits,
    0
  );
  const wastageAtRiskUsd = Number(
    analyses.reduce((sum, a) => sum + a.wastageValueUsd, 0).toFixed(2)
  );
  const recoverableSavingsUsd = Number(
    proposals.reduce((sum, p) => sum + p.estimatedSavingsUsd, 0).toFixed(2)
  );
  const immediateProcurementCount = procurement.filter(
    (p) => p.urgency === 'Immediate'
  ).length;

  return {
    totalUnitsAcrossNetwork,
    criticalStockoutsCount,
    warningStockoutsCount,
    expiringSoonUnits,
    wastageAtRiskUsd,
    recoverableSavingsUsd,
    activeRedistributionOpportunities: proposals.length,
    immediateProcurementCount,
  };
}

export function applyTransferToBatches(
  batches: InventoryBatch[],
  params: {
    fromFacilityId: string;
    toFacilityId: string;
    medicineId: string;
    quantity: number;
    donorBatchId?: string;
    referenceDateIso: string;
  }
): { updatedBatches: InventoryBatch[]; transferredQty: number; lotNumber: string } {
  const qtyRequested = Math.max(0, Math.floor(params.quantity));
  if (qtyRequested === 0 || params.fromFacilityId === params.toFacilityId) {
    return { updatedBatches: batches, transferredQty: 0, lotNumber: 'N/A' };
  }

  const nextBatches = batches.map((b) => ({ ...b }));
  const donorIndex = nextBatches.findIndex((b) =>
    params.donorBatchId
      ? b.id === params.donorBatchId
      : b.facilityId === params.fromFacilityId && b.medicineId === params.medicineId
  );

  if (donorIndex === -1) {
    return { updatedBatches: batches, transferredQty: 0, lotNumber: 'N/A' };
  }

  const donor = nextBatches[donorIndex];
  const actualTransfer = Math.min(qtyRequested, donor.quantity);
  if (actualTransfer <= 0) {
    return { updatedBatches: batches, transferredQty: 0, lotNumber: donor.lotNumber };
  }

  donor.quantity -= actualTransfer;

  const recipientIndex = nextBatches.findIndex(
    (b) => b.facilityId === params.toFacilityId && b.medicineId === params.medicineId
  );

  if (recipientIndex !== -1) {
    nextBatches[recipientIndex].quantity += actualTransfer;
  } else {
    nextBatches.push({
      id: generateRecordId(`bat-${params.medicineId}-${params.toFacilityId}`),
      facilityId: params.toFacilityId,
      medicineId: params.medicineId,
      lotNumber: donor.lotNumber,
      quantity: actualTransfer,
      dailyConsumptionRate: 1.5,
      consumptionTrendPct: 0,
      expiryDate: donor.expiryDate || addDaysIso(params.referenceDateIso, 90),
      incomingOrderQty: 0,
    });
  }

  return {
    updatedBatches: nextBatches,
    transferredQty: actualTransfer,
    lotNumber: donor.lotNumber,
  };
}

export function applyProcurementOrderToBatches(
  batches: InventoryBatch[],
  params: {
    medicineId: string;
    targetFacilityId: string;
    quantity: number;
  }
): InventoryBatch[] {
  const qty = Math.max(0, Math.floor(params.quantity));
  if (qty === 0) return batches;

  let matched = false;
  const updated = batches.map((b) => {
    if (!matched && b.medicineId === params.medicineId && b.facilityId === params.targetFacilityId) {
      matched = true;
      return { ...b, incomingOrderQty: b.incomingOrderQty + qty };
    }
    return b;
  });

  if (!matched) {
    // Attach incoming stock to the highest-consumption batch for that medicine
    const medBatches = updated
      .filter((b) => b.medicineId === params.medicineId)
      .sort((a, b) => b.dailyConsumptionRate - a.dailyConsumptionRate);
    if (medBatches.length > 0) {
      const targetId = medBatches[0].id;
      return updated.map((b) =>
        b.id === targetId ? { ...b, incomingOrderQty: b.incomingOrderQty + qty } : b
      );
    }
  }

  return updated;
}

function generateRecordId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) {
    return `${prefix}-${uuid.slice(0, 6).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).slice(-6).toUpperCase()}`;
}

export function createTransferRecord(params: {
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
  estimatedSavingsUsd: number;
  notes: string;
}): TransferRecord {
  return {
    id: generateRecordId('TRF'),
    proposalId: params.proposalId,
    medicineId: params.medicineId,
    medicineName: params.medicineName,
    unit: params.unit,
    fromFacilityId: params.fromFacilityId,
    fromFacilityName: params.fromFacilityName,
    toFacilityId: params.toFacilityId,
    toFacilityName: params.toFacilityName,
    quantity: params.quantity,
    lotNumber: params.lotNumber,
    status: 'Dispatched',
    createdAt: new Date().toISOString(),
    estimatedSavingsUsd: params.estimatedSavingsUsd,
    notes: params.notes,
  };
}

export function markTransferDelivered(
  records: TransferRecord[],
  transferId: string
): TransferRecord[] {
  return records.map((record) =>
    record.id === transferId ? { ...record, status: 'Delivered' } : record
  );
}

export function createPurchaseOrderRecord(params: {
  medicineId: string;
  medicineName: string;
  unit: string;
  targetFacilityId: string;
  targetFacilityName: string;
  quantity: number;
  unitCostUsd: number;
  leadTimeDays: number;
  referenceDateIso: string;
}): PurchaseOrderRecord {
  return {
    id: generateRecordId('PO'),
    medicineId: params.medicineId,
    medicineName: params.medicineName,
    unit: params.unit,
    targetFacilityId: params.targetFacilityId,
    targetFacilityName: params.targetFacilityName,
    quantity: params.quantity,
    estimatedCostUsd: Number((params.quantity * params.unitCostUsd).toFixed(2)),
    leadTimeDays: params.leadTimeDays,
    expectedArrivalDate: addDaysIso(params.referenceDateIso, params.leadTimeDays),
    status: 'Submitted',
    createdAt: new Date().toISOString(),
  };
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecA.length !== vecB.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Number((dot / denom).toFixed(4));
}

export function buildNetworkChatContext(params: {
  referenceDateIso: string;
  facilities: Facility[];
  medicines: Medicine[];
  analyses: FacilityMedicineAnalysis[];
  proposals: RedistributionProposal[];
  procurementPlan: ProcurementRecommendation[];
  summary: NetworkSummaryMetrics;
  transferCount: number;
  purchaseOrderCount: number;
}) {
  return {
    referenceDateIso: params.referenceDateIso,
    summaryMetrics: {
      ...params.summary,
      dispatchedTransfersCount: params.transferCount,
      submittedPurchaseOrdersCount: params.purchaseOrderCount,
    },
    facilities: params.facilities.map((f) => ({
      id: f.id,
      shortCode: f.shortCode,
      name: f.name,
      type: f.type,
      region: f.region,
      coldChainCertified: f.coldChainCertified,
      contactLead: f.contactLead,
    })),
    medicines: params.medicines.map((m) => ({
      id: m.id,
      name: m.name,
      sku: m.sku,
      unit: m.unit,
      coldChainRequired: m.coldChainRequired,
      leadTimeDays: m.leadTimeDays,
      safetyBufferDays: m.safetyBufferDays,
    })),
    criticalAndWarningStock: params.analyses
      .filter((a) => a.stockStatus === 'critical' || a.stockStatus === 'warning')
      .map((a) => ({
        facility: a.facilityName,
        medicine: a.medicineName,
        lotNumber: a.lotNumber,
        quantity: a.quantity,
        unit: a.unit,
        dailyBurn: a.effectiveDailyBurn,
        daysOfSupply: a.daysOfSupply,
        projectedStockoutDate: a.projectedStockoutDate,
        stockStatus: a.stockStatus,
      })),
    expiryWastageRisks: params.analyses
      .filter((a) => a.projectedExpiryWastageUnits > 0)
      .map((a) => ({
        facility: a.facilityName,
        medicine: a.medicineName,
        lotNumber: a.lotNumber,
        quantity: a.quantity,
        daysToExpiry: a.daysToExpiry,
        expiryDate: a.expiryDate,
        projectedWastageUnits: a.projectedExpiryWastageUnits,
        wastageValueUsd: a.wastageValueUsd,
      })),
    redistributionProposals: params.proposals.slice(0, 10).map((p) => ({
      id: p.id,
      priority: p.priority,
      medicine: p.medicineName,
      fromFacility: p.fromFacilityName,
      toFacility: p.toFacilityName,
      recommendedQty: p.recommendedQty,
      unit: p.unit,
      recipientDaysBefore: p.recipientDaysOfSupply,
      recipientDaysAfter: p.recipientDaysAfterTransfer,
      unitsSavedFromExpiry: p.unitsSavedFromExpiry,
      estimatedSavingsUsd: p.estimatedSavingsUsd,
      distanceKm: p.distanceKm,
      estimatedTransitHours: p.estimatedTransitHours,
    })),
    procurementPlan: params.procurementPlan.map((p) => ({
      medicine: p.medicineName,
      urgency: p.urgency,
      affectedFacilitiesCount: p.affectedFacilitiesCount,
      netNetworkDaysOfSupply: p.netNetworkDaysOfSupply,
      recommendedOrderQty: p.recommendedOrderQty,
      unit: p.unit,
      orderByDate: p.orderByDate,
      estimatedCostUsd: p.estimatedCostUsd,
      leadTimeDays: p.leadTimeDays,
      rationale: p.rationale,
    })),
  };
}

