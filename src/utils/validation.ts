import type {
  HighThinkingDecisionReport,
  InventoryBatch,
  PurchaseOrderRecord,
  TransferRecord,
} from '../types/supply.ts';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const MAX_IMAGE_BASE64_CHARS = 5_600_000; // ~4.1MB decoded binary ceiling
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateInteractionId(id: string | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^[A-Za-z0-9_.:-]{4,160}$/.test(id);
}

export function sanitizeCsvCell(value: string | number): string {
  const str = String(value);
  // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
  const needsPrefix = /^[=+\-@\t\r]/.test(str);
  const safe = needsPrefix ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface EmbedCatalogItemInput {
  id: string;
  kind: 'medicine' | 'facility';
  title: string;
  subtitle: string;
  metadata: string;
  searchableText: string;
}

export function validateEmbedSearchBody(body: unknown): {
  ok: true;
  query: string;
  imageBase64?: string;
  imageMimeType?: string;
  items: EmbedCatalogItemInput[];
} | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const query = typeof record.query === 'string' ? record.query.trim() : '';
  const imageBase64 =
    typeof record.imageBase64 === 'string' ? record.imageBase64.trim() : undefined;
  const imageMimeType =
    typeof record.imageMimeType === 'string' ? record.imageMimeType.trim() : undefined;

  if (!query && !imageBase64) {
    return { ok: false, error: 'Provide a search query or an image to match.' };
  }
  if (query.length > 2000) {
    return { ok: false, error: 'Search query must not exceed 2000 characters.' };
  }

  let normalizedBase64: string | undefined;
  if (imageBase64) {
    if (!imageMimeType || !ALLOWED_IMAGE_MIME_TYPES.has(imageMimeType)) {
      return {
        ok: false,
        error: 'Unsupported image format. Use PNG, JPEG, or WebP.',
      };
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
      return { ok: false, error: 'Image attachment exceeds 4MB limit.' };
    }

    let rawData = imageBase64;
    if (imageBase64.startsWith('data:')) {
      const commaIdx = imageBase64.indexOf(',');
      if (commaIdx === -1) {
        return { ok: false, error: 'Malformed image data URL.' };
      }
      const header = imageBase64.slice(5, commaIdx).toLowerCase();
      const [declaredMime, encoding] = header.split(';');
      if (declaredMime !== imageMimeType || encoding !== 'base64') {
        return { ok: false, error: 'Image data URL MIME type mismatch.' };
      }
      rawData = imageBase64.slice(commaIdx + 1);
    }

    const compact = rawData.replace(/\s+/g, '');
    if (!compact || !BASE64_PATTERN.test(compact)) {
      return { ok: false, error: 'Malformed base64 image payload.' };
    }
    normalizedBase64 = compact;
  }

  if (!Array.isArray(record.items) || record.items.length === 0) {
    return { ok: false, error: 'Catalog items are required for semantic matching.' };
  }
  if (record.items.length > 60) {
    return { ok: false, error: 'Catalog items cannot exceed 60 entries per request.' };
  }

  const items: EmbedCatalogItemInput[] = [];
  for (const raw of record.items) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'Invalid catalog item entry.' };
    }
    const item = raw as Record<string, unknown>;
    if (
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      (item.kind !== 'medicine' && item.kind !== 'facility') ||
      typeof item.title !== 'string' ||
      typeof item.subtitle !== 'string' ||
      typeof item.metadata !== 'string' ||
      typeof item.searchableText !== 'string'
    ) {
      return { ok: false, error: 'Catalog item is missing required string fields.' };
    }
    items.push({
      id: item.id.slice(0, 64),
      kind: item.kind,
      title: item.title.slice(0, 160),
      subtitle: item.subtitle.slice(0, 240),
      metadata: item.metadata.slice(0, 240),
      searchableText: item.searchableText.slice(0, 1500),
    });
  }

  return {
    ok: true,
    query,
    imageBase64: normalizedBase64,
    imageMimeType,
    items,
  };
}

export function validateDecisionRequestBody(body: unknown): {
  ok: true;
  question: string;
  serializedSnapshot: string;
} | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  if (typeof record.question !== 'string' || !record.question.trim()) {
    return { ok: false, error: 'Please provide a supply-chain analysis question.' };
  }
  const question = record.question.trim();
  if (question.length > 2000) {
    return { ok: false, error: 'Question must not exceed 2000 characters.' };
  }
  if (
    record.networkSnapshot !== undefined &&
    (typeof record.networkSnapshot !== 'object' ||
      record.networkSnapshot === null ||
      Array.isArray(record.networkSnapshot))
  ) {
    return { ok: false, error: 'networkSnapshot must be a JSON object.' };
  }

  const serializedSnapshot = JSON.stringify(record.networkSnapshot ?? {}, null, 2);
  if (serializedSnapshot.length > 100_000) {
    return { ok: false, error: 'Network snapshot payload exceeds maximum size.' };
  }

  return { ok: true, question, serializedSnapshot };
}

