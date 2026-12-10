import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { cosineSimilarity } from './src/utils/supplyIntelligence.ts';
import {
  isSafeHttpUrl,
  validateChatRequestBody,
  validateDecisionReportShape,
  validateDecisionRequestBody,
  validateDeepResearchBody,
  validateDemoLoginBody,
  validateEmbedSearchBody,
  validateInteractionId,
} from './src/utils/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral high-entropy fallback secret if SESSION_SECRET env var is unset
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface DemoSessionPayload {
  operatorId: string;
  displayName: string;
  role: string;
  exp: number;
}

function signDemoToken(payload: DemoSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyDemoToken(token: string): DemoSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as DemoSessionPayload;
    if (
      !parsed ||
      typeof parsed.operatorId !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface AuthenticatedRequest extends express.Request {
  authUid?: string;
  operator?: DemoSessionPayload;
}

function requireDemoSessionAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Demo session required. Please sign in to use AI intelligence features.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyDemoToken(token);
  if (!payload) {
    res.status(401).json({
      error: 'Invalid or expired demo session. Please sign in again.',
      code: 'INVALID_TOKEN',
    });
    return;
  }

  req.authUid = payload.operatorId;
  req.operator = payload;
  next();
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please add a valid API key in Settings > Secrets.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'API_KEY_MISSING';
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown): {
  status: number;
  message: string;
  code: string;
  requiresPaidKey: boolean;
} {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const statusCode =
    typeof (error as { status?: number })?.status === 'number'
      ? (error as { status: number }).status
      : typeof (error as { statusCode?: number })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

  const upper = rawMessage.toUpperCase();
  const isQuotaOrPaid =
    statusCode === 429 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('QUOTA') ||
    upper.includes('BILLING') ||
    upper.includes('PAID');
  const isKeyError =
    statusCode === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API_KEY_MISSING');

  if (isQuotaOrPaid) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      requiresPaidKey: true,
      message:
        'This capability uses a paid-tier Gemini model or agent (Gemini 4 Carbon / Deep Research). Please select a billing-enabled API key in Settings > Secrets to run live requests.',
    };
  }

  if (isKeyError) {
    return {
      status: statusCode === 403 ? 403 : 400,
      code: 'API_KEY_INVALID',
      requiresPaidKey: false,
      message:
        'Gemini API key permission denied or missing. Please verify your key in Settings > Secrets.',
    };
  }

  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    code: 'GEMINI_UPSTREAM_ERROR',
    requiresPaidKey: false,
    message: rawMessage || 'Upstream Gemini request failed.',
  };
}

// True O(1) LRU embedding cache (max 500 entries) to keep frequent matches fast without unbounded memory growth
const MAX_CACHE_ENTRIES = 500;
const catalogEmbeddingCache = new Map<string, number[]>();

function getCachedEmbedding(key: string): number[] | undefined {
  const hit = catalogEmbeddingCache.get(key);
  if (!hit) return undefined;
  catalogEmbeddingCache.delete(key);
  catalogEmbeddingCache.set(key, hit);
  return hit;
}

function setCachedEmbedding(key: string, vector: number[]): void {
  if (catalogEmbeddingCache.has(key)) {
    catalogEmbeddingCache.delete(key);
  } else if (catalogEmbeddingCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = catalogEmbeddingCache.keys().next().value;
    if (oldestKey !== undefined) {
      catalogEmbeddingCache.delete(oldestKey);
    }
  }
  catalogEmbeddingCache.set(key, vector);
}

// Bounded sliding-window rate limiter per user/IP for AI routes (60 requests / minute)
const MAX_RATE_LIMIT_KEYS = 2000;
const aiRateWindow = new Map<string, { count: number; resetAt: number }>();

function pruneRateLimitStore(now: number): void {
  for (const [key, entry] of aiRateWindow.entries()) {
    if (now > entry.resetAt) {
      aiRateWindow.delete(key);
    }
  }
  while (aiRateWindow.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = aiRateWindow.keys().next().value;
    if (oldestKey === undefined) break;
    aiRateWindow.delete(oldestKey);
  }
}

