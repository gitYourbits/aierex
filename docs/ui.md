Area	Spec Requirement	Status
App Shell	Sidebar, TopBar, dark mode, tenant switcher, user menu	✅
Dashboard	KPIs, activity feed, drift alerts, quick actions, Top Authors, Needs Review, Recently Resolved	✅ Fixed
Knowledgebases	List + search/filter, detail tabs (overview/docs/ingestion/authors/trust), drag-drop upload	✅
New KB	/knowledgebases/new — create form with domain picker, tags, name	✅ Fixed
Query Studio	Query composer (tone/opposing/step-by-step/KB scope), answer panel, citations, contradictions, validation, expert recs, 1–5 satisfaction score + thumbs feedback	✅ Fixed
Community	Thread feed, filters, create thread	✅
Thread Detail	Messages, accept/reject, resolve, reply composer with post button	✅ Fixed
Trust & Reputation	Author/KB/User tabs, sparklines, trend badges	✅
Admin Console	Dispute queue, drift panel, audit log, role guard	✅
Settings	Profile, notifications, tenant, safety thresholds	✅
Reusable Components	All 12 required components	✅
UX States	Loading, empty, error, escalated, permission-restricted	✅
Tests	20 meaningful unit tests for TrustBadge, ConfidenceMeter, EvidenceCard	✅ Fixed
README	Full architecture docs, folder structure, design tokens, routes, data contracts, acceptance checklist	✅ Fixed
Routing	All 10 routes wired in AppShell	✅
Mock services	Typed DTOs, realistic seeded data, simulated async delays	✅
Dark mode	Light/dark toggle, persisted to localStorage	✅
Role guards	Admin-only route, sidebar admin link	✅
Responsive	Mobile + desktop layouts throughout	✅



Prompt to Lovable for the above deliverable:
You are designing and generating a production-grade frontend for a project called “Expertease — Knowledge Execution Layer”.

## Product context (must understand deeply)

Expertease is an advanced knowledge platform with:

1) Knowledgebases + AI Q&A: users upload research/docs; AI answers with evidence, confidence, provenance.

2) Advanced RAG as an API (backend already exists, integration comes later).

3) Community + threads: users discuss, validate, contest, and resolve knowledge claims.

4) Trust/reputation layer: trust scores for claims/authors/users; drift detection from contested threads.

Backend/core is mostly built. We now need a complete Phase-11 frontend to test the full product journey before enterprise API hardening.

## Primary UI goals

- Attractive, modern, premium SaaS UI.

- Clear evidence-first answers (citations, confidence, contradictions).

- Strong community workflow (threads, moderation, validation).

- Trust transparency (dashboards for author/KB/user trust).

- Admin tools for disputes and drift.

- Responsive (mobile + desktop), accessible, and fast.

## Required design language

- Clean, high-contrast, modern design.

- Minimal but expressive visual hierarchy.

- Use cards, subtle gradients, soft shadows, rounded corners.

- Typography optimized for long-form knowledge reading.

- Color semantics:

  - Confidence high: green

  - Medium: amber

  - Low: red

  - Drift/contested: purple/orange warning tones

- Support light + dark mode.

- Accessibility: keyboard navigation, aria labels, AA contrast.

## Tech constraints

- Build with React + TypeScript.

- Use a scalable component architecture.

- Use Tailwind + component primitives (or equivalent clean design system).

- Use mock services/data layer for now (backend integration comes later).

- Keep API service abstraction isolated (`/services`), no direct fetch in UI components.

- Include loading, empty, error, and success states for all key screens.

## Information architecture to implement

Create a full authenticated app shell with:

- Left nav (primary sections)

- Top bar (search, tenant switcher, notifications, user menu)

- Context panel on relevant pages (filters, metadata)

Sections:

1) Dashboard

2) Knowledgebases

3) Ask / Query Studio

4) Community Threads

5) Trust & Reputation

6) Admin (disputes/drift/moderation)