export function validateDeepResearchBody(body: unknown): {
  ok: true;
  topic: string;
  previousInteractionId?: string;
  collaborativePlanning: boolean;
} | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  if (typeof record.topic !== 'string' || !record.topic.trim()) {
    return { ok: false, error: 'Please provide a supply-chain research topic.' };
  }
  const topic = record.topic.trim();
  if (topic.length > 2000) {
    return { ok: false, error: 'Research topic must not exceed 2000 characters.' };
  }
  if (
    record.previousInteractionId !== undefined &&
    (typeof record.previousInteractionId !== 'string' ||
      !validateInteractionId(record.previousInteractionId))
  ) {
    return { ok: false, error: 'Invalid previousInteractionId format.' };
  }

  return {
    ok: true,
    topic,
    previousInteractionId:
      typeof record.previousInteractionId === 'string'
        ? record.previousInteractionId
        : undefined,
    collaborativePlanning: Boolean(record.collaborativePlanning),
  };
}

export function validateDecisionReportShape(
  raw: unknown
): HighThinkingDecisionReport | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;

  if (
    typeof r.executiveSummary !== 'string' ||
    !Array.isArray(r.rootCauses) ||
    !Array.isArray(r.affectedFacilities) ||
    !Array.isArray(r.recommendedActions) ||
    typeof r.whatIfScenarioOutcome !== 'string'
  ) {
    return null;
  }

  const rootCauses = r.rootCauses.filter((c): c is string => typeof c === 'string');
  const affectedFacilities = r.affectedFacilities
    .filter((af): af is Record<string, unknown> => Boolean(af) && typeof af === 'object')
    .map((af) => ({
      facilityName: String(af.facilityName ?? ''),
      medicineName: String(af.medicineName ?? ''),
      riskLevel: String(af.riskLevel ?? ''),
      impactDetail: String(af.impactDetail ?? ''),
    }))
    .filter((af) => af.facilityName && af.medicineName);

  const recommendedActions = r.recommendedActions
    .filter((act): act is Record<string, unknown> => Boolean(act) && typeof act === 'object')
    .map((act) => ({
      actionTitle: String(act.actionTitle ?? ''),
      ownerRole: String(act.ownerRole ?? ''),
      timeframe: String(act.timeframe ?? ''),
      riskReductionImpact: String(act.riskReductionImpact ?? ''),
    }))
    .filter((act) => act.actionTitle);

  return {
    executiveSummary: r.executiveSummary,
    rootCauses,
    affectedFacilities,
    recommendedActions,
    whatIfScenarioOutcome: r.whatIfScenarioOutcome,
  };
}

function isIsoDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

export function parseStoredBatches(
  raw: string | null,
  fallback: InventoryBatch[]
): InventoryBatch[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return fallback;
    const valid = parsed.every((b) => {
      if (!b || typeof b !== 'object' || Array.isArray(b)) return false;
      const rec = b as Record<string, unknown>;
      return (
        typeof rec.id === 'string' &&
        typeof rec.facilityId === 'string' &&
        typeof rec.medicineId === 'string' &&
        typeof rec.lotNumber === 'string' &&
        typeof rec.quantity === 'number' &&
        Number.isFinite(rec.quantity) &&
        rec.quantity >= 0 &&
        typeof rec.dailyConsumptionRate === 'number' &&
        Number.isFinite(rec.dailyConsumptionRate) &&
        rec.dailyConsumptionRate >= 0 &&
        typeof rec.consumptionTrendPct === 'number' &&
        Number.isFinite(rec.consumptionTrendPct) &&
        isIsoDateString(rec.expiryDate) &&
        typeof rec.incomingOrderQty === 'number' &&
        Number.isFinite(rec.incomingOrderQty) &&
        rec.incomingOrderQty >= 0
      );
    });
    return valid ? (parsed as InventoryBatch[]) : fallback;
  } catch {
    return fallback;
  }
}