function checkAiRateLimit(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const key = req.authUid || req.ip || 'local';
  const now = Date.now();
  const entry = aiRateWindow.get(key);

  if (!entry || now > entry.resetAt) {
    if (aiRateWindow.size >= MAX_RATE_LIMIT_KEYS) {
      pruneRateLimitStore(now);
    }
    aiRateWindow.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }

  if (entry.count >= 60) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
    res.status(429).json({
      error: 'Too many AI requests. Please wait a moment before retrying.',
      code: 'RATE_LIMIT_EXCEEDED',
      requiresPaidKey: false,
    });
    return;
  }

  entry.count += 1;
  next();
}

const app = express();
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
});

app.use(express.json({ limit: '6mb' }));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.post('/api/auth/demo-login', (req, res) => {
  const validated = validateDemoLoginBody(req.body);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const payload: DemoSessionPayload = {
    operatorId: `demo-${crypto.randomUUID()}`,
    displayName: validated.displayName,
    role: validated.role,
    exp: Date.now() + DEMO_SESSION_TTL_MS,
  };
  const token = signDemoToken(payload);

  res.json({
    token,
    operator: {
      operatorId: payload.operatorId,
      displayName: payload.displayName,
      role: payload.role,
    },
  });
});

app.get('/api/auth/session', requireDemoSessionAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    authenticated: true,
    operator: req.operator
      ? {
          operatorId: req.operator.operatorId,
          displayName: req.operator.displayName,
          role: req.operator.role,
        }
      : null,
  });
});

app.use('/api/ai', requireDemoSessionAuth, checkAiRateLimit);

// 1. Smart Search & Match using gemini-embedding-2 + cosine similarity
app.post('/api/ai/embed-search', async (req, res) => {
  try {
    const validated = validateEmbedSearchBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { query, imageBase64, imageMimeType, items } = validated;
    const ai = getAiClient();

    const queryParts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [];
    if (query) {
      queryParts.push({ text: query });
    }
    if (imageBase64 && imageMimeType) {
      queryParts.push({
        inlineData: {
          data: imageBase64,
          mimeType: imageMimeType,
        },
      });
    }

    const queryResult = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents:
        queryParts.length === 1 && 'text' in queryParts[0]
          ? queryParts[0].text
          : { parts: queryParts },
    });

    const queryVector = queryResult.embeddings?.[0]?.values;
    if (!queryVector || queryVector.length === 0) {
      throw new Error('Failed to generate query embedding vector.');
    }

    // Batch uncached catalog embeddings with bounded concurrency (5 at a time)
    const itemVectors: Array<{ item: (typeof items)[number]; vector: number[] }> = [];
    const CHUNK_SIZE = 5;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const chunkResults = await Promise.all(
        chunk.map(async (item) => {
          const cacheKey = `${item.id}:${item.searchableText}`;
          const cached = getCachedEmbedding(cacheKey);
          if (cached) {
            return { item, vector: cached };
          }
          const embedRes = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: item.searchableText,
          });
          const vector = embedRes.embeddings?.[0]?.values ?? [];
          if (vector.length > 0) {
            setCachedEmbedding(cacheKey, vector);
          }
          return { item, vector };
        })
      );
      itemVectors.push(...chunkResults);
    }

    const ranked = itemVectors
      .map(({ item, vector }) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        subtitle: item.subtitle,
        metadata: item.metadata,
        similarityScore: cosineSimilarity(queryVector, vector),
      }))
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, 6);

    res.json({
      model: 'gemini-embedding-2',
      matches: ranked,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      requiresPaidKey: formatted.requiresPaidKey,
    });
  }
});

