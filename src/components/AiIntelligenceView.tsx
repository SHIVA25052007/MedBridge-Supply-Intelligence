import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BrainCircuit,
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  Search,
  Send,
} from 'lucide-react';
import { ALLOWED_IMAGE_MIME_TYPES, isSafeHttpUrl } from '../utils/validation';
import type {
  DeepResearchCitation,
  DeepResearchStepView,
  Facility,
  FacilityMedicineAnalysis,
  HighThinkingDecisionReport,
  Medicine,
  ProcurementRecommendation,
  RedistributionProposal,
  SemanticMatchResult,
} from '../types/supply';

interface AiIntelligenceViewProps {
  facilities: Facility[];
  medicines: Medicine[];
  analyses: FacilityMedicineAnalysis[];
  proposals: RedistributionProposal[];
  procurementPlan: ProcurementRecommendation[];
  onNavigateTab: (tab: 'overview' | 'matrix' | 'redistribution' | 'procurement' | 'intelligence') => void;
  getAuthToken: () => Promise<string>;
}

const DECISION_PRESETS = [
  'Explain why Metro General faces an Amoxicillin stockout in 4 days and model what happens if District Clinic North transport is delayed by 48 hours.',
  'Evaluate our maternal health supply readiness (Oxytocin and Magnesium Sulfate) across all cold-chain and non-cold-chain facilities.',
  'Identify which medicines require immediate external procurement versus internal redistribution to prevent stockouts over the next 14 days.',
];

const RESEARCH_PRESETS = [
  'WHO Essential Medicines List cold-chain distribution resilience and inter-hospital redistribution protocols for Oxytocin and Insulin Glargine',
  'Global supply chain disruption risks and lead-time mitigation strategies for intravenous beta-lactam antibiotics (Amoxicillin and Ceftriaxone)',
  'Best practices in last-mile public health pharmacy FEFO inventory management to reduce medicine expiry wastage',
];

const TOOL_TABS: Array<{ id: 'decision' | 'search' | 'research'; label: string }> = [
  { id: 'decision', label: 'Decision Intelligence' },
  { id: 'search', label: 'Smart Search & Match' },
  { id: 'research', label: 'Deep Supply Research' },
];

const MAX_IMAGE_FILE_BYTES = 4 * 1024 * 1024;

