import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BotMessageSquare,
  Check,
  Copy,
  Loader2,
  RotateCcw,
  Send,
  Square,
  X,
} from 'lucide-react';
import { buildNetworkChatContext } from '../utils/supplyIntelligence';
import type {
  Facility,
  FacilityMedicineAnalysis,
  Medicine,
  NetworkSummaryMetrics,
  ProcurementRecommendation,
  RedistributionProposal,
} from '../types/supply';

type NavTab = 'overview' | 'matrix' | 'redistribution' | 'procurement' | 'intelligence';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

interface SupplyAssistantBotProps {
  referenceDateIso: string;
  activeTab: NavTab;
  facilities: Facility[];
  medicines: Medicine[];
  analyses: FacilityMedicineAnalysis[];
  proposals: RedistributionProposal[];
  procurementPlan: ProcurementRecommendation[];
  summary: NetworkSummaryMetrics;
  transferCount: number;
  purchaseOrderCount: number;
  getAuthToken: () => Promise<string>;
  onNavigateTab: (tab: NavTab) => void;
  onOpenNewTransferModal: () => void;
}

const QUICK_PROMPTS = [
  'Which medicines face stockout within the next 5 days?',
  'Which redistribution transfers prevent the highest expiry wastage?',
  'Check cold-chain compatibility and shortages for Oxytocin and Insulin.',
  'Summarize immediate purchase orders and their order-by deadlines.',
];

function formatTimeLabel(date: Date = new Date()): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderFormattedLines(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={index} className="h-2" />;
    }

    const bulletMatch = /^([-*•]|\d+\.)\s+(.+)$/.exec(trimmed);
    const content = bulletMatch ? bulletMatch[2] : line;
    const segments = content.split(/(\*\*[^*]+\*\*)/g);

    const renderedSegments = segments.map((seg, segIdx) => {
      if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
        return (
          <strong key={segIdx} className="font-semibold text-slate-900">
            {seg.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={segIdx}>{seg}</React.Fragment>;
    });

    if (bulletMatch) {
      return (
        <div key={index} className="flex items-start gap-2 pl-1 my-0.5">
          <span className="text-teal-700 font-semibold select-none shrink-0" aria-hidden="true">
            •
          </span>
          <span>{renderedSegments}</span>
        </div>
      );
    }

    return (
      <p key={index} className="my-0.5">
        {renderedSegments}
      </p>
    );
  });
}