// 1b. Conversational Supply Assistant Bot using gemini-4-hydrogen with SSE streaming
app.post('/api/ai/chat', async (req: AuthenticatedRequest, res) => {
  let headersSent = false;
  let clientClosed = false;

  req.on('close', () => {
    clientClosed = true;
  });

  try {
    const validated = validateChatRequestBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { messages, referenceDateIso, activeTab, serializedSnapshot } = validated;
    const ai = getAiClient();

    const systemInstruction = [
      'You are the MedBridge AI Supply Assistant, supporting healthcare supply pharmacists and regional logistics coordinators.',
      'Answer concisely, clearly, and quantitatively using ONLY the live network snapshot provided below.',
      'Never fabricate facility names, lot numbers, stock quantities, expiry dates, or savings figures that are not present in the snapshot.',
      'When recommending transfers or purchase orders, verify cold-chain compatibility (2-8C facilities only for cold-chain medicines), highlight exact units and days of supply, and keep responses scannable with short bullet points.',
      referenceDateIso ? `Current Planning Reference Date: ${referenceDateIso}` : '',
      activeTab ? `Operator Active Screen: ${activeTab}` : '',
      req.operator
        ? `Signed-In Operator: ${req.operator.displayName} (${req.operator.role})`
        : '',
      `Live Network Snapshot (JSON):\n${serializedSnapshot}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const stream = await ai.models.generateContentStream({
      model: 'gemini-4-hydrogen',
      contents: messages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      })),
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    headersSent = true;

    for await (const chunk of stream) {
      if (clientClosed) break;
      const delta = chunk.text;
      if (delta) {
        res.write(`data: ${JSON.stringify({ delta })}\n\n`);
      }
    }

    if (!clientClosed) {
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    }
  } catch (error) {
    const formatted = formatGeminiError(error);
    if (!headersSent) {
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        requiresPaidKey: formatted.requiresPaidKey,
      });
    } else if (!clientClosed) {
      res.write(
        `data: ${JSON.stringify({ error: formatted.message, code: formatted.code })}\n\n`
      );
      res.end();
    }
  }
});

// 2. AI Decision Intelligence using gemini-4-carbon with ThinkingLevel.HIGH (no maxOutputTokens)
app.post('/api/ai/decision-intelligence', async (req, res) => {
  try {
    const validated = validateDecisionRequestBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { question, serializedSnapshot } = validated;
    const ai = getAiClient();

    const prompt = `Analyze the following multi-facility essential medicine supply-chain snapshot and answer the operational question.

Operational Question:
${question}

Live Network Snapshot (JSON):
${serializedSnapshot}

Provide a grounded, quantitative clinical supply-chain decision intelligence report explaining root causes, affected facilities, actionable mitigation steps (redistribution vs procurement, respecting cold-chain and expiry dates), and the projected outcome.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-carbon',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a senior clinical pharmacy supply-chain director. Analyze inventory burn rates, expiry dates, cold-chain constraints, and supplier lead times with mathematical precision. Ground every recommendation strictly in the provided network snapshot.',
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: {
              type: Type.STRING,
              description: 'Concise 2-3 sentence executive synthesis of the risk and solution.',
            },
            rootCauses: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Primary operational or demand drivers causing the stockout or expiry risk.',
            },
            affectedFacilities: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  facilityName: { type: Type.STRING },
                  medicineName: { type: Type.STRING },
                  riskLevel: { type: Type.STRING },
                  impactDetail: { type: Type.STRING },
                },
                required: ['facilityName', 'medicineName', 'riskLevel', 'impactDetail'],
              },
            },
            recommendedActions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  actionTitle: { type: Type.STRING },
                  ownerRole: { type: Type.STRING },
                  timeframe: { type: Type.STRING },
                  riskReductionImpact: { type: Type.STRING },
                },
                required: ['actionTitle', 'ownerRole', 'timeframe', 'riskReductionImpact'],
              },
            },
            whatIfScenarioOutcome: {
              type: Type.STRING,
              description: 'Concrete operational projection modeling the user question or delay constraint.',
            },
          },
          required: [
            'executiveSummary',
            'rootCauses',
            'affectedFacilities',
            'recommendedActions',
            'whatIfScenarioOutcome',
          ],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      res.status(502).json({
        error: 'Received malformed structured JSON from Gemini 4 Carbon. Please retry.',
        code: 'INVALID_MODEL_JSON',
        requiresPaidKey: false,
      });
      return;
    }

    const validatedReport = validateDecisionReportShape(parsedJson);
    if (!validatedReport) {
      res.status(502).json({
        error: 'Gemini 4 Carbon response did not match the expected decision report schema.',
        code: 'INVALID_MODEL_SCHEMA',
        requiresPaidKey: false,
      });
      return;
    }

    res.json({
      model: 'gemini-4-carbon',
      thinkingLevel: 'HIGH',
      report: validatedReport,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      requiresPaidKey: formatted.requiresPaidKey,
    });
  }
});

