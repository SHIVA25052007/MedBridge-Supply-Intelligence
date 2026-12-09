import type { Facility, InventoryBatch, Medicine } from '../types/supply.ts';

export const REFERENCE_DATE_ISO = '2026-12-09';

const MS_PER_DAY = 86_400_000;

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(timestamp)) {
    return false;
  }
  return new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildSeedBatchesForDate(referenceDateIso: string): InventoryBatch[] {
  const targetIso = isValidIsoDate(referenceDateIso) ? referenceDateIso : REFERENCE_DATE_ISO;
  const anchorMs = Date.parse(`${REFERENCE_DATE_ISO}T00:00:00Z`);
  const targetMs = Date.parse(`${targetIso}T00:00:00Z`);
  const offsetDays = Math.round((targetMs - anchorMs) / MS_PER_DAY);
  const offsetMs = offsetDays * MS_PER_DAY;

  return SEED_BATCHES.map((batch) => {
    if (offsetMs === 0) {
      return { ...batch };
    }
    const batchExpiryMs = Date.parse(`${batch.expiryDate}T00:00:00Z`);
    const shiftedExpiry = new Date(batchExpiryMs + offsetMs).toISOString().slice(0, 10);
    return {
      ...batch,
      expiryDate: shiftedExpiry,
    };
  });
}

export const SEED_FACILITIES: Facility[] = [
  {
    id: 'fac-a',
    name: 'Metro General Hospital',
    shortCode: 'FAC-A',
    type: 'Tertiary Hospital',
    region: 'Central Metro',
    coldChainCertified: true,
    maxDailyTransferUnits: 450,
    coordinates: { x: 46, y: 48 },
    contactLead: 'Dr. Arjun Mehta',
  },
  {
    id: 'fac-b',
    name: 'District Clinic North',
    shortCode: 'FAC-B',
    type: 'District Clinic',
    region: 'Northern Corridor',
    coldChainCertified: true,
    maxDailyTransferUnits: 300,
    coordinates: { x: 24, y: 20 },
    contactLead: 'Pharm. Priya Nair',
  },
  {
    id: 'fac-c',
    name: 'Rural Health Center East',
    shortCode: 'FAC-C',
    type: 'Rural Health Center',
    region: 'Eastern Valley',
    coldChainCertified: false,
    maxDailyTransferUnits: 180,
    coordinates: { x: 80, y: 34 },
    contactLead: 'Nurse Kavita Rao',
  },
  {
    id: 'fac-d',
    name: 'Maternal & Child Unit South',
    shortCode: 'FAC-D',
    type: 'Maternal Unit',
    region: 'Southern Basin',
    coldChainCertified: true,
    maxDailyTransferUnits: 240,
    coordinates: { x: 52, y: 80 },
    contactLead: 'Dr. Elena Rostova',
  },
  {
    id: 'fac-e',
    name: 'Community Pharmacy West',
    shortCode: 'FAC-E',
    type: 'Community Pharmacy',
    region: 'Western Suburbs',
    coldChainCertified: true,
    maxDailyTransferUnits: 260,
    coordinates: { x: 16, y: 66 },
    contactLead: 'Pharm. Daniel Okafor',
  },
];

