import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SEED_BATCHES } from '../data/seedNetwork';
import type {
  InventoryBatch,
  PurchaseOrderRecord,
  TransferRecord,
} from '../types/supply';

export interface WorkspaceStateSnapshot {
  batches: InventoryBatch[];
  transfers: TransferRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  flaggedFefoLots: string[];
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export async function upsertUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const displayName = (
    user.displayName?.trim() ||
    user.email?.split('@')[0] ||
    'Supply Pharmacist'
  ).slice(0, 160);
  const email = (user.email || '').slice(0, 256);

  try {
    const snap = await getDoc(userRef);
    const basePayload: Record<string, unknown> = {
      email,
      displayName,
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL && user.photoURL.length <= 512) {
      basePayload.photoUrl = user.photoURL;
    }

    if (!snap.exists()) {
      await setDoc(userRef, {
        ...basePayload,
        uid: user.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, basePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureAndLoadWorkspace(
  uid: string
): Promise<WorkspaceStateSnapshot> {
  const workspacePath = `workspaces/${uid}`;
  const workspaceRef = doc(db, 'workspaces', uid);

  let flaggedFefoLots: string[] = [];
  let wsExists = false;
  try {
    const wsSnap = await getDoc(workspaceRef);
    wsExists = wsSnap.exists();
    if (wsExists) {
      const wsData = wsSnap.data();
      flaggedFefoLots = Array.isArray(wsData?.flaggedFefoLots)
        ? wsData.flaggedFefoLots.filter((x): x is string => typeof x === 'string')
        : [];
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, workspacePath);
  }

  if (!wsExists) {
    try {
      await setDoc(workspaceRef, {
        ownerId: uid,
        name: 'Regional Health Network',
        flaggedFefoLots: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, workspacePath);
    }
  }

  const batchesPath = `workspaces/${uid}/batches`;
  const transfersPath = `workspaces/${uid}/transfers`;
  const posPath = `workspaces/${uid}/purchaseOrders`;

  let batches: InventoryBatch[] = [];
  try {
    const batchesQuery = query(
      collection(db, 'workspaces', uid, 'batches'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(batchesQuery);
    batches = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        facilityId: String(data.facilityId),
        medicineId: String(data.medicineId),
        lotNumber: String(data.lotNumber),
        quantity: Number(data.quantity),
        dailyConsumptionRate: Number(data.dailyConsumptionRate),
        consumptionTrendPct: Number(data.consumptionTrendPct),
        expiryDate: String(data.expiryDate),
        incomingOrderQty: Number(data.incomingOrderQty),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, batchesPath);
  }

  if (batches.length === 0) {
    try {
      const CHUNK_SIZE = 8;
      for (let i = 0; i < SEED_BATCHES.length; i += CHUNK_SIZE) {
        const chunk = SEED_BATCHES.slice(i, i + CHUNK_SIZE);
        const seedBatch = writeBatch(db);
        for (const lot of chunk) {
          const lotRef = doc(db, 'workspaces', uid, 'batches', lot.id);
          seedBatch.set(lotRef, {
            ...lot,
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await seedBatch.commit();
      }
      batches = SEED_BATCHES;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, batchesPath);
    }
  }

  let transfers: TransferRecord[] = [];
  try {
    const transfersQuery = query(
      collection(db, 'workspaces', uid, 'transfers'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(transfersQuery);
    transfers = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          ...(typeof data.proposalId === 'string' ? { proposalId: data.proposalId } : {}),
          medicineId: String(data.medicineId),
          medicineName: String(data.medicineName),
          unit: String(data.unit),
          fromFacilityId: String(data.fromFacilityId),
          fromFacilityName: String(data.fromFacilityName),
          toFacilityId: String(data.toFacilityId),
          toFacilityName: String(data.toFacilityName),
          quantity: Number(data.quantity),
          lotNumber: String(data.lotNumber),
          status: (data.status === 'Delivered' ? 'Delivered' : 'Dispatched') as
            | 'Dispatched'
            | 'Delivered',
          createdAt: timestampToIso(data.createdAt),
          estimatedSavingsUsd: Number(data.estimatedSavingsUsd),
          notes: String(data.notes ?? ''),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, transfersPath);
  }

  let purchaseOrders: PurchaseOrderRecord[] = [];
  try {
    const posQuery = query(
      collection(db, 'workspaces', uid, 'purchaseOrders'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(posQuery);
    purchaseOrders = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          medicineId: String(data.medicineId),
          medicineName: String(data.medicineName),
          unit: String(data.unit),
          targetFacilityId: String(data.targetFacilityId),
          targetFacilityName: String(data.targetFacilityName),
          quantity: Number(data.quantity),
          estimatedCostUsd: Number(data.estimatedCostUsd),
          leadTimeDays: Number(data.leadTimeDays),
          expectedArrivalDate: String(data.expectedArrivalDate),
          status: (data.status === 'In Transit' ? 'In Transit' : 'Submitted') as
            | 'Submitted'
            | 'In Transit',
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, posPath);
  }

  return {
    batches,
    transfers,
    purchaseOrders,
    flaggedFefoLots,
  };
}

export async function persistTransferToFirestore(
  uid: string,
  prevBatches: InventoryBatch[],
  nextBatches: InventoryBatch[],
  transferRecord: TransferRecord
): Promise<void> {
  const path = `workspaces/${uid}/transfers/${transferRecord.id}`;
  try {
    const batchWrite = writeBatch(db);
    const prevMap = new Map(prevBatches.map((b) => [b.id, b]));

    for (const lot of nextBatches) {
      const prev = prevMap.get(lot.id);
      const lotRef = doc(db, 'workspaces', uid, 'batches', lot.id);
      if (!prev) {
        batchWrite.set(lotRef, {
          ...lot,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (prev.quantity !== lot.quantity) {
        batchWrite.update(lotRef, {
          quantity: lot.quantity,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const trRef = doc(db, 'workspaces', uid, 'transfers', transferRecord.id);
    const trPayload: Record<string, unknown> = {
      id: transferRecord.id,
      ownerId: uid,
      medicineId: transferRecord.medicineId,
      medicineName: transferRecord.medicineName.slice(0, 160),
      unit: transferRecord.unit.slice(0, 40),
      fromFacilityId: transferRecord.fromFacilityId,
      fromFacilityName: transferRecord.fromFacilityName.slice(0, 160),
      toFacilityId: transferRecord.toFacilityId,
      toFacilityName: transferRecord.toFacilityName.slice(0, 160),
      quantity: transferRecord.quantity,
      lotNumber: transferRecord.lotNumber.slice(0, 64),
      status: 'Dispatched',
      estimatedSavingsUsd: transferRecord.estimatedSavingsUsd,
      notes: transferRecord.notes.slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (transferRecord.proposalId) {
      trPayload.proposalId = transferRecord.proposalId.slice(0, 128);
    }
    batchWrite.set(trRef, trPayload);
    await batchWrite.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistTransferDeliveryToFirestore(
  uid: string,
  transferId: string
): Promise<void> {
  const path = `workspaces/${uid}/transfers/${transferId}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid, 'transfers', transferId), {
      status: 'Delivered',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistPurchaseOrderToFirestore(
  uid: string,
  prevBatches: InventoryBatch[],
  nextBatches: InventoryBatch[],
  po: PurchaseOrderRecord
): Promise<void> {
  const path = `workspaces/${uid}/purchaseOrders/${po.id}`;
  try {
    const batchWrite = writeBatch(db);
    const prevMap = new Map(prevBatches.map((b) => [b.id, b]));
    for (const lot of nextBatches) {
      const prev = prevMap.get(lot.id);
      if (prev && prev.incomingOrderQty !== lot.incomingOrderQty) {
        batchWrite.update(doc(db, 'workspaces', uid, 'batches', lot.id), {
          incomingOrderQty: lot.incomingOrderQty,
          updatedAt: serverTimestamp(),
        });
      }
    }

    batchWrite.set(doc(db, 'workspaces', uid, 'purchaseOrders', po.id), {
      id: po.id,
      ownerId: uid,
      medicineId: po.medicineId,
      medicineName: po.medicineName.slice(0, 160),
      unit: po.unit.slice(0, 40),
      targetFacilityId: po.targetFacilityId,
      targetFacilityName: po.targetFacilityName.slice(0, 160),
      quantity: po.quantity,
      estimatedCostUsd: po.estimatedCostUsd,
      leadTimeDays: po.leadTimeDays,
      expectedArrivalDate: po.expectedArrivalDate,
      status: po.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batchWrite.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistBatchUpdateToFirestore(
  uid: string,
  batchId: string,
  fields: Partial<
    Pick<InventoryBatch, 'quantity' | 'dailyConsumptionRate' | 'consumptionTrendPct'>
  >
): Promise<void> {
  const path = `workspaces/${uid}/batches/${batchId}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid, 'batches', batchId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistFefoFlagsToFirestore(
  uid: string,
  flaggedFefoLots: string[]
): Promise<void> {
  const path = `workspaces/${uid}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid), {
      flaggedFefoLots: flaggedFefoLots.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetWorkspaceInFirestore(
  uid: string,
  currentBatches: InventoryBatch[],
  currentTransfers: TransferRecord[],
  currentPos: PurchaseOrderRecord[]
): Promise<void> {
  const path = `workspaces/${uid}`;
  try {
    const ops: Array<(wb: ReturnType<typeof writeBatch>) => void> = [];
    const seedIds = new Set(SEED_BATCHES.map((b) => b.id));
    const currentById = new Map(currentBatches.map((b) => [b.id, b]));

    for (const lot of currentBatches) {
      if (!seedIds.has(lot.id)) {
        ops.push((wb) => wb.delete(doc(db, 'workspaces', uid, 'batches', lot.id)));
      }
    }
    for (const tr of currentTransfers) {
      ops.push((wb) => wb.delete(doc(db, 'workspaces', uid, 'transfers', tr.id)));
    }
    for (const po of currentPos) {
      ops.push((wb) => wb.delete(doc(db, 'workspaces', uid, 'purchaseOrders', po.id)));
    }
    for (const seedLot of SEED_BATCHES) {
      const existing = currentById.get(seedLot.id);
      const lotRef = doc(db, 'workspaces', uid, 'batches', seedLot.id);
      if (existing) {
        if (
          existing.quantity !== seedLot.quantity ||
          existing.dailyConsumptionRate !== seedLot.dailyConsumptionRate ||
          existing.consumptionTrendPct !== seedLot.consumptionTrendPct ||
          existing.incomingOrderQty !== seedLot.incomingOrderQty
        ) {
          ops.push((wb) =>
            wb.update(lotRef, {
              quantity: seedLot.quantity,
              dailyConsumptionRate: seedLot.dailyConsumptionRate,
              consumptionTrendPct: seedLot.consumptionTrendPct,
              incomingOrderQty: seedLot.incomingOrderQty,
              updatedAt: serverTimestamp(),
            })
          );
        }
      } else {
        ops.push((wb) =>
          wb.set(lotRef, {
            ...seedLot,
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    ops.push((wb) =>
      wb.update(doc(db, 'workspaces', uid), {
        flaggedFefoLots: [],
        updatedAt: serverTimestamp(),
      })
    );

    const CHUNK_SIZE = 8;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const wb = writeBatch(db);
      for (const applyOp of ops.slice(i, i + CHUNK_SIZE)) {
        applyOp(wb);
      }
      await wb.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
