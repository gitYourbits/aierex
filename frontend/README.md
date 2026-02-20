# Expertease — Knowledge Execution Layer

A production-grade frontend for an advanced AI knowledge platform — evidence-first answers, trust transparency, community validation, and admin dispute resolution.

---

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run tests
npm run test
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Run with backend integration

```bash
# Terminal 1 (backend)
cd ..
set PYTHONPATH=src
python -m uvicorn expertease.web_api:app --host 127.0.0.1 --port 8000

# Terminal 2 (frontend)
cd frontend
npm run dev
```

Backend-first mode is enabled by default for non-test environments. You can disable it:

```bash
set VITE_USE_BACKEND=false
```

---

## 🏗️ Architecture Overview

```
src/
├── types/              # All TypeScript interfaces & data contracts (backend-ready)
├── services/           # Mock API layer (swap for real endpoints here only)
│   ├── authService.ts      — Auth, user switching, role checks, tenant switching
│   ├── knowledgebaseService.ts — KB CRUD, documents, ingestion events, trust signals
│   ├── queryService.ts     — RAG query + feedback submission
│   ├── threadService.ts    — Community threads + messages + resolution
│   └── trustService.ts     — Author/KB/user trust, disputes, drift alerts, audit log
├── components/
│   ├── shell/          # App chrome: AppShell, Sidebar, TopBar
│   ├── shared/         # Domain-specific reusable components
│   └── ui/             # shadcn/ui primitives (button, card, dialog, tabs, etc.)
├── pages/              # Route-level page components
└── hooks/              # React hooks (use-toast, use-mobile)
```

---

## 📁 Folder Structure

| Path | Purpose |
|------|---------|
| `src/types/index.ts` | Single source of truth for all DTOs — backend-ready naming |
| `src/services/` | Isolated data layer — all mock delays simulate real async APIs |
| `src/components/shell/` | Persistent app chrome (sidebar, topbar, layout) |
| `src/components/shared/` | Reusable domain components (TrustBadge, ConfidenceMeter, etc.) |
| `src/components/ui/` | shadcn/ui base primitives — do not add business logic here |
| `src/pages/` | One file per route, wired in `App.tsx` |

---

## 🗺️ Routes

| Route | Page | Description |
|-------|------|-------------|
| `/` | Dashboard | KPIs, activity feed, drift alerts, top authors |
| `/knowledgebases` | KnowledgebasesPage | KB list with search + status filters |
| `/knowledgebases/:id` | KBDetailPage | Overview, Documents (drag-drop upload), Ingestion log, Authors, Trust signals |
| `/knowledgebases/new` | KBDetailPage | Create new KB flow |
| `/query` | QueryStudioPage | RAG query composer + evidence-first answer panel |
| `/community` | CommunityPage | Thread feed with status filters + create thread |
| `/community/:id` | ThreadDetailPage | Thread detail, discussion timeline, validation actions |
| `/trust` | TrustPage | Author trust, KB trust, user reputation tables + sparklines |
| `/admin` | AdminPage | Dispute queue, drift alert panel, audit log (admin-only) |
| `/settings` | SettingsPage | Profile, notifications, tenant switcher, safety thresholds |

---

## 🎨 Design System

### Color Semantics (via Tailwind tokens)

| Token | Color | Meaning |
|-------|-------|---------|
| `confidence-high` | Green | High confidence, accepted, verified |
| `confidence-med` | Amber | Medium confidence, provisional |
| `confidence-low` | Red | Low confidence, rejected, escalated |
| `drift-warning` | Orange | Drift detected, contested |
| `trust-contested` | Purple | Contested claims, disputes |

All colors defined as HSL CSS variables in `src/index.css` and registered in `tailwind.config.ts`. **Never use raw color values in components.**

### Key Design Tokens

```css
--confidence-high / --confidence-high-bg
--confidence-med  / --confidence-med-bg
--confidence-low  / --confidence-low-bg
--drift-warning   / --drift-warning-bg
--trust-contested / --trust-contested-bg
--gradient-primary (sidebar logo, avatars)
--sidebar / --sidebar-border / --sidebar-accent
```

---

## 🧩 Reusable Components