export const SEED_MEDICINES: Medicine[] = [
  {
    id: 'med-amox',
    name: 'Amoxicillin 500mg IV',
    genericName: 'Amoxicillin Sodium',
    sku: 'ABX-500-IV',
    category: 'Antibiotics',
    unit: 'vials',
    unitCostUsd: 8.5,
    coldChainRequired: false,
    essentialListTier: 'WHO Core',
    leadTimeDays: 6,
    safetyBufferDays: 5,
    clinicalNotes:
      'Broad-spectrum beta-lactam antibiotic used for acute bacterial pneumonia, sepsis, pediatric infections, and surgical prophylaxis.',
  },
  {
    id: 'med-ins',
    name: 'Insulin Glargine 100U/mL',
    genericName: 'Insulin Glargine',
    sku: 'END-100-CC',
    category: 'Insulin & Cold-Chain',
    unit: 'pens',
    unitCostUsd: 24.0,
    coldChainRequired: true,
    essentialListTier: 'WHO Core',
    leadTimeDays: 9,
    safetyBufferDays: 6,
    clinicalNotes:
      'Long-acting basal insulin requiring strict 2C to 8C cold-chain refrigeration for Type 1 and Type 2 diabetes inpatient glycemic control.',
  },
  {
    id: 'med-oxy',
    name: 'Oxytocin 10 IU/mL',
    genericName: 'Oxytocin Injection',
    sku: 'MAT-010-CC',
    category: 'Maternal & Pediatric',
    unit: 'ampoules',
    unitCostUsd: 4.2,
    coldChainRequired: true,
    essentialListTier: 'Critical Care',
    leadTimeDays: 7,
    safetyBufferDays: 5,
    clinicalNotes:
      'First-line uterotonic essential medicine to prevent and treat postpartum hemorrhage during childbirth and obstetric emergencies.',
  },
  {
    id: 'med-cef',
    name: 'Ceftriaxone 1g IV',
    genericName: 'Ceftriaxone Sodium',
    sku: 'ABX-1000-IV',
    category: 'Antibiotics',
    unit: 'vials',
    unitCostUsd: 11.0,
    coldChainRequired: false,
    essentialListTier: 'Critical Care',
    leadTimeDays: 5,
    safetyBufferDays: 5,
    clinicalNotes:
      'Third-generation cephalosporin for bacterial meningitis, severe sepsis, typhoid fever, and community-acquired pneumonia.',
  },
  {
    id: 'med-epi',
    name: 'Epinephrine 1mg/mL',
    genericName: 'Adrenaline Tartrate',
    sku: 'EMG-001-AMP',
    category: 'Emergency & Cardiac',
    unit: 'ampoules',
    unitCostUsd: 6.75,
    coldChainRequired: false,
    essentialListTier: 'Critical Care',
    leadTimeDays: 4,
    safetyBufferDays: 7,
    clinicalNotes:
      'Life-saving emergency vasopressor for cardiac arrest resuscitation, anaphylactic shock, and acute airway bronchospasm.',
  },
  {
    id: 'med-sal',
    name: 'Salbutamol Nebulizer 2.5mg',
    genericName: 'Albuterol Sulfate',
    sku: 'RSP-025-NEB',
    category: 'Emergency & Cardiac',
    unit: 'nebules',
    unitCostUsd: 2.1,
    coldChainRequired: false,
    essentialListTier: 'WHO Core',
    leadTimeDays: 5,
    safetyBufferDays: 4,
    clinicalNotes:
      'Short-acting beta-2 agonist bronchodilator for acute pediatric asthma exacerbations, COPD distress, and seasonal respiratory surges.',
  },
  {
    id: 'med-ors',
    name: 'Oral Rehydration Salts (WHO)',
    genericName: 'Low-Osmolarity ORS',
    sku: 'HYD-205-SAC',
    category: 'Maternal & Pediatric',
    unit: 'sachets',
    unitCostUsd: 0.65,
    coldChainRequired: false,
    essentialListTier: 'WHO Core',
    leadTimeDays: 4,
    safetyBufferDays: 6,
    clinicalNotes:
      'Electrolyte glucose rehydration packets for pediatric acute watery diarrhea, cholera response, and dehydration management.',
  },
  {
    id: 'med-mags',
    name: 'Magnesium Sulfate 50%',
    genericName: 'Magnesium Sulfate Heptahydrate',
    sku: 'MAT-500-IV',
    category: 'Maternal & Pediatric',
    unit: 'vials',
    unitCostUsd: 5.4,
    coldChainRequired: false,
    essentialListTier: 'Critical Care',
    leadTimeDays: 6,
    safetyBufferDays: 5,
    clinicalNotes:
      'Anticonvulsant of choice for preventing and controlling eclamptic seizures in severe preeclampsia during pregnancy.',
  },
  {
    id: 'med-hep',
    name: 'Heparin Sodium 5000 IU',
    genericName: 'Unfractionated Heparin',
    sku: 'CRD-500-IV',
    category: 'Emergency & Cardiac',
    unit: 'vials',
    unitCostUsd: 14.5,
    coldChainRequired: false,
    essentialListTier: 'Critical Care',
    leadTimeDays: 8,
    safetyBufferDays: 5,
    clinicalNotes:
      'Parenteral anticoagulant required for deep vein thrombosis, pulmonary embolism, dialysis circuits, and acute coronary syndrome.',
  },
  {
    id: 'med-rl',
    name: 'Ringer Lactate 500mL',
    genericName: 'Compound Sodium Lactate',
    sku: 'IVF-500-BAG',
    category: 'IV Fluids & Electrolytes',
    unit: 'bags',
    unitCostUsd: 3.25,
    coldChainRequired: false,
    essentialListTier: 'WHO Core',
    leadTimeDays: 5,
    safetyBufferDays: 5,
    clinicalNotes:
      'Isotonic crystalloid intravenous fluid for trauma volume resuscitation, burn shock, sepsis fluid therapy, and surgical recovery.',
  },
];