export function parseStoredTransfers(raw: string | null): TransferRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t): t is TransferRecord => {
      if (!t || typeof t !== 'object' || Array.isArray(t)) return false;
      const rec = t as Record<string, unknown>;
      return (
        typeof rec.id === 'string' &&
        typeof rec.medicineId === 'string' &&
        typeof rec.medicineName === 'string' &&
        typeof rec.fromFacilityId === 'string' &&
        typeof rec.toFacilityId === 'string' &&
        typeof rec.quantity === 'number' &&
        Number.isFinite(rec.quantity) &&
        rec.quantity > 0 &&
        (rec.status === 'Dispatched' || rec.status === 'Delivered')
      );
    });
  } catch {
    return [];
  }
}

export function parseStoredPurchaseOrders(raw: string | null): PurchaseOrderRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((po): po is PurchaseOrderRecord => {
      if (!po || typeof po !== 'object' || Array.isArray(po)) return false;
      const rec = po as Record<string, unknown>;
      return (
        typeof rec.id === 'string' &&
        typeof rec.medicineId === 'string' &&
        typeof rec.medicineName === 'string' &&
        typeof rec.targetFacilityId === 'string' &&
        typeof rec.quantity === 'number' &&
        Number.isFinite(rec.quantity) &&
        rec.quantity > 0
      );
    });
  } catch {
    return [];
  }
}

export function parseStoredStringArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === 'string' && s.length > 0);
  } catch {
    return [];
  }
}

export const DEMO_OPERATOR_ROLES = [
  'Chief Supply Pharmacist',
  'Regional Network Director',
  'Hospital Pharmacy Lead',
] as const;

export function validateDemoLoginBody(body: unknown):
  | { ok: true; displayName: string; role: string }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  const rawName = typeof record.displayName === 'string' ? record.displayName.trim() : '';
  const displayName = rawName.replace(/\s+/g, ' ');
  if (displayName.length < 2 || displayName.length > 80) {
    return {
      ok: false,
      error: 'Operator name must be between 2 and 80 characters.',
    };
  }

  const rawRole = typeof record.role === 'string' ? record.role.trim() : DEMO_OPERATOR_ROLES[0];
  const allowedRole = (DEMO_OPERATOR_ROLES as readonly string[]).includes(rawRole)
    ? rawRole
    : DEMO_OPERATOR_ROLES[0];

  return {
    ok: true,
    displayName,
    role: allowedRole,
  };
}

export interface ChatMessageInput {
  role: 'user' | 'model';
  text: string;
}

export function validateChatRequestBody(body: unknown):
  | {
      ok: true;
      messages: ChatMessageInput[];
      referenceDateIso?: string;
      activeTab?: string;
      serializedSnapshot: string;
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.messages) || record.messages.length === 0) {
    return { ok: false, error: 'Provide at least one message to send.' };
  }
  if (record.messages.length > 24) {
    return {
      ok: false,
      error: 'Conversation history cannot exceed 24 messages per request.',
    };
  }

  const messages: ChatMessageInput[] = [];
  for (const raw of record.messages) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'Each chat message must be an object.' };
    }
    const msg = raw as Record<string, unknown>;
    if (msg.role !== 'user' && msg.role !== 'model') {
      return { ok: false, error: 'Message role must be "user" or "model".' };
    }
    if (typeof msg.text !== 'string' || !msg.text.trim()) {
      return { ok: false, error: 'Message text cannot be empty.' };
    }
    const text = msg.text.trim();
    if (text.length > 4000) {
      return { ok: false, error: 'Each message must not exceed 4000 characters.' };
    }
    messages.push({ role: msg.role, text });
  }

  if (messages[messages.length - 1].role !== 'user') {
    return { ok: false, error: 'The latest message must come from the user.' };
  }

  let referenceDateIso: string | undefined;
  if (record.referenceDateIso !== undefined) {
    if (
      typeof record.referenceDateIso !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(record.referenceDateIso)
    ) {
      return { ok: false, error: 'referenceDateIso must be a YYYY-MM-DD date string.' };
    }
    referenceDateIso = record.referenceDateIso;
  }

  const activeTab =
    typeof record.activeTab === 'string' && record.activeTab.trim()
      ? record.activeTab.trim().slice(0, 64)
      : undefined;

  if (
    record.networkSnapshot !== undefined &&
    (typeof record.networkSnapshot !== 'object' ||
      record.networkSnapshot === null ||
      Array.isArray(record.networkSnapshot))
  ) {
    return { ok: false, error: 'networkSnapshot must be a JSON object.' };
  }

  const serializedSnapshot = JSON.stringify(record.networkSnapshot ?? {}, null, 2);
  if (serializedSnapshot.length > 100_000) {
    return { ok: false, error: 'Network snapshot payload exceeds maximum size.' };
  }

  return {
    ok: true,
    messages,
    referenceDateIso,
    activeTab,
    serializedSnapshot,
  };
}