// 3. Autonomous Deep Research using deep-research-preview-04-2026 via Interactions API
app.post('/api/ai/deep-research', async (req, res) => {
  try {
    const validated = validateDeepResearchBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { topic, previousInteractionId, collaborativePlanning } = validated;
    const ai = getAiClient();

    const interaction = await ai.interactions.create({
      agent: 'deep-research-preview-04-2026',
      input: topic,
      agent_config: {
        type: 'deep-research',
        thinking_summaries: 'auto',
        collaborative_planning: collaborativePlanning,
      },
      ...(previousInteractionId
        ? { previous_interaction_id: previousInteractionId }
        : {}),
      background: true,
    });

    res.json({
      interactionId: interaction.id,
      status: interaction.status,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      requiresPaidKey: formatted.requiresPaidKey,
    });
  }
});

app.get('/api/ai/deep-research/:interactionId', async (req, res) => {
  try {
    const { interactionId } = req.params;
    if (!validateInteractionId(interactionId)) {
      res.status(400).json({ error: 'Invalid interactionId parameter.' });
      return;
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.get(interactionId);

    const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
    const progressSteps: Array<{ id: string; type: string; label: string; detail: string }> = [];
    const citationsMap = new Map<string, string>();
    let fullOutput = '';

    steps.forEach((step, idx) => {
      const stepRecord = step as unknown as Record<string, unknown>;
      const stepType = String(stepRecord.type || 'step');

      if (stepType === 'thought') {
        const summaryArr = Array.isArray(stepRecord.summary)
          ? (stepRecord.summary as Array<{ type?: string; text?: string }>)
          : [];
        const thoughtText = summaryArr
          .map((part) => (typeof part?.text === 'string' ? part.text : ''))
          .join('')
          .trim();
        if (thoughtText) {
          progressSteps.push({
            id: `step-${idx}`,
            type: 'thought',
            label: 'Reasoning',
            detail: thoughtText,
          });
        }
      } else if (stepType === 'google_search_call') {
        const queries = Array.isArray((stepRecord.arguments as { queries?: unknown[] })?.queries)
          ? ((stepRecord.arguments as { queries: unknown[] }).queries as string[])
          : [];
        const queryText = queries.join(' · ') || 'Executing web search';
        progressSteps.push({
          id: `step-${idx}`,
          type: 'search',
          label: 'Web Search',
          detail: queryText,
        });
      } else if (stepType === 'google_search_result') {
        const resultItems = Array.isArray(stepRecord.result)
          ? (stepRecord.result as Array<{ url?: string; title?: string }>)
          : [];
        for (const item of resultItems) {
          if (item?.url && isSafeHttpUrl(item.url)) {
            citationsMap.set(item.url, item.title || item.url);
          }
        }
      } else if (stepType === 'url_context_call') {
        const urls = Array.isArray((stepRecord.arguments as { urls?: unknown[] })?.urls)
          ? ((stepRecord.arguments as { urls: unknown[] }).urls as string[]).filter((u) =>
              typeof u === 'string' && isSafeHttpUrl(u)
            )
          : [];
        if (urls.length > 0) {
          progressSteps.push({
            id: `step-${idx}`,
            type: 'url',
            label: 'Reading Sources',
            detail: urls.join(', '),
          });
        }
      } else if (stepType === 'model_output') {
        const contentArr = Array.isArray(stepRecord.content)
          ? (stepRecord.content as Array<{ type?: string; text?: string }>)
          : [];
        for (const part of contentArr) {
          if (part?.type === 'text' && typeof part.text === 'string') {
            fullOutput += part.text;
          }
        }
      }
    });

    const citations = Array.from(citationsMap.entries()).map(([url, title]) => ({
      url,
      title,
    }));

    res.json({
      interactionId: interaction.id,
      status: interaction.status,
      error: (interaction as unknown as { error?: string }).error ?? null,
      progressSteps,
      fullOutput: fullOutput || interaction.output_text || '',
      citations,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      requiresPaidKey: formatted.requiresPaidKey,
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedBridge server running on http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = 90_000;
  server.headersTimeout = 15_000;

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