| Component | Props | Description |
|-----------|-------|-------------|
| `TrustBadge` | `tier, score?, size?, showScore?` | Trust tier pill with icon (verified/trusted/provisional/contested) |
| `ConfidenceMeter` | `confidence (0–1), size?, showValue?` | Colored progress bar with label |
| `EvidenceCard` | `citation, rank?` | Citation card with excerpt, relevance stars, source type |
| `ContradictionClusterCard` | `cluster, onViewThread?` | Conflict cluster with claims list and thread link |
| `DriftAlertBanner` | `alerts[], onAcknowledge, onViewThread` | Dismissible drift alert banners |
| `ThreadStatusPill` | `status` | Colored status pill (open/contested/resolved/closed) |
| `EmptyState` | `icon, title, description?, action?` | Empty screen state with optional CTA |
| `ErrorState` | `title?, description?, onRetry?, offline?` | Error / offline state |
| `SkeletonList` | `count?` | Animated loading skeleton cards |

---

## 🔐 Auth & Roles

Auth is mocked via `authService` with three users switchable from the TopBar user menu:

| User | Role | Trust Tier |
|------|------|-----------|
| Dr. Aisha Kowalski | admin | verified |
| Marcus Chen | expert | trusted |
| Priya Nair | member | provisional |

Role guards:
- **Admin Console** (`/admin`) — requires `admin` role; shows lock screen otherwise
- **Sidebar Admin link** — only rendered for admin users
- `authService.hasRole(role)` — hierarchy-aware role check

---

## 📦 Data Contracts (Mock → Backend-Ready)

All mock data lives in `/services`. The TypeScript interfaces in `src/types/index.ts` are named to match expected backend API shapes:

```typescript
QueryResponse   { action, answer, confidence, citations[], evidence_bundle, human_in_loop, validation_summary, metadata }
Thread          { thread_id, title, status, atom_ids[], tags[], message_count, validation_count, linked_claims[] }
ValidationRecord { atom_id, user_id, accepted, reason, created_at }
ReputationSummary { user_id, score, trend, accepted, rejected, expertise_domains[] }
DriftAlert      { alert_id, kb_id, drift_type, severity, confidence_delta, status }
```

**To connect a real backend:** replace the `async` functions inside each service file. All delays (`delay(ms)`) simulate network latency and can be removed. The UI layer will work unchanged.

---

## 🧪 Tests

```bash
npm run test
```

Tests live in `src/test/`. Covers:
- `TrustBadge` — renders correct tier labels and scores
- `ConfidenceMeter` — correct color level derivation, aria attributes
- `EvidenceCard` — renders citation title, excerpt, source type
- `QueryStudioPage` — smoke test: renders composer and suggestion cards

---

## ♿ Accessibility

- All interactive elements have `aria-label` or semantic roles
- `ConfidenceMeter` uses `role="progressbar"` with `aria-valuenow/min/max`
- Sidebar collapse toggle has descriptive aria labels
- `EmptyState` and `ErrorState` use proper heading hierarchy
- Keyboard navigation supported throughout (focusable nav links, buttons)
- AA contrast maintained in both light and dark mode

---

## 🌙 Dark Mode

Toggle via the moon/sun icon in the TopBar. State persisted to `localStorage` (`expertease-dark`). Implemented via `document.documentElement.classList.toggle("dark")` and Tailwind's `dark:` variant.

---

## 🏢 Multi-Tenant

Tenant switching available in TopBar dropdown and Settings → Tenant tab. Three mock tenants: Expertease Labs (enterprise), BioMed Research (pro), Quantus Finance (pro).

---

## 📋 Acceptance Criteria Status

| Criterion | Status |
|-----------|--------|
| Full route-based frontend app | ✅ |
| Clean folder structure and modular components | ✅ |
| Mock API service layer with typed interfaces | ✅ |
| Polished UI with realistic seeded demo data | ✅ |
| README with setup and architecture notes | ✅ |
| Basic tests for core pages/components | ✅ |
| Full user journey works end-to-end | ✅ |
| Experts can create KB, query, engage in threads, view trust | ✅ |
| Loading / empty / error / success states | ✅ |
| Light + dark mode | ✅ |
| Role-aware UI guards | ✅ |
| Responsive (mobile + desktop) | ✅ |
| Accessible (keyboard, aria, AA contrast) | ✅ |
