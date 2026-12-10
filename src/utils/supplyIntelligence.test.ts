import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysIso,
  analyzeInventoryBatches,
  applyProcurementOrderToBatches,
  applyTransferToBatches,
  buildNetworkChatContext,
  computeEffectiveDailyBurn,
  computeFacilityDistanceKm,
  computeNetworkSummaryMetrics,
  cosineSimilarity,
  createTransferRecord,
  daysBetweenIso,
  generateProcurementPlan,
  generateRedistributionProposals,
  markTransferDelivered,
} from './supplyIntelligence.ts';
import {
  buildSeedBatchesForDate,
  getTodayIsoDate,
  isValidIsoDate,
  REFERENCE_DATE_ISO,
  SEED_BATCHES,
  SEED_FACILITIES,
  SEED_MEDICINES,
} from '../data/seedNetwork.ts';
import type { InventoryBatch } from '../types/supply.ts';

test('date helpers compute signed day differences and forward ISO dates accurately', () => {
  assert.equal(daysBetweenIso('2026-12-09', '2026-12-13'), 4);
  assert.equal(daysBetweenIso('2026-12-15', '2026-12-09'), -6);
  assert.equal(addDaysIso('2026-12-09', 4), '2026-12-13');
  assert.equal(addDaysIso('2026-12-09', -5), '2026-12-09');
});

test('effective daily burn enforces safe floor and trend surge multipliers', () => {
  assert.equal(computeEffectiveDailyBurn(0, 0), 0.1);
  assert.equal(computeEffectiveDailyBurn(10, 20), 12);
  assert.equal(computeEffectiveDailyBurn(10, -90), 5);
});

test('predicts Amoxicillin stockout at Metro General (Facility A) in 4 days', () => {
  const analyses = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const facAAmox = analyses.find(
    (a) => a.facilityId === 'fac-a' && a.medicineId === 'med-amox'
  );
  assert.ok(facAAmox, 'Metro General Amoxicillin analysis must exist');
  assert.equal(facAAmox.quantity, 5);
  assert.equal(facAAmox.daysOfSupply, 4);
  assert.equal(facAAmox.stockStatus, 'critical');
});

test('identifies expiry wastage risk at District Clinic North (Facility B) for Amoxicillin', () => {
  const analyses = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const facBAmox = analyses.find(
    (a) => a.facilityId === 'fac-b' && a.medicineId === 'med-amox'
  );
  assert.ok(facBAmox);
  assert.equal(facBAmox.stockStatus, 'surplus');
  assert.ok(facBAmox.projectedExpiryWastageUnits > 0);
  assert.ok(facBAmox.wastageValueUsd > 0);
});

test('generates urgent redistribution proposal from Facility B to Facility A and respects cold-chain', () => {
  const proposals = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const amoxTransfer = proposals.find(
    (p) =>
      p.medicineId === 'med-amox' &&
      p.fromFacilityId === 'fac-b' &&
      p.toFacilityId === 'fac-a'
  );
  assert.ok(amoxTransfer, 'Amoxicillin transfer from Fac B to Fac A should be proposed');
  assert.equal(amoxTransfer.priority, 'urgent');
  assert.ok(amoxTransfer.recommendedQty >= 15);
  assert.ok(amoxTransfer.unitsSavedFromExpiry > 0);

  // Ensure no cold-chain medicine is ever routed to non-cold-chain Rural Health Center East (fac-c)
  const invalidColdChain = proposals.find(
    (p) => p.coldChainRequired && p.toFacilityId === 'fac-c'
  );
  assert.equal(invalidColdChain, undefined);
});

test('excludes near-expiry donor lots (<10 days remaining) from redistribution proposals', () => {
  const shortExpiryBatches: InventoryBatch[] = [
    {
      id: 'b-need',
      facilityId: 'fac-a',
      medicineId: 'med-amox',
      lotNumber: 'LOT-A',
      quantity: 2,
      dailyConsumptionRate: 2.0,
      consumptionTrendPct: 0,
      expiryDate: '2027-06-01',
      incomingOrderQty: 0,
    },
    {
      id: 'b-short-donor',
      facilityId: 'fac-b',
      medicineId: 'med-amox',
      lotNumber: 'LOT-SHORT',
      quantity: 120,
      dailyConsumptionRate: 1.0,
      consumptionTrendPct: 0,
      expiryDate: '2026-12-15', // only 6 days left
      incomingOrderQty: 0,
    },
  ];
  const proposals = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    shortExpiryBatches,
    REFERENCE_DATE_ISO
  );
  assert.equal(proposals.length, 0);
});