export const SupplyAssistantBot: React.FC<SupplyAssistantBotProps> = ({
  referenceDateIso,
  activeTab,
  facilities,
  medicines,
  analyses,
  proposals,
  procurementPlan,
  summary,
  transferCount,
  purchaseOrderCount,
  getAuthToken,
  onNavigateTab,
  onOpenNewTransferModal,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const networkSnapshot = useMemo(
    () =>
      buildNetworkChatContext({
        referenceDateIso,
        facilities,
        medicines,
        analyses,
        proposals,
        procurementPlan,
        summary,
        transferCount,
        purchaseOrderCount,
      }),
    [
      referenceDateIso,
      facilities,
      medicines,
      analyses,
      proposals,
      procurementPlan,
      summary,
      transferCount,
      purchaseOrderCount,
    ]
  );

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming, errorMessage]);

  const stopGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
  };

  const sendMessage = async (rawPrompt?: string, existingHistory?: ChatMessage[]) => {
    const promptText = (rawPrompt ?? inputValue).trim();
    if (!promptText || isStreaming) return;

    const baseMessages = existingHistory ?? messages;
    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: promptText,
      timestamp: formatTimeLabel(),
    };
    const modelPlaceholderId = `model-${Date.now() + 1}`;
    const nextConversation: ChatMessage[] = [
      ...baseMessages,
      userMessage,
      {
        id: modelPlaceholderId,
        role: 'model',
        text: '',
        timestamp: formatTimeLabel(),
      },
    ];

    setMessages(nextConversation);
    if (!rawPrompt) {
      setInputValue('');
    }
    setErrorMessage(null);
    setIsStreaming(true);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const token = await getAuthToken();
      const apiMessages = [...baseMessages, userMessage].slice(-24).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          messages: apiMessages,
          referenceDateIso,
          activeTab,
          networkSnapshot,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        const errPayload = await res.json().catch(() => ({}));
        throw new Error(
          typeof errPayload?.error === 'string'
            ? errPayload.error
            : 'Unable to reach AI Supply Assistant.'
        );
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt
            .split('\n')
            .find((entry) => entry.startsWith('data:'));
          if (!line) continue;

          const jsonText = line.slice(5).trim();
          if (!jsonText) continue;

          let parsed: { delta?: string; done?: boolean; error?: string };
          try {
            parsed = JSON.parse(jsonText) as {
              delta?: string;
              done?: boolean;
              error?: string;
            };
          } catch {
            continue;
          }

          if (parsed.error) {
            throw new Error(parsed.error);
          }

          if (parsed.delta) {
            accumulated += parsed.delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelPlaceholderId ? { ...m, text: accumulated } : m
              )
            );
          }
        }
      }

      if (!accumulated.trim()) {
        setMessages((prev) => prev.filter((m) => m.id !== modelPlaceholderId));
        setErrorMessage('The assistant returned an empty response. Please try again.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) =>
          prev.filter((m) => !(m.id === modelPlaceholderId && !m.text.trim()))
        );
        return;
      }
      setMessages((prev) =>
        prev.filter((m) => !(m.id === modelPlaceholderId && !m.text.trim()))
      );
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleRetryLast = () => {
    const lastUserIndex = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIndex === -1) return;
    const actualIdx = messages.length - 1 - lastUserIndex;
    const lastUserPrompt = messages[actualIdx].text;
    const priorHistory = messages.slice(0, actualIdx);
    void sendMessage(lastUserPrompt, priorHistory);
  };

  const handleClearChat = () => {
    stopGeneration();
    setMessages([]);
    setErrorMessage(null);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <>
      {/* Floating Assistant Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AI supply assistant"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-md shadow-md hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 transition-colors whitespace-nowrap cursor-pointer"
        >
          <BotMessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>AI Assistant</span>
        </button>
      )}

      {/* Slide-Over Conversational Drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="MedBridge AI Supply Assistant"
        >
          <div
            className="fixed inset-0 bg-slate-900/30 transition-opacity"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          <section className="relative z-10 w-full sm:w-[440px] max-w-full h-full bg-white border-l border-slate-200 flex flex-col shadow-xl">
            {/* Drawer Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BotMessageSquare className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    MedBridge AI Assistant
                  </h2>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                  Grounded in live network stock · As of {referenceDateIso}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    aria-label="Clear conversation"
                    title="New conversation"
                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close AI assistant"
                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Quick Network Summary Strip */}
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums shrink-0">
              <span>
                <strong className="text-slate-900">{summary.criticalStockoutsCount}</strong> critical lines
                {' · '}
                <strong className="text-slate-900">{proposals.length}</strong> proposals
                {' · '}
                <strong className="text-slate-900">{summary.immediateProcurementCount}</strong> urgent POs
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onNavigateTab('redistribution');
                }}
                className="text-teal-700 hover:text-teal-900 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>Proposals</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {messages.length === 0 ? (
                <div className="space-y-4">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                    <div className="text-xs font-semibold text-slate-900">
                      Ask about stockouts, expiry risks, or transfers
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Answers are computed against your live facility balances, consumption
                      surges, cold-chain constraints, and planning date ({referenceDateIso}).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-slate-500">
                      Suggested questions
                    </div>
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="w-full text-left px-3 py-2.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-md hover:border-teal-600 hover:bg-teal-50/40 transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onOpenNewTransferModal();
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      New Transfer Proposal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onNavigateTab('intelligence');
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap cursor-pointer"
                    >
                      Open Full AI Lab
                    </button>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isEmptyModelPending = !isUser && !msg.text;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[92%] rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed ${
                          isUser
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-800'
                        }`}
                      >
                        {isEmptyModelPending ? (
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" aria-hidden="true" />
                            <span>Analyzing network snapshot...</span>
                          </div>
                        ) : isUser ? (
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        ) : (
                          <div className="space-y-0.5">{renderFormattedLines(msg.text)}</div>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 tabular-nums px-0.5">
                        <span>{isUser ? 'You' : 'Assistant'} · {msg.timestamp}</span>
                        {!isUser && msg.text && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.text)}
                            aria-label="Copy assistant response"
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-teal-700" aria-hidden="true" />
                                <span className="text-teal-700">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                  {messages.some((m) => m.role === 'user') && !isStreaming && (
                    <button
                      type="button"
                      onClick={handleRetryLast}
                      className="px-2.5 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                    >
                      Retry last question
                    </button>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer Footer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="p-3 border-t border-slate-200 bg-white shrink-0 space-y-2"
            >
              <label htmlFor="ai-bot-input" className="sr-only">
                Ask the supply chain assistant
              </label>
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  id="ai-bot-input"
                  rows={2}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about stockouts, lots, transfers, or procurement..."
                  className="flex-1 resize-none px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-700 focus:bg-white"
                />
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    aria-label="Stop response"
                    className="h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!inputValue.trim()}
                    aria-label="Send message"
                    className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send</span>
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Press Enter to send · Shift+Enter for new line</span>
                <span>{inputValue.length}/4000</span>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
};