export const SEED_BATCHES: InventoryBatch[] = [
  // Example scenario closely modeled on the challenge brief (Amoxicillin: Fac A = 5 units -> ~4 days, Fac B = 100 units w/ expiry risk, Fac C = 20 units)
  {
    id: 'bat-amox-a',
    facilityId: 'fac-a',
    medicineId: 'med-amox',
    lotNumber: 'LOT-AMX-2611A',
    quantity: 5,
    dailyConsumptionRate: 1.25,
    consumptionTrendPct: 0,
    expiryDate: '2027-04-15',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-amox-b',
    facilityId: 'fac-b',
    medicineId: 'med-amox',
    lotNumber: 'LOT-AMX-2603B',
    quantity: 100,
    dailyConsumptionRate: 2.0,
    consumptionTrendPct: 0,
    expiryDate: '2027-01-08', // 30 days from 2026-12-09 -> 40 units expire before used
    incomingOrderQty: 0,
  },
  {
    id: 'bat-amox-c',
    facilityId: 'fac-c',
    medicineId: 'med-amox',
    lotNumber: 'LOT-AMX-2609C',
    quantity: 20,
    dailyConsumptionRate: 1.1,
    consumptionTrendPct: 5,
    expiryDate: '2027-03-22',
    incomingOrderQty: 0,
  },

  // Insulin Glargine (Cold-Chain critical at Fac A & Fac E, surplus expiring at Fac B)
  {
    id: 'bat-ins-a',
    facilityId: 'fac-a',
    medicineId: 'med-ins',
    lotNumber: 'LOT-INS-904A',
    quantity: 80,
    dailyConsumptionRate: 8.5,
    consumptionTrendPct: 12,
    expiryDate: '2027-05-10',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-ins-b',
    facilityId: 'fac-b',
    medicineId: 'med-ins',
    lotNumber: 'LOT-INS-411B',
    quantity: 140,
    dailyConsumptionRate: 2.2,
    consumptionTrendPct: 0,
    expiryDate: '2027-01-12', // 34 days left -> ~65 pens would expire!
    incomingOrderQty: 0,
  },
  {
    id: 'bat-ins-e',
    facilityId: 'fac-e',
    medicineId: 'med-ins',
    lotNumber: 'LOT-INS-801E',
    quantity: 12,
    dailyConsumptionRate: 3.4,
    consumptionTrendPct: 18,
    expiryDate: '2027-02-28',
    incomingOrderQty: 0,
  },

  // Oxytocin 10 IU (Maternal Unit South critical! Fac A has surplus expiring soon, Fac C has no cold-chain so cannot receive/hold)
  {
    id: 'bat-oxy-d',
    facilityId: 'fac-d',
    medicineId: 'med-oxy',
    lotNumber: 'LOT-OXY-712D',
    quantity: 18,
    dailyConsumptionRate: 5.5,
    consumptionTrendPct: 10,
    expiryDate: '2027-03-19',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-oxy-a',
    facilityId: 'fac-a',
    medicineId: 'med-oxy',
    lotNumber: 'LOT-OXY-309A',
    quantity: 165,
    dailyConsumptionRate: 2.5,
    consumptionTrendPct: 0,
    expiryDate: '2027-01-05', // 27 days -> huge wastage risk unless sent to Fac D!
    incomingOrderQty: 0,
  },
  {
    id: 'bat-oxy-b',
    facilityId: 'fac-b',
    medicineId: 'med-oxy',
    lotNumber: 'LOT-OXY-602B',
    quantity: 44,
    dailyConsumptionRate: 1.5,
    consumptionTrendPct: 0,
    expiryDate: '2027-04-02',
    incomingOrderQty: 0,
  },

  // Ceftriaxone 1g IV
  {
    id: 'bat-cef-c',
    facilityId: 'fac-c',
    medicineId: 'med-cef',
    lotNumber: 'LOT-CEF-105C',
    quantity: 14,
    dailyConsumptionRate: 4.0,
    consumptionTrendPct: 15,
    expiryDate: '2027-04-01',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-cef-e',
    facilityId: 'fac-e',
    medicineId: 'med-cef',
    lotNumber: 'LOT-CEF-219E',
    quantity: 130,
    dailyConsumptionRate: 2.1,
    consumptionTrendPct: 0,
    expiryDate: '2027-01-16', // 38 days -> wastage risk
    incomingOrderQty: 0,
  },
  {
    id: 'bat-cef-a',
    facilityId: 'fac-a',
    medicineId: 'med-cef',
    lotNumber: 'LOT-CEF-518A',
    quantity: 95,
    dailyConsumptionRate: 6.0,
    consumptionTrendPct: 5,
    expiryDate: '2027-06-15',
    incomingOrderQty: 40,
  },

  // Epinephrine 1mg/mL (Network-wide tightness -> triggers Immediate Procurement!)
  {
    id: 'bat-epi-a',
    facilityId: 'fac-a',
    medicineId: 'med-epi',
    lotNumber: 'LOT-EPI-901A',
    quantity: 16,
    dailyConsumptionRate: 4.5,
    consumptionTrendPct: 12,
    expiryDate: '2027-07-20',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-epi-c',
    facilityId: 'fac-c',
    medicineId: 'med-epi',
    lotNumber: 'LOT-EPI-902C',
    quantity: 9,
    dailyConsumptionRate: 2.0,
    consumptionTrendPct: 10,
    expiryDate: '2027-05-30',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-epi-d',
    facilityId: 'fac-d',
    medicineId: 'med-epi',
    lotNumber: 'LOT-EPI-903D',
    quantity: 12,
    dailyConsumptionRate: 2.2,
    consumptionTrendPct: 0,
    expiryDate: '2027-06-12',
    incomingOrderQty: 0,
  },

  // Salbutamol Nebules (Seasonal respiratory surge at Fac B & Fac C, surplus at Fac E)
  {
    id: 'bat-sal-b',
    facilityId: 'fac-b',
    medicineId: 'med-sal',
    lotNumber: 'LOT-SAL-310B',
    quantity: 28,
    dailyConsumptionRate: 5.5,
    consumptionTrendPct: 24,
    expiryDate: '2027-03-14',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-sal-e',
    facilityId: 'fac-e',
    medicineId: 'med-sal',
    lotNumber: 'LOT-SAL-110E',
    quantity: 240,
    dailyConsumptionRate: 3.5,
    consumptionTrendPct: 0,
    expiryDate: '2027-01-18', // 40 days -> 100 nebules expire unless redistributed!
    incomingOrderQty: 0,
  },

  // Oral Rehydration Salts
  {
    id: 'bat-ors-c',
    facilityId: 'fac-c',
    medicineId: 'med-ors',
    lotNumber: 'LOT-ORS-701C',
    quantity: 65,
    dailyConsumptionRate: 14.0,
    consumptionTrendPct: 20,
    expiryDate: '2027-08-01',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-ors-a',
    facilityId: 'fac-a',
    medicineId: 'med-ors',
    lotNumber: 'LOT-ORS-405A',
    quantity: 420,
    dailyConsumptionRate: 10.0,
    consumptionTrendPct: 0,
    expiryDate: '2027-02-05',
    incomingOrderQty: 0,
  },

  // Magnesium Sulfate
  {
    id: 'bat-mags-d',
    facilityId: 'fac-d',
    medicineId: 'med-mags',
    lotNumber: 'LOT-MGS-442D',
    quantity: 48,
    dailyConsumptionRate: 2.0,
    consumptionTrendPct: 0,
    expiryDate: '2027-06-20',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-mags-c',
    facilityId: 'fac-c',
    medicineId: 'med-mags',
    lotNumber: 'LOT-MGS-198C',
    quantity: 6,
    dailyConsumptionRate: 1.4,
    consumptionTrendPct: 8,
    expiryDate: '2027-04-12',
    incomingOrderQty: 0,
  },

  // Heparin Sodium (Low stock across network -> Procurement)
  {
    id: 'bat-hep-a',
    facilityId: 'fac-a',
    medicineId: 'med-hep',
    lotNumber: 'LOT-HEP-881A',
    quantity: 22,
    dailyConsumptionRate: 4.0,
    consumptionTrendPct: 10,
    expiryDate: '2027-05-01',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-hep-b',
    facilityId: 'fac-b',
    medicineId: 'med-hep',
    lotNumber: 'LOT-HEP-882B',
    quantity: 18,
    dailyConsumptionRate: 1.5,
    consumptionTrendPct: 0,
    expiryDate: '2027-05-14',
    incomingOrderQty: 0,
  },

  // Ringer Lactate 500mL
  {
    id: 'bat-rl-a',
    facilityId: 'fac-a',
    medicineId: 'med-rl',
    lotNumber: 'LOT-RL-611A',
    quantity: 180,
    dailyConsumptionRate: 16.0,
    consumptionTrendPct: 5,
    expiryDate: '2027-09-12',
    incomingOrderQty: 100,
  },
  {
    id: 'bat-rl-d',
    facilityId: 'fac-d',
    medicineId: 'med-rl',
    lotNumber: 'LOT-RL-612D',
    quantity: 32,
    dailyConsumptionRate: 8.0,
    consumptionTrendPct: 10,
    expiryDate: '2027-04-28',
    incomingOrderQty: 0,
  },
  {
    id: 'bat-rl-e',
    facilityId: 'fac-e',
    medicineId: 'med-rl',
    lotNumber: 'LOT-RL-613E',
    quantity: 220,
    dailyConsumptionRate: 4.5,
    consumptionTrendPct: 0,
    expiryDate: '2027-01-22', // 44 days -> ~22 bags expiry risk
    incomingOrderQty: 0,
  },
];