7) Settings

## Core user roles

- Expert user

- Community member

- Admin/moderator

Implement role-aware UI guards and feature visibility using mock auth state.

## Critical screens and behavior

### A) Dashboard

- KPIs: KB count, answers today, contested threads, drift alerts, trust trend.

- Recent activity feed.

- Quick actions: Upload docs, Ask question, Open contested thread.

- Widgets: “Top trusted authors”, “Needs review”, “Recently resolved”.

### B) Knowledgebase Management

- KB list page with filters (owner, domain, status, trust).

- KB detail page:

  - Overview tab

  - Documents tab

  - Ingestion status/history tab

  - Linked authors/entities tab

  - Trust signals tab

- Upload flow:

  - Drag/drop files

  - Metadata tagging (source, tenant, domain)

  - Progress and status timeline

### C) Ask / Query Studio (most important)

- Query input with advanced options:

  - Tone/depth (beginner, concise, expert)

  - Opposing views toggle

  - Step-by-step toggle

  - Scope filters (KB, author, time range, tenant)

- Response panel must show:

  - Answer

  - Action type badge (answer/clarify/defer/escalate)

  - Confidence score + visual indicator

  - Citations/evidence cards

  - Contradiction summary and conflict clusters

  - Related threads

  - Human-in-loop recommendations (experts/threads)

  - Validation summary

- Include feedback actions:

  - satisfaction score

  - corrections

  - mark helpful/unhelpful

### D) Community Threads

- Thread feed with statuses: open, contested, closed.

- Thread detail:

  - Linked claims/evidence

  - Discussion timeline

  - Validation actions (accept/reject + reason)

  - Moderation actions (merge, resolve, contest)

- Create/update/merge/resolve workflows with confirmation UX.

### E) Trust & Reputation

- Tabs for:

  - Author trust

  - KB trust

  - User reputation

- Visualizations:

  - Trend lines

  - Distribution bars

  - Top risers/fallers

- Drill-down into why score changed (validations, disputes, drift).

### F) Admin Console

- Dispute queue

- Drift alerts panel

- Review board for escalated answers

- Bulk moderation actions

- Audit log view

### G) Settings

- Profile + role

- Tenant preferences

- Notification settings

- UI preferences (theme, density)

- Safety settings for escalation thresholds (UI controls only)

## Required reusable components

- AppShell

- TenantSwitcher

- TrustBadge

- ConfidenceMeter

- EvidenceCard

- CitationList

- ContradictionClusterCard

- DriftAlertBanner

- ThreadStatusPill

- ValidationActionBar

- QueryComposer

- AnswerPanel

- EmptyState / ErrorState / Skeleton loaders

- ConfirmDialog / Toast system

## UX states that must be handled

- First-time empty workspace

- No results found

- High conflict / low confidence response

- Escalated response requiring human review

- Permission-restricted route for non-admin

- Offline/network error simulation

## Data contracts (mock now, backend-ready shape)

Design mock DTOs matching this structure:

- QueryResponse: { action, answer, confidence, citations[], metadata{} }

- EvidenceBundle: { evidence[], contradictions[], metadata{} }

- Thread: { thread_id, title, status, atom_ids[], tags[], metadata{} }

- ValidationRecord: { atom_id, user_id, accepted, reason, created_at }

- ReputationSummary: { accepted, rejected, score, trend }

Keep naming backend-friendly and stable.

## Deliverables required from you

1) Full route-based frontend app.

2) Clean folder structure and modular components.

3) Mock API service layer with typed interfaces.

4) Polished UI with realistic seeded demo data.

5) README with setup and architecture notes.

6) At least basic tests for core pages/components.

7) Final pass ensuring this acceptance criteria:

   - Full user journey works end-to-end in frontend.

   - Experts can create KB, ask queries, engage in threads, and view trust outcomes.

Prioritize polish, clarity, trust transparency, and usability for a serious AI knowledge product.