test('applying a transfer updates donor & recipient stock and resolves recipient critical status', () => {
  const { updatedBatches, transferredQty } = applyTransferToBatches(SEED_BATCHES, {
    fromFacilityId: 'fac-b',
    toFacilityId: 'fac-a',
    medicineId: 'med-amox',
    quantity: 25,
    donorBatchId: 'bat-amox-b',
    referenceDateIso: REFERENCE_DATE_ISO,
  });

  assert.equal(transferredQty, 25);
  const after = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    updatedBatches,
    REFERENCE_DATE_ISO
  );
  const facAAmoxAfter = after.find(
    (a) => a.facilityId === 'fac-a' && a.medicineId === 'med-amox'
  );
  const facBAmoxAfter = after.find(
    (a) => a.facilityId === 'fac-b' && a.medicineId === 'med-amox'
  );
  assert.equal(facAAmoxAfter?.quantity, 30);
  assert.equal(facBAmoxAfter?.quantity, 75);
  assert.notEqual(facAAmoxAfter?.stockStatus, 'critical');
});

test('markTransferDelivered transitions dispatched transfer status immutably', () => {
  const record = createTransferRecord({
    medicineId: 'med-amox',
    medicineName: 'Amoxicillin 500mg IV',
    unit: 'vials',
    fromFacilityId: 'fac-b',
    fromFacilityName: 'District Clinic North',
    toFacilityId: 'fac-a',
    toFacilityName: 'Metro General Hospital',
    quantity: 20,
    lotNumber: 'LOT-AMX-2603B',
    estimatedSavingsUsd: 170,
    notes: 'Test dispatch',
  });
  assert.equal(record.status, 'Dispatched');
  const updated = markTransferDelivered([record], record.id);
  assert.equal(updated[0].status, 'Delivered');
  assert.equal(record.status, 'Dispatched');
});

test('procurement planner flags Epinephrine as Immediate, deducts Amoxicillin surplus, and handles fallback facility POs', () => {
  const proposals = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const plan = generateProcurementPlan(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    proposals,
    REFERENCE_DATE_ISO
  );
  const epiPlan = plan.find((p) => p.medicineId === 'med-epi');
  assert.ok(epiPlan);
  assert.equal(epiPlan.urgency, 'Immediate');
  assert.ok(epiPlan.recommendedOrderQty > 0);

  const amoxPlan = plan.find((p) => p.medicineId === 'med-amox');
  assert.ok(amoxPlan);
  assert.ok(amoxPlan.internalSurplusOffsetUnits > 0);

  const updated = applyProcurementOrderToBatches(SEED_BATCHES, {
    medicineId: 'med-epi',
    targetFacilityId: 'fac-a',
    quantity: 200,
  });
  const epiA = updated.find((b) => b.facilityId === 'fac-a' && b.medicineId === 'med-epi');
  assert.equal(epiA?.incomingOrderQty, 200);

  // Zero-quantity PO is a no-op
  const noop = applyProcurementOrderToBatches(SEED_BATCHES, {
    medicineId: 'med-epi',
    targetFacilityId: 'fac-a',
    quantity: 0,
  });
  assert.equal(noop, SEED_BATCHES);
});

test('network summary, distance helper, and cosine similarity calculations are accurate', () => {
  const analyses = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const proposals = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const plan = generateProcurementPlan(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    proposals,
    REFERENCE_DATE_ISO
  );
  const summary = computeNetworkSummaryMetrics(analyses, proposals, plan);
  assert.ok(summary.criticalStockoutsCount >= 5);
  assert.ok(summary.recoverableSavingsUsd > 0);
  assert.ok(summary.recoverableSavingsUsd <= summary.wastageAtRiskUsd);

  assert.ok(computeFacilityDistanceKm(SEED_FACILITIES[0], SEED_FACILITIES[1]) >= 8);
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
});

