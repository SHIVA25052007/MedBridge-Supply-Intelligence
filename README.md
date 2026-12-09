# MedBridge Supply Intelligence

**Preventing Essential Medicine Stockouts Before They Happen**

MedBridge Supply Intelligence is an AI-assisted healthcare supply-chain platform built to address the last-mile medicine distribution challenge: hospitals and rural clinics frequently run out of essential medicines while surplus or near-expiry stock sits idle at neighboring facilities.

The platform connects multi-facility inventory records, burn-rate analytics, expiry timelines, cold-chain constraints, and AI decision intelligence so regional pharmacy teams can intervene proactively through targeted inter-facility redistribution and lead-time-aware procurement.

---

## Core Capabilities

1. **Predictive Stockout Intelligence**
   - Computes effective daily burn velocity (incorporating recent consumption trend surges) and days-of-supply runway per batch and facility.
   - Flags `critical`, `warning`, `healthy`, and `surplus` positions across hospitals, district clinics, and rural health posts before stockouts occur.

2. **Medicine Expiry Intelligence (FEFO)**
   - Identifies batches approaching expiry whose on-hand volume exceeds projected consumption before expiration.
   - Quantifies avoidable wastage value and allows operators to flag priority First-Expired-First-Out (FEFO) lots for urgent reallocation.

3. **Smart Resource Redistribution**
   - Automatically pairs surplus or near-expiry donor lots with high-urgency recipient facilities.
   - Enforces **2–8°C cold-chain certification**, minimum post-transfer donor safety buffers, and shelf-life viability rules.
   - Supports one-click approval, customizable transfer proposals, and dispatch-to-delivery audit tracking.

4. **Intelligent Procurement Planning**
   - Calculates external replenishment needs after factoring in current stock, incoming orders, recommended internal transfers, daily consumption trends, and vendor lead times.
   - Tracks submitted purchase orders with expected arrival dates and cost estimates.

5. **AI Supply Decision Support (`/api/ai/*`)**
   - **Decision Intelligence (`gemini-4-carbon`)**: High-thinking structured JSON root-cause analysis and disruption/what-if scenario modeling grounded in the live network snapshot.
   - **Semantic & Multimodal Search (`gemini-embedding-2`)**: Matches clinical symptoms, storage constraints, or uploaded medicine packaging photos against network medicines and facilities using cosine similarity and an O(1) bounded LRU embedding cache.
   - **Autonomous Deep Supply Research (`deep-research-preview-04-2026`)**: Asynchronous multi-step web research with optional collaborative planning and sanitized source citations.

---

## Security & Persistence Architecture

- **Authenticated Entry Gate**: Dashboard access requires Google Sign-In via Firebase Authentication (`src/components/LoginView.tsx` + `onAuthStateChanged` gate in `src/App.tsx`).
- **Server-Side Token Verification**: All `/api/ai/*` Express routes pass through `requireFirebaseAuth` (`server.ts`), verifying Firebase ID tokens via `firebase-admin/auth` (`verifyIdToken`) and requiring `email_verified === true`.
- **Workspace Isolation & Hardened Rules**: Each operator's inventory batches, transfer records, purchase orders, and FEFO flags are stored in Cloud Firestore under `/workspaces/{workspaceId}` and governed by strict `firestore.rules` (owner/admin access checks, schema key validation, bounded fields, server timestamps, and immutable terminal states for delivered transfers).
- **API & Input Hardening**:
  - Per-user sliding-window rate limiting on AI endpoints (`60 requests/minute`).
  - Strict request payload and schema validation (`src/utils/validation.ts`), image upload MIME/size enforcement, and URL sanitization (`http:` / `https:` only).
  - Security response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, `Cache-Control: no-store` on `/api`).
  - No secrets or API keys exposed in client code; Gemini requests are proxied strictly through Express.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js, Express, `@google/genai` SDK
- **Authentication & Database**: Firebase Authentication (Google Sign-In), Cloud Firestore, `firebase-admin`
- **Testing & Linting**: Node native test runner (`tsx --test`), TypeScript (`tsc --noEmit`), `@firebase/eslint-plugin-security-rules`

---

## Project Structure

```text
├── server.ts                          # Express server, Firebase token verification, Gemini API proxy
├── firestore.rules                    # Hardened Cloud Firestore security rules
├── firebase-blueprint.json            # Firestore data schema blueprint
├── eslint.config.js                   # ESLint config for Firestore security rules auditing
├── src/
│   ├── App.tsx                        # Auth gate, workspace lifecycle, and main application shell
│   ├── firebase.ts                    # Firebase client SDK, Auth, Firestore initialization
│   ├── data/
│   │   └── seedNetwork.ts             # Baseline facilities, essential medicines, and seed batches
│   ├── types/
│   │   └── supply.ts                  # Shared TypeScript interfaces for inventory, transfers, and AI
│   ├── utils/
│   │   ├── supplyIntelligence.ts      # Runway, expiry wastage, redistribution & procurement math
│   │   ├── validation.ts              # Input, payload, URL, and storage validators
│   │   ├── firestoreWorkspace.ts      # Atomic Firestore workspace read/write helpers
│   │   ├── supplyIntelligence.test.ts # Unit tests for supply-chain algorithms
│   │   └── validation.test.ts         # Unit tests for validation and security guards
│   └── components/
│       ├── LoginView.tsx              # Authenticated Google Sign-In landing page
│       ├── OverviewView.tsx           # Network summary KPIs, facility health cards, urgent queue
│       ├── InventoryMatrixView.tsx    # Facility × medicine inventory grid & surge simulator
│       ├── RedistributionView.tsx     # Redistribution proposals & transfer dispatch/delivery log
│       ├── ExpiryProcurementView.tsx  # FEFO expiry intelligence & purchase order planner
│       ├── AiIntelligenceView.tsx     # Decision Intelligence, Semantic Search, Deep Research UI
│       ├── TransferModal.tsx          # Accessible modal for creating/customizing transfers
│       └── ErrorBoundary.tsx          # React error boundary fallback
```

---

## Getting Started

### Prerequisites

- Node.js 22+
- A Gemini API key (`GEMINI_API_KEY`) for AI Intelligence features
- Firebase project configuration in `firebase-applet-config.json` (with Google Sign-In enabled in Firebase Authentication and Cloud Firestore provisioned)

### Environment Variables

Configure environment variables based on `.env.example`:

```bash
GEMINI_API_KEY="your_gemini_api_key"
APP_URL="http://localhost:3000"
```

### Installation & Development

```bash
# Install dependencies
npm install

# Run development server (Express + Vite middleware on port 3000)
npm run dev
```

### Build & Production

```bash
# Build frontend bundle
npm run build

# Start production server
npm start
```

---

## Verification, Testing & Security Audits

```bash
# Run unit test suite (supply intelligence math + input/security validation)
npm test

# Type-check codebase
npm run lint

# Audit Firestore security rules
npx eslint firestore.rules
```

Before deploying or sharing broadly, review `firestore.rules` in your Firebase project to confirm permissions match your intended organizational access policy.