export const AiIntelligenceView: React.FC<AiIntelligenceViewProps> = ({
  facilities,
  medicines,
  analyses,
  proposals,
  procurementPlan,
  onNavigateTab,
  getAuthToken,
}) => {
  const [activeTool, setActiveTool] = useState<'decision' | 'search' | 'research'>('decision');

  // High-Thinking Decision Intelligence State (gemini-4-carbon)
  const [decisionQuestion, setDecisionQuestion] = useState(DECISION_PRESETS[0]);
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionReport, setDecisionReport] = useState<HighThinkingDecisionReport | null>(null);

  // Smart Search & Match State (gemini-embedding-2)
  const [searchQuery, setSearchQuery] = useState('postpartum hemorrhage cold chain emergency');
  const [searchImage, setSearchImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchMatches, setSearchMatches] = useState<SemanticMatchResult[]>([]);

  // Deep Research State (deep-research-preview-04-2026)
  const [researchTopic, setResearchTopic] = useState(RESEARCH_PRESETS[0]);
  const [collaborativePlanning, setCollaborativePlanning] = useState(false);
  const [followUpFeedback, setFollowUpFeedback] = useState('');
  const [researchInteractionId, setResearchInteractionId] = useState<string | null>(null);
  const [researchStatus, setResearchStatus] = useState<string | null>(null);
  const [researchSteps, setResearchSteps] = useState<DeepResearchStepView[]>([]);
  const [researchOutput, setResearchOutput] = useState<string>('');
  const [researchCitations, setResearchCitations] = useState<DeepResearchCitation[]>([]);
  const [researchError, setResearchError] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const decisionAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const researchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
      }
      decisionAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      researchAbortRef.current?.abort();
    };
  }, []);

  const handleTabKeyDown = (
    e: React.KeyboardEvent,
    currentIdx: number
  ) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTool(TOOL_TABS[(currentIdx + 1) % TOOL_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTool(
        TOOL_TABS[(currentIdx - 1 + TOOL_TABS.length) % TOOL_TABS.length].id
      );
    }
  };

  const runDecisionIntelligence = async () => {
    if (!decisionQuestion.trim()) return;
    decisionAbortRef.current?.abort();
    const controller = new AbortController();
    decisionAbortRef.current = controller;

    setDecisionLoading(true);
    setDecisionError(null);

    try {
      const snapshot = {
        facilities: facilities.map((f) => ({
          id: f.id,
          name: f.name,
          type: f.type,
          coldChainCertified: f.coldChainCertified,
        })),
        criticalAndWarningStock: analyses
          .filter((a) => a.stockStatus === 'critical' || a.stockStatus === 'warning')
          .map((a) => ({
            facility: a.facilityName,
            medicine: a.medicineName,
            quantity: a.quantity,
            unit: a.unit,
            dailyBurn: a.effectiveDailyBurn,
            daysOfSupply: a.daysOfSupply,
            projectedStockoutDate: a.projectedStockoutDate,
          })),
        expiryWastageRisks: analyses
          .filter((a) => a.projectedExpiryWastageUnits > 0)
          .map((a) => ({
            facility: a.facilityName,
            medicine: a.medicineName,
            quantity: a.quantity,
            daysToExpiry: a.daysToExpiry,
            projectedWastageUnits: a.projectedExpiryWastageUnits,
            wastageValueUsd: a.wastageValueUsd,
          })),
        topRedistributionProposals: proposals.slice(0, 6),
        immediateProcurement: procurementPlan.filter((p) => p.urgency === 'Immediate'),
      };

      const token = await getAuthToken();
      const res = await fetch('/api/ai/decision-intelligence', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          question: decisionQuestion.trim(),
          networkSnapshot: snapshot,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to run Gemini 4 Carbon decision analysis.');
      }
      setDecisionReport(data.report);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setDecisionError(err instanceof Error ? err.message : String(err));
    } finally {
      if (decisionAbortRef.current === controller) {
        setDecisionLoading(false);
      }
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      setSearchError('Unsupported image type. Please upload a PNG, JPEG, or WebP photo.');
      return;
    }
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      setSearchError('Image file exceeds the 4 MB maximum upload limit.');
      return;
    }

    setSearchError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSearchImage({
          base64: reader.result,
          mimeType: file.type,
          name: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const runSemanticSearch = async () => {
    if (!searchQuery.trim() && !searchImage) return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchLoading(true);
    setSearchError(null);

    try {
      const catalogItems = [
        ...medicines.map((m) => ({
          id: m.id,
          kind: 'medicine' as const,
          title: m.name,
          subtitle: `${m.genericName} · ${m.category}`,
          metadata: `SKU ${m.sku} · Lead ${m.leadTimeDays}d · ${
            m.coldChainRequired ? '2-8C Cold Chain' : 'Ambient Storage'
          }`,
          searchableText: `${m.name} ${m.genericName} ${m.category} ${m.essentialListTier} ${
            m.coldChainRequired ? 'cold chain refrigerated 2-8C' : 'ambient room temperature'
          } ${m.clinicalNotes}`,
        })),
        ...facilities.map((f) => ({
          id: f.id,
          kind: 'facility' as const,
          title: f.name,
          subtitle: `${f.type} · ${f.region}`,
          metadata: `${f.shortCode} · ${
            f.coldChainCertified ? 'Cold-Chain Certified' : 'Ambient Only'
          } · Lead: ${f.contactLead}`,
          searchableText: `${f.name} ${f.type} ${f.region} ${
            f.coldChainCertified
              ? 'cold chain refrigeration certified insulin oxytocin'
              : 'ambient storage rural clinic'
          } ${f.contactLead}`,
        })),
      ];

      const token = await getAuthToken();
      const res = await fetch('/api/ai/embed-search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          query: searchQuery.trim(),
          imageBase64: searchImage?.base64,
          imageMimeType: searchImage?.mimeType,
          items: catalogItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to compute Gemini Embedding 2 similarity.');
      }
      setSearchMatches(data.matches || []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      if (searchAbortRef.current === controller) {
        setSearchLoading(false);
      }
    }
  };

  const pollResearchInteraction = async (
    interactionId: string,
    controller: AbortController
  ) => {
    try {
      const token = await getAuthToken();
      const res = await fetch(
        `/api/ai/deep-research/${encodeURIComponent(interactionId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch Deep Research progress.');
      }
      setResearchStatus(data.status);
      setResearchSteps(data.progressSteps || []);
      if (data.fullOutput) {
        setResearchOutput(data.fullOutput);
      }
      if (data.citations) {
        setResearchCitations(data.citations);
      }

      if (data.status === 'in_progress' || data.status === 'pending') {
        pollTimerRef.current = window.setTimeout(() => {
          void pollResearchInteraction(interactionId, controller);
        }, 4000);
      } else if (data.status === 'failed') {
        setResearchError(data.error || 'Deep Research interaction failed.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setResearchError(err instanceof Error ? err.message : String(err));
      setResearchStatus('failed');
    }
  };

  const startDeepResearch = async (opts?: {
    promptOverride?: string;
    previousId?: string;
    planMode?: boolean;
  }) => {
    const promptToSend = opts?.promptOverride ?? researchTopic.trim();
    if (!promptToSend) return;

    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
    }
    researchAbortRef.current?.abort();
    const controller = new AbortController();
    researchAbortRef.current = controller;

    setResearchError(null);
    setResearchStatus('starting');
    if (!opts?.previousId) {
      setResearchSteps([]);
      setResearchOutput('');
      setResearchCitations([]);
    }

    try {
      const token = await getAuthToken();
      const res = await fetch('/api/ai/deep-research', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          topic: promptToSend,
          previousInteractionId: opts?.previousId,
          collaborativePlanning: opts?.planMode ?? collaborativePlanning,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to launch Deep Research agent.');
      }
      setResearchInteractionId(data.interactionId);
      setResearchStatus(data.status || 'in_progress');
      void pollResearchInteraction(data.interactionId, controller);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setResearchError(err instanceof Error ? err.message : String(err));
      setResearchStatus('failed');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation for the 3 Gemini AI Intelligence Engines */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
          role="tablist"
          aria-label="AI Intelligence Tools"
        >
          {TOOL_TABS.map((tab, idx) => {
            const isSelected = activeTool === tab.id;
            const Icon =
              tab.id === 'decision'
                ? BrainCircuit
                : tab.id === 'search'
                  ? Search
                  : Globe;
            return (
              <button
                key={tab.id}
                id={`ai-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`ai-panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTool(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="text-xs text-slate-500">
          {activeTool === 'decision'
            ? 'Gemini 4 Carbon · High-Thinking Supply Risk Reasoning'
            : activeTool === 'search'
              ? 'Gemini Embedding 2 · Multimodal Cosine Similarity Matching'
              : 'Deep Research Agent · Autonomous Web Evidence & Citations'}
        </span>
      </div>

      {/* PANEL 1: High-Thinking Decision Intelligence */}
      {activeTool === 'decision' && (
        <div
          id="ai-panel-decision"
          role="tabpanel"
          aria-labelledby="ai-tab-decision"
          className="space-y-5"
        >
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                AI Decision Intelligence & What-If Scenario Modeling
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Analyzes live network stock levels, burn trends, cold-chain constraints, and lead times using deep reasoning
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {DECISION_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setDecisionQuestion(preset)}
                  className="text-left text-xs px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 transition-colors cursor-pointer"
                >
                  {preset.slice(0, 72)}...
                </button>
              ))}
            </div>

            <div>
              <label
                htmlFor="decision-question-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Operational Risk Question or Disruption Scenario
              </label>
              <textarea
                id="decision-question-input"
                rows={3}
                value={decisionQuestion}
                onChange={(e) => setDecisionQuestion(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                placeholder="Ask why a shortage is occurring, which facilities are affected, or simulate a transport delay..."
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">
                Includes live inventory from {facilities.length} facilities and {analyses.length} active batches
              </span>
              <button
                type="button"
                disabled={decisionLoading || !decisionQuestion.trim()}
                onClick={runDecisionIntelligence}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {decisionLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Analyzing Network...
                  </>
                ) : (
                  <>
                    <BrainCircuit className="w-3.5 h-3.5" aria-hidden="true" />
                    Run High-Thinking Analysis
                  </>
                )}
              </button>
            </div>
          </div>

          {decisionError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-semibold">Unable to complete Gemini 4 Carbon analysis</div>
                <p className="text-xs text-red-700 mt-1">{decisionError}</p>
              </div>
            </div>
          )}

          {decisionReport && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
              <div>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Executive Decision Brief
                </h3>
                <p className="mt-2 text-sm text-slate-900 leading-relaxed">
                  {decisionReport.executiveSummary}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">Root Causes</h4>
                  <ul className="space-y-2 text-sm text-slate-700 list-disc pl-4">
                    {decisionReport.rootCauses.map((cause, i) => (
                      <li key={i}>{cause}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">
                    What-If Scenario Projection
                  </h4>
                  <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-3.5">
                    {decisionReport.whatIfScenarioOutcome}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">
                  Affected Facilities & Impact
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th scope="col" className="py-2 px-3">Facility</th>
                        <th scope="col" className="py-2 px-3">Medicine</th>
                        <th scope="col" className="py-2 px-3">Risk</th>
                        <th scope="col" className="py-2 px-3">Impact Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {decisionReport.affectedFacilities.map((af, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-medium text-slate-900">{af.facilityName}</td>
                          <td className="py-2 px-3 text-slate-700">{af.medicineName}</td>
                          <td className="py-2 px-3 text-xs font-semibold text-red-600">{af.riskLevel}</td>
                          <td className="py-2 px-3 text-slate-600 text-xs">{af.impactDetail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between gap-4 mb-3">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Recommended Supply-Chain Actions
                  </h4>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('redistribution')}
                    className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    Execute in Redistribution Queue →
                  </button>
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                  {decisionReport.recommendedActions.map((act, idx) => (
                    <div key={idx} className="p-3.5 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-slate-900">{act.actionTitle}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {act.ownerRole} · {act.timeframe}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-teal-700">
                        {act.riskReductionImpact}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PANEL 2: Smart Search & Match (gemini-embedding-2) */}
      {activeTool === 'search' && (
        <div
          id="ai-panel-search"
          role="tabpanel"
          aria-labelledby="ai-tab-search"
          className="space-y-5"
        >
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Semantic & Multimodal Medicine Search
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Match clinical symptoms, therapeutic protocols, or medicine packaging photos to network inventory using Gemini Embedding 2 cosine similarity
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-7">
                <label
                  htmlFor="semantic-search-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Clinical Indication, Storage Constraint, or Therapeutic Query
                </label>
                <input
                  id="semantic-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runSemanticSearch();
                  }}
                  placeholder="e.g., acute pediatric asthma bronchospasm or eclampsia seizure treatment"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="semantic-image-upload"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Optional Label / Vial Photo
                </label>
                <label
                  htmlFor="semantic-image-upload"
                  className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer truncate"
                >
                  <ImagePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {searchImage ? searchImage.name : 'Attach Image'}
                  </span>
                </label>
                <input
                  id="semantic-image-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="sr-only"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={searchLoading || (!searchQuery.trim() && !searchImage)}
                  onClick={runSemanticSearch}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {searchLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Match
                </button>
              </div>
            </div>

            {searchImage && (
              <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-3 py-2">
                <span>Attached image: {searchImage.name}</span>
                <button
                  type="button"
                  onClick={() => setSearchImage(null)}
                  className="text-red-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          {searchError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-semibold">Semantic matching error</div>
                <p className="text-xs text-red-700 mt-1">{searchError}</p>
              </div>
            </div>
          )}

          {searchMatches.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Ranked Cosine Similarity Matches
                </h3>
                <span className="text-xs font-mono text-slate-500">gemini-embedding-2</span>
              </div>
              <div className="divide-y divide-slate-200">
                {searchMatches.map((match) => (
                  <div
                    key={match.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50"
                  >
                    <div>
                      <div className="text-xs text-slate-500">
                        {match.kind === 'medicine' ? 'Essential Medicine' : 'Healthcare Facility'} ·{' '}
                        {match.metadata}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {match.title}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">{match.subtitle}</div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-sm font-mono tabular-nums font-semibold text-teal-700">
                          {(match.similarityScore * 100).toFixed(1)}%
                        </div>
                        <div className="text-[11px] text-slate-500">cosine similarity</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('matrix')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                      >
                        Inspect Stock
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PANEL 3: Autonomous Deep Research (deep-research-preview-04-2026) */}
      {activeTool === 'research' && (
        <div
          id="ai-panel-research"
          role="tabpanel"
          aria-labelledby="ai-tab-research"
          className="space-y-5"
        >
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Autonomous Supply-Chain Deep Research
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Launches multi-step web research via Gemini Deep Research agent to investigate regulatory advisories, shortage bulletins, and cold-chain best practices
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {RESEARCH_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setResearchTopic(preset)}
                  className="text-left text-xs px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 transition-colors cursor-pointer"
                >
                  {preset.slice(0, 74)}...
                </button>
              ))}
            </div>

            <div>
              <label
                htmlFor="deep-research-topic"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Research Topic
              </label>
              <textarea
                id="deep-research-topic"
                rows={2}
                value={researchTopic}
                onChange={(e) => setResearchTopic(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label
                htmlFor="collaborative-planning-toggle"
                className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  id="collaborative-planning-toggle"
                  type="checkbox"
                  checked={collaborativePlanning}
                  onChange={(e) => setCollaborativePlanning(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Generate collaborative research plan before executing
              </label>

              <button
                type="button"
                disabled={
                  researchStatus === 'starting' ||
                  researchStatus === 'in_progress' ||
                  !researchTopic.trim()
                }
                onClick={() => void startDeepResearch()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {researchStatus === 'starting' || researchStatus === 'in_progress' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Researching...
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                    Start Deep Research
                  </>
                )}
              </button>
            </div>
          </div>

          {researchError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-semibold">Deep Research request failed</div>
                <p className="text-xs text-red-700 mt-1">{researchError}</p>
              </div>
            </div>
          )}

          {(researchStatus || researchSteps.length > 0 || researchOutput) && (
            <div
              aria-live="polite"
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
                <div className="text-sm font-semibold text-slate-900">
                  Live Agent Progress & Findings
                </div>
                <span className="text-xs font-mono text-slate-600">
                  Status: {researchStatus}
                  {researchInteractionId ? ` · ${researchInteractionId.slice(0, 12)}` : ''}
                </span>
              </div>

              {researchSteps.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">
                    Executed Agent Steps ({researchSteps.length})
                  </h3>
                  <div className="max-h-56 overflow-y-auto space-y-1.5 border border-slate-200 rounded-md p-3 bg-slate-50">
                    {researchSteps.map((step) => (
                      <div key={step.id} className="text-xs text-slate-700">
                        <span className="font-semibold text-teal-700">{step.label}: </span>
                        <span>{step.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {researchOutput && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Research Synthesis</h3>
                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-4">
                    {researchOutput}
                  </div>

                  {collaborativePlanning &&
                    researchStatus === 'completed' &&
                    researchInteractionId && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <label htmlFor="deep-research-followup" className="sr-only">
                          Research plan refinement instructions
                        </label>
                        <input
                          id="deep-research-followup"
                          type="text"
                          value={followUpFeedback}
                          onChange={(e) => setFollowUpFeedback(e.target.value)}
                          placeholder="Optional refinement instructions, or approve and run..."
                          className="flex-1 min-w-[240px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void startDeepResearch({
                              promptOverride:
                                followUpFeedback.trim() ||
                                'Plan looks good, proceed with full research.',
                              previousId: researchInteractionId,
                              planMode: false,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
                        >
                          <Send className="w-3 h-3" aria-hidden="true" />
                          Approve & Execute Plan
                        </button>
                      </div>
                    )}
                </div>
              )}

              {researchCitations.filter((cite) => isSafeHttpUrl(cite.url)).length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-500 mb-2">
                    Verified Citations ({researchCitations.filter((cite) => isSafeHttpUrl(cite.url)).length})
                  </h3>
                  <ul className="space-y-1.5">
                    {researchCitations
                      .filter((cite) => isSafeHttpUrl(cite.url))
                      .map((cite) => (
                        <li key={cite.url}>
                          <a
                            href={cite.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-teal-700 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{cite.title}</span>
                          </a>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