test('transfer edge cases reject same-facility transfers and create recipient lots when absent', () => {
  const sameFac = applyTransferToBatches(SEED_BATCHES, {
    fromFacilityId: 'fac-a',
    toFacilityId: 'fac-a',
    medicineId: 'med-amox',
    quantity: 5,
    referenceDateIso: REFERENCE_DATE_ISO,
  });
  assert.equal(sameFac.transferredQty, 0);

  // Transfer Amoxicillin from Fac B to Fac D (which previously had no Amoxicillin batch)
  const newLot = applyTransferToBatches(SEED_BATCHES, {
    fromFacilityId: 'fac-b',
    toFacilityId: 'fac-d',
    medicineId: 'med-amox',
    quantity: 12,
    donorBatchId: 'bat-amox-b',
    referenceDateIso: REFERENCE_DATE_ISO,
  });
  assert.equal(newLot.transferredQty, 12);
  const createdBatch = newLot.updatedBatches.find(
    (b) => b.facilityId === 'fac-d' && b.medicineId === 'med-amox'
  );
  assert.ok(createdBatch);
  assert.equal(createdBatch.quantity, 12);
});

test('precomputed analyses match default proposal and procurement outputs', () => {
  const analyses = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const proposalsA = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const proposalsB = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO,
    analyses
  );
  assert.deepEqual(proposalsA, proposalsB);

  const planA = generateProcurementPlan(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    proposalsA,
    REFERENCE_DATE_ISO
  );
  const planB = generateProcurementPlan(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    proposalsB,
    REFERENCE_DATE_ISO,
    analyses
  );
  assert.deepEqual(planA, planB);
});

test('buildSeedBatchesForDate shifts batch expiry dates symmetrically and preserves risk profile', () => {
  assert.equal(isValidIsoDate('2026-12-09'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);

  const formatted = getTodayIsoDate(new Date(2026, 3, 5)); // April 5, 2026 local
  assert.equal(formatted, '2026-04-05');

  const baseAnalyses = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const baseProposals = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO,
    baseAnalyses
  );

  for (const targetDate of ['2026-12-16', '2026-06-01']) {
    const shiftedBatches = buildSeedBatchesForDate(targetDate);
    assert.equal(shiftedBatches.length, SEED_BATCHES.length);
    const shiftedAnalyses = analyzeInventoryBatches(
      SEED_FACILITIES,
      SEED_MEDICINES,
      shiftedBatches,
      targetDate
    );
    const shiftedProposals = generateRedistributionProposals(
      SEED_FACILITIES,
      SEED_MEDICINES,
      shiftedBatches,
      targetDate,
      shiftedAnalyses
    );
    assert.deepEqual(
      shiftedAnalyses.map((a) => ({
        id: a.batchId,
        daysToExpiry: a.daysToExpiry,
        stockStatus: a.stockStatus,
      })),
      baseAnalyses.map((a) => ({
        id: a.batchId,
        daysToExpiry: a.daysToExpiry,
        stockStatus: a.stockStatus,
      }))
    );
    assert.equal(shiftedProposals.length, baseProposals.length);
  }
});

test('buildNetworkChatContext packages live risks, proposals, and transfer counts accurately', () => {
  const analyses = analyzeInventoryBatches(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO
  );
  const proposals = generateRedistributionProposals(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    REFERENCE_DATE_ISO,
    analyses
  );
  const procurementPlan = generateProcurementPlan(
    SEED_FACILITIES,
    SEED_MEDICINES,
    SEED_BATCHES,
    proposals,
    REFERENCE_DATE_ISO,
    analyses
  );
  const summary = computeNetworkSummaryMetrics(analyses, proposals, procurementPlan);

  const ctx = buildNetworkChatContext({
    referenceDateIso: REFERENCE_DATE_ISO,
    facilities: SEED_FACILITIES,
    medicines: SEED_MEDICINES,
    analyses,
    proposals,
    procurementPlan,
    summary,
    transferCount: 2,
    purchaseOrderCount: 1,
  });

  assert.equal(ctx.referenceDateIso, REFERENCE_DATE_ISO);
  assert.equal(ctx.facilities.length, 5);
  assert.equal(ctx.summaryMetrics.dispatchedTransfersCount, 2);
  assert.equal(ctx.summaryMetrics.submittedPurchaseOrdersCount, 1);
  assert.ok(ctx.criticalAndWarningStock.length > 0);
  assert.ok(ctx.redistributionProposals.length > 0);
});
