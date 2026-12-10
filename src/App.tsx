import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  RotateCcw,
  Table2,
  X,
} from 'lucide-react';
import {
  buildSeedBatchesForDate,
  getTodayIsoDate,
  isValidIsoDate,
  SEED_FACILITIES,
  SEED_MEDICINES,
} from './data/seedNetwork';
import {
  analyzeInventoryBatches,
  applyProcurementOrderToBatches,
  applyTransferToBatches,
  computeNetworkSummaryMetrics,
  createPurchaseOrderRecord,
  createTransferRecord,
  generateProcurementPlan,
  generateRedistributionProposals,
  markTransferDelivered,
} from './utils/supplyIntelligence';
import {
  parseStoredBatches,
  parseStoredPurchaseOrders,
  parseStoredStringArray,
  parseStoredTransfers,
} from './utils/validation';
import type {
  Facility,
  InventoryBatch,
  Medicine,
  PurchaseOrderRecord,
  RedistributionProposal,
  TransferRecord,
} from './types/supply';
import { OverviewView } from './components/OverviewView';
import { InventoryMatrixView } from './components/InventoryMatrixView';
import { RedistributionView } from './components/RedistributionView';
import { ExpiryProcurementView } from './components/ExpiryProcurementView';
import { AiIntelligenceView } from './components/AiIntelligenceView';
import { TransferModal } from './components/TransferModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView, type DemoSession } from './components/LoginView';
import { SupplyAssistantBot } from './components/SupplyAssistantBot';

type NavTab = 'overview' | 'matrix' | 'redistribution' | 'procurement' | 'intelligence';

const SESSION_STORAGE_KEY = 'medbridge_demo_token_v1';

const STORAGE_KEYS = {
  batches: 'medbridge_batches_v2',
  transfers: 'medbridge_transfers_v1',
  pos: 'medbridge_pos_v1',
  fefo: 'medbridge_fefo_v1',
  referenceDate: 'medbridge_reference_date_v1',
};

function getInitialReferenceDate(): string {
  const stored = readRawStorage(STORAGE_KEYS.referenceDate);
  return stored && isValidIsoDate(stored) ? stored : getTodayIsoDate();
}

function readRawStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readSessionToken(): string | null {
  try {
    return window.sessionStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeSessionToken(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return displayName.slice(0, 2).toUpperCase() || 'OP';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<DemoSession | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  const [referenceDateIso, setReferenceDateIso] = useState<string>(() =>
    getInitialReferenceDate()
  );
  const [batches, setBatches] = useState<InventoryBatch[]>(() =>
    parseStoredBatches(
      readRawStorage(STORAGE_KEYS.batches),
      buildSeedBatchesForDate(getInitialReferenceDate())
    )
  );
  const [transferLog, setTransferLog] = useState<TransferRecord[]>(() =>
    parseStoredTransfers(readRawStorage(STORAGE_KEYS.transfers))
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(() =>
    parseStoredPurchaseOrders(readRawStorage(STORAGE_KEYS.pos))
  );
  const [flaggedFefoLots, setFlaggedFefoLots] = useState<string[]>(() =>
    parseStoredStringArray(readRawStorage(STORAGE_KEYS.fefo))
  );

  const batchesRef = useRef<InventoryBatch[]>(batches);
  batchesRef.current = batches;

  const [modalOpen, setModalOpen] = useState(false);
  const [modalProposal, setModalProposal] = useState<RedistributionProposal | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      const savedToken = readSessionToken();
      if (!savedToken) {
        if (active) setAuthReady(true);
        return;
      }

      try {
        const res = await fetch('/api/auth/session', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (!res.ok) {
          writeSessionToken(null);
          if (active) setAuthReady(true);
          return;
        }
        const data = await res.json();
        if (active && data?.authenticated && data?.operator) {
          setSession({ token: savedToken, operator: data.operator });
        } else {
          writeSessionToken(null);
        }
      } catch {
        writeSessionToken(null);
      } finally {
        if (active) setAuthReady(true);
      }
    };

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.batches, JSON.stringify(batches));
    } catch {
      // Ignore storage quota errors
    }
  }, [batches]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.transfers, JSON.stringify(transferLog));
    } catch {
      // Ignore storage quota errors
    }
  }, [transferLog]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.pos, JSON.stringify(purchaseOrders));
    } catch {
      // Ignore storage quota errors
    }
  }, [purchaseOrders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.fefo, JSON.stringify(flaggedFefoLots));
    } catch {
      // Ignore storage quota errors
    }
  }, [flaggedFefoLots]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.referenceDate, referenceDateIso);
    } catch {
      // Ignore storage quota errors
    }
  }, [referenceDateIso]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const analyses = useMemo(
    () =>
      analyzeInventoryBatches(
        SEED_FACILITIES,
        SEED_MEDICINES,
        batches,
        referenceDateIso
      ),
    [batches, referenceDateIso]
  );

  const proposals = useMemo(
    () =>
      generateRedistributionProposals(
        SEED_FACILITIES,
        SEED_MEDICINES,
        batches,
        referenceDateIso,
        analyses
      ),
    [batches, analyses, referenceDateIso]
  );

  const procurementPlan = useMemo(
    () =>
      generateProcurementPlan(
        SEED_FACILITIES,
        SEED_MEDICINES,
        batches,
        proposals,
        referenceDateIso,
        analyses
      ),
    [batches, proposals, analyses, referenceDateIso]
  );

  const summary = useMemo(
    () => computeNetworkSummaryMetrics(analyses, proposals, procurementPlan),
    [analyses, proposals, procurementPlan]
  );

  const facilityMap = useMemo(
    () => new Map(SEED_FACILITIES.map((f) => [f.id, f])),
    []
  );
  const medicineMap = useMemo(
    () => new Map(SEED_MEDICINES.map((m) => [m.id, m])),
    []
  );

  const executeTransfer = useCallback(
    (params: {
      proposalId?: string;
      fromFacilityId: string;
      toFacilityId: string;
      medicineId: string;
      quantity: number;
      donorBatchId?: string;
      estimatedSavingsUsd: number;
      notes: string;
    }) => {
      const currentBatches = batchesRef.current;
      const result = applyTransferToBatches(currentBatches, {
        fromFacilityId: params.fromFacilityId,
        toFacilityId: params.toFacilityId,
        medicineId: params.medicineId,
        quantity: params.quantity,
        donorBatchId: params.donorBatchId,
        referenceDateIso,
      });

      if (result.transferredQty <= 0) {
        setToastMessage('Transfer could not be executed: insufficient donor stock.');
        return;
      }

      const fromFac = facilityMap.get(params.fromFacilityId);
      const toFac = facilityMap.get(params.toFacilityId);
      const med = medicineMap.get(params.medicineId);

      const record = createTransferRecord({
        proposalId: params.proposalId,
        medicineId: params.medicineId,
        medicineName: med?.name ?? params.medicineId,
        unit: med?.unit ?? 'units',
        fromFacilityId: params.fromFacilityId,
        fromFacilityName: fromFac?.name ?? params.fromFacilityId,
        toFacilityId: params.toFacilityId,
        toFacilityName: toFac?.name ?? params.toFacilityId,
        quantity: result.transferredQty,
        lotNumber: result.lotNumber,
        estimatedSavingsUsd: params.estimatedSavingsUsd,
        notes: params.notes,
      });

      setBatches(result.updatedBatches);
      setTransferLog((prev) => [record, ...prev]);
      setToastMessage(
        `Dispatched ${result.transferredQty} ${med?.unit ?? 'units'} of ${
          med?.name ?? 'medicine'
        } from ${fromFac?.name} to ${toFac?.name}.`
      );
    },
    [facilityMap, medicineMap, referenceDateIso]
  );

  const handleApproveProposal = useCallback(
    (proposal: RedistributionProposal) => {
      executeTransfer({
        proposalId: proposal.id,
        fromFacilityId: proposal.fromFacilityId,
        toFacilityId: proposal.toFacilityId,
        medicineId: proposal.medicineId,
        quantity: proposal.recommendedQty,
        donorBatchId: proposal.donorBatchId,
        estimatedSavingsUsd: proposal.estimatedSavingsUsd,
        notes: `Auto-matched proposal (${proposal.priority})`,
      });
    },
    [executeTransfer]
  );

  const handleCustomizeProposal = useCallback((proposal: RedistributionProposal) => {
    setModalProposal(proposal);
    setModalOpen(true);
  }, []);

  const handleMarkTransferDelivered = useCallback((transferId: string) => {
    setTransferLog((prev) => markTransferDelivered(prev, transferId));
    setToastMessage(`Confirmed receipt for transfer ${transferId}.`);
  }, []);

  const handleToggleFefoFlag = useCallback((batchId: string) => {
    setFlaggedFefoLots((prev) =>
      prev.includes(batchId)
        ? prev.filter((id) => id !== batchId)
        : [...prev, batchId]
    );
  }, []);

  const handleCreatePurchaseOrder = useCallback(
    (params: { medicine: Medicine; targetFacility: Facility; quantity: number }) => {
      const currentBatches = batchesRef.current;
      const nextBatches = applyProcurementOrderToBatches(currentBatches, {
        medicineId: params.medicine.id,
        targetFacilityId: params.targetFacility.id,
        quantity: params.quantity,
      });
      const po = createPurchaseOrderRecord({
        medicineId: params.medicine.id,
        medicineName: params.medicine.name,
        unit: params.medicine.unit,
        targetFacilityId: params.targetFacility.id,
        targetFacilityName: params.targetFacility.name,
        quantity: params.quantity,
        unitCostUsd: params.medicine.unitCostUsd,
        leadTimeDays: params.medicine.leadTimeDays,
        referenceDateIso,
      });
      setBatches(nextBatches);
      setPurchaseOrders((prev) => [po, ...prev]);
      setToastMessage(
        `Purchase order ${po.id} submitted for ${po.quantity} ${po.unit} of ${po.medicineName} to ${po.targetFacilityName}.`
      );
    },
    [referenceDateIso]
  );

  const handleSimulateConsumptionSurge = useCallback(
    (batchId: string, newDailyRate: number, newTrendPct: number) => {
      setBatches((prev) =>
        prev.map((b) =>
          b.id === batchId
            ? { ...b, dailyConsumptionRate: newDailyRate, consumptionTrendPct: newTrendPct }
            : b
        )
      );
      setToastMessage('Updated consumption velocity and recalculated network risk.');
    },
    []
  );

  const handleUpdateBatchQuantity = useCallback((batchId: string, newQty: number) => {
    setBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, quantity: newQty } : b))
    );
  }, []);

  const handleReferenceDateChange = useCallback((nextIso: string) => {
    if (!isValidIsoDate(nextIso)) return;
    setReferenceDateIso(nextIso);
    setToastMessage(`Planning reference date updated to ${nextIso}.`);
  }, []);

  const handleResetToToday = useCallback(() => {
    const today = getTodayIsoDate();
    setReferenceDateIso(today);
    setToastMessage(`Planning reference date reset to today (${today}).`);
  }, []);

  const handleResetDemo = useCallback(() => {
    const today = getTodayIsoDate();
    setReferenceDateIso(today);
    setBatches(buildSeedBatchesForDate(today));
    setTransferLog([]);
    setPurchaseOrders([]);
    setFlaggedFefoLots([]);
    setSelectedFacilityId(null);
    setToastMessage(
      `Restored baseline regional inventory for ${today} and cleared transfer history.`
    );
  }, []);

  const handleLoginSuccess = useCallback((nextSession: DemoSession) => {
    writeSessionToken(nextSession.token);
    setSession(nextSession);
    setAvatarError(false);
  }, []);

  const handleSignOut = useCallback(() => {
    setMobileMenuOpen(false);
    writeSessionToken(null);
    setSession(null);
  }, []);

  const getAuthToken = useCallback(async () => {
    if (!session?.token) {
      throw new Error('Demo session required. Please sign in again.');
    }
    return session.token;
  }, [session]);

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutGrid; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'matrix', label: 'Inventory Matrix', icon: Table2 },
    {
      id: 'redistribution',
      label: 'Redistribution',
      icon: ArrowLeftRight,
      count: proposals.length,
    },
    { id: 'procurement', label: 'Expiry & Procurement', icon: CalendarClock },
    { id: 'intelligence', label: 'AI Intelligence', icon: BrainCircuit },
  ];

  const tabTitles: Record<NavTab, string> = {
    overview: 'Overview',
    matrix: 'Inventory Matrix',
    redistribution: 'Redistribution & Transfers',
    procurement: 'Expiry & Procurement',
    intelligence: 'AI Decision Intelligence',
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="w-5 h-5 text-teal-700 animate-spin" aria-hidden="true" />
          <span>Checking demo session...</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <ErrorBoundary>
        <LoginView onLoginSuccess={handleLoginSuccess} />
      </ErrorBoundary>
    );
  }

  const operatorName = session.operator.displayName;
  const operatorRole = session.operator.role;
  const operatorInitials = getInitials(operatorName);
  const todayIso = getTodayIsoDate();

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex bg-slate-50 text-slate-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:bg-teal-700 focus:text-white focus:rounded-md"
        >
          Skip to main content
        </a>
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white border-r border-slate-200">
          <div className="h-14 px-5 border-b border-slate-200 flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
            <span className="text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              MedBridge
            </span>
          </div>

          <nav className="flex-1 p-3 space-y-1" aria-label="Primary workspace navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-teal-700' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Sidebar Footer: Demo Operator Profile, Reset & Sign Out */}
          <div className="p-4 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center gap-3">
              {!avatarError ? (
                <img
                  src="/src/assets/images/avatar_supply_director_1796803659059.jpg"
                  alt={operatorName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-teal-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {operatorInitials}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {operatorName}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {operatorRole}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetDemo}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Simulation Data
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile workspace navigation"
          >
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-50">
              <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
                <span className="text-base font-bold text-slate-900 font-display">
                  MedBridge
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1" aria-label="Mobile workspace links">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-50 text-teal-800'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && item.count > 0 && (
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-slate-200 space-y-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {operatorName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {operatorRole}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Shell */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Context Bar */}
          <header className="min-h-14 py-2 bg-white border-b border-slate-200 px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 relative lg:sticky lg:top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded cursor-pointer"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                  Regional Health Network
                </span>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <h1 className="font-semibold text-slate-900 truncate">
                  {tabTitles[activeTab]}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 ml-auto flex-wrap justify-end">
              <div className="flex items-center gap-1.5 border border-slate-200 rounded-md bg-slate-50 px-2.5 py-1.5">
                <label
                  htmlFor="reference-date-input"
                  className="text-[11px] font-medium text-slate-500 hidden sm:inline whitespace-nowrap"
                >
                  As of
                </label>
                <input
                  id="reference-date-input"
                  type="date"
                  aria-label="Simulation reference date"
                  value={referenceDateIso}
                  onChange={(e) => handleReferenceDateChange(e.target.value)}
                  className="text-xs font-mono tabular-nums text-slate-800 bg-transparent border-0 focus:outline-none focus:ring-0 cursor-pointer"
                />
                {referenceDateIso !== todayIso && (
                  <button
                    type="button"
                    onClick={handleResetToToday}
                    className="text-[11px] font-medium text-teal-700 hover:text-teal-900 pl-1.5 border-l border-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    Today
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setModalProposal(null);
                  setModalOpen(true);
                }}
                className="px-3 sm:px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                New Transfer Proposal
              </button>
            </div>
          </header>

          {/* Action Toast */}
          {toastMessage && (
            <div
              role="status"
              aria-live="polite"
              className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-teal-50 border border-teal-200 rounded-md flex items-center justify-between gap-4 text-xs font-medium text-teal-900"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>{toastMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                aria-label="Dismiss notification"
                className="text-teal-700 hover:text-teal-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Active View Viewport */}
          <main id="main-content" className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
            {activeTab === 'overview' && (
              <OverviewView
                facilities={SEED_FACILITIES}
                analyses={analyses}
                proposals={proposals}
                summary={summary}
                selectedFacilityId={selectedFacilityId}
                onSelectFacility={setSelectedFacilityId}
                onApproveProposal={handleApproveProposal}
                onCustomizeProposal={handleCustomizeProposal}
                onNavigateTab={setActiveTab}
              />
            )}

            {activeTab === 'matrix' && (
              <InventoryMatrixView
                facilities={SEED_FACILITIES}
                medicines={SEED_MEDICINES}
                batches={batches}
                analyses={analyses}
                onSimulateConsumptionSurge={handleSimulateConsumptionSurge}
                onUpdateBatchQuantity={handleUpdateBatchQuantity}
              />
            )}

            {activeTab === 'redistribution' && (
              <RedistributionView
                proposals={proposals}
                transferLog={transferLog}
                onApproveProposal={handleApproveProposal}
                onCustomizeProposal={handleCustomizeProposal}
                onMarkDelivered={handleMarkTransferDelivered}
                onOpenNewTransferModal={() => {
                  setModalProposal(null);
                  setModalOpen(true);
                }}
              />
            )}

            {activeTab === 'procurement' && (
              <ExpiryProcurementView
                facilities={SEED_FACILITIES}
                medicines={SEED_MEDICINES}
                analyses={analyses}
                procurementPlan={procurementPlan}
                purchaseOrders={purchaseOrders}
                flaggedPriorityLots={flaggedFefoLots}
                onToggleFefoFlag={handleToggleFefoFlag}
                onCreatePurchaseOrder={handleCreatePurchaseOrder}
                onJumpToRedistribution={() => setActiveTab('redistribution')}
              />
            )}

            {activeTab === 'intelligence' && (
              <AiIntelligenceView
                facilities={SEED_FACILITIES}
                medicines={SEED_MEDICINES}
                analyses={analyses}
                proposals={proposals}
                procurementPlan={procurementPlan}
                onNavigateTab={setActiveTab}
                getAuthToken={getAuthToken}
              />
            )}
          </main>
        </div>

        <TransferModal
          isOpen={modalOpen}
          facilities={SEED_FACILITIES}
          medicines={SEED_MEDICINES}
          initialProposal={modalProposal}
          onClose={() => setModalOpen(false)}
          onSubmit={executeTransfer}
        />

        <SupplyAssistantBot
          referenceDateIso={referenceDateIso}
          activeTab={activeTab}
          facilities={SEED_FACILITIES}
          medicines={SEED_MEDICINES}
          analyses={analyses}
          proposals={proposals}
          procurementPlan={procurementPlan}
          summary={summary}
          transferCount={transferLog.length}
          purchaseOrderCount={purchaseOrders.length}
          getAuthToken={getAuthToken}
          onNavigateTab={setActiveTab}
          onOpenNewTransferModal={() => {
            setModalProposal(null);
            setModalOpen(true);
          }}
        />
      </div>
    </ErrorBoundary>
  );
}
