# Authenticated UX — Unified User Model & Layout

This document describes the unified authenticated experience: a single user type (no reader vs author role in the UX), one default landing after login, and a three-panel layout with header and footer. Legacy `/reader/*` and `/author/*` routes are deprecated in favor of unified paths; backend flows remain unchanged until wired progressively.

---

## 1. User model: readers by default, opt-in authorship

- **Signup:** New accounts are **readers** (`role: reader` in their workspace). Signup no longer promotes users to author at registration.
- **Author Studio:** The left-nav **Author Studio** block and routes **`/knowledgebases`**, **`/knowledgebases/new`**, **`/knowledgebases/:id/manage`**, **`/discussions`**, **`/author/stats`**, **`/trust`** require **author or admin** (after opt-in, membership/session role becomes `author`; admins always have access).
- **Permanent opt-in:** Under **`/settings?section=authorship`**, a user may choose **Become an author** once. That sets `author_opted_in` (and upgrades reader memberships to author); the product does not offer “undo” in the UI.
- **Profiles:**
  - **`/profile`** — Private profile home: stats, edit display name / bio / location (same fields as Settings → Profile).
  - **`/settings`** — Account, authorship, workspace (tenant), theme, and placeholders for security/notifications/etc.
  - **`/public/authors/:user_id`** — **Only** if `author_opted_in` is true; otherwise the API returns 404. Shows the same public-facing name, bio, location, and stats (no email). Stats include **subscribers**: distinct users subscribed to any workspace (tenant) that hosts that author’s KBs (excludes the author).
- **Backend:** User records persist `bio`, `location`, `author_opted_in`, `author_opted_in_at`, `created_at` in state; `PATCH /api/auth/profile`, `POST /api/auth/author-opt-in`, `GET /api/public/authors/{user_id}`.
- **Post-login/signup:** Navigate to **`/home`**. No role-based redirect to legacy dashboards.

---

## 2. Route map (new vs legacy)

| Purpose | New route | Legacy (redirect target) |
|--------|------------|---------------------------|
| Default authenticated home | `/home` | `/reader/feed`, `/author/dashboard` → `/home` |
| KB list | `/knowledgebases` | `/reader/knowledgebases`, `/author/knowledgebases` → `/knowledgebases` |
| KB detail (reader view: chats, subscribe, like, save) | `/knowledgebases/:kb_id` | `/reader/knowledgebases/:id` → `/knowledgebases/:id` |
| KB management (author view: documents, upload, ingestion) | `/knowledgebases/:kb_id/manage` | `/author/knowledgebases/:id` → `/knowledgebases/:id/manage` |
| Social community feed | `/community` | — |
| My threads (create + list) | `/threads` | `/reader/community` → `/threads` |
| Thread detail | `/community/:thread_id` | `/reader/community/:id`, `/author/community/:id` → `/community/:id` |
| Author discussion moderation list | `/discussions` | `/author/community` → `/discussions` |
| Chats list | `/chats` | `/reader/query`, `/author/query` → `/chats` |
| Query studio | `/chats/studio` | `/reader/query/studio`, `/author/query/studio` → `/chats/studio` |
| Chat room | `/chats/:chat_id` | `/reader/query/chats/:id`, `/author/query/chats/:id` → `/chats/:id` |
| Notifications | `/notifications` | — |
| Author Studio stats | `/author/stats` | — |
| Assistant | `/assistant` | `/reader/assistant`, `/author/assistant` → `/assistant` |
| Trust & reputation | `/trust` | `/author/trust` → `/trust` |
| Private profile (stats + edit) | `/profile` | — |
| Settings (account, authorship, tenant) | `/settings` | `/reader/settings`, `/author/settings` → `/settings` |
| Public author profile (opt-in authors only) | `/public/authors/:user_id` | — |
| Author KB list & create | `/knowledgebases`, `/knowledgebases/new` | `/author/knowledgebases`, `/author/knowledgebases/new` → same paths |
| Explore | `/explore` | `/author/explore` → `/explore` |

Legacy URLs should redirect to the new route (same path minus `/reader` or `/author` prefix) so bookmarks and links continue to work.

---

## 3. Layout structure

- **Header (top bar):** Logo + **platform assistant** entry (global help / Expertease AI), contextual search where applicable (e.g. home feed filter search), **notifications** (badge + dropdown; full list at `/notifications`), theme toggler, profile menu (**Profile** → `/profile`, **Settings**, **Sign out**). **No global “Create”** in the bar; creation lives on destination pages (e.g. threads, KBs).
- **Left panel:** Collapsible sections with arrow toggles (expand/collapse). Sections:
  - **Browse:** Home (`/home`), Explore (`/explore`); optional placeholders (Popular, History) if product adds them later.
  - **Social:** **Threads** (`/threads` — create/list own threads), **Community** (`/community` — social feed).
  - **Personal:** Subscriptions (`/subscriptions`), Likes (`/likes`), Saved (`/saved`), Chats (`/chats`).
  - **Author Studio:** (visible only if **author or admin**) KBs (`/knowledgebases`), **Discussions** (`/discussions` — author-facing thread tools), **Stats** (`/author/stats`), Trust (`/trust`).
  - **Categories:** Trending categories (dynamic; see [`categories.md`](./categories.md)).
  - **Bottom:** Whoami — avatar, name, **reputation** display (see [`trust_reputation.md`](./trust_reputation.md)).
- **Main panel:** Content for current route. Default = Home Feed (tabs, category filters, KB and thread-style cards — see §4 and [`discussion_surfaces.md`](./discussion_surfaces.md)).
- **Right panel:** Ask AI (paths to `/chats` / assistant), Featured Communities (subscriptions/tenants), Trending Categories.
- **Footer:** Detailed footer similar to unauth landing (Product, For Readers, For Authors, Company, anchors).

---

## 4. Home feed (middle panel)

- Title: **Home Feed**.
- Tabs: Top, Recent, Most Helpful, Trending (backed by feed APIs where wired).
- **Search / filter:** In-feed search narrows visible items (e.g. KB titles, thread titles); category pills filter by trending taxonomy (see [`categories.md`](./categories.md)).
- Content: **Mixed feed** — primarily **KB experience cards** plus **thread / idea posts** when present; card actions and thread behavior (including **`@xpert`** mentions) are described in [`discussion_surfaces.md`](./discussion_surfaces.md).
- KB cards: engagement/trust affordances as implemented; optional **timeline** pills may be enriched from metadata over time.
- Clicking a KB-oriented card opens **KB detail** at `/knowledgebases/:kb_id` (unless the card is explicitly a thread — then thread routing applies).

---

## 5. Where the “old” KB management page is

The **older UX author KB management page** (documents, upload, ingestion log, manage) is **not a separate component**. It is the **same** `KBDetailPage` used for the reader KB view; the **URL** decides which UI is shown:

- **`/knowledgebases/:kb_id`** → **Reader view**: chats, Subscribe, Like, Save, “Start New Chat”, “Query this KB”. This is what you get when opening a KB from the **Home feed**, Likes, Saved, or Chat “Back to KB”.
- **`/knowledgebases/:kb_id/manage`** → **Author management view**: documents list, **upload**, **Ingestion log** tab, Trust, and other manage actions. This is what you get when:
  - You open a KB from **Author Studio → KBs** (sidebar “KBs” under Author Studio), or
  - You **create a new KB** (redirect after create), or
  - You use the legacy URL **`/author/knowledgebases/:kb_id`** (redirects to `.../manage`).

So the “old” management page is still there; it’s the **author view** of `KBDetailPage` when the path **ends with `/manage`**. Entry points:

- **Author Studio → KBs** lists only **owned** KBs and each card links to **`/knowledgebases/:kb_id/manage`**.
- **Home feed** (and other reader flows) link to **`/knowledgebases/:kb_id`** (no `/manage`), so you always get the reader view there.

---

## 7. Related docs & implemented extras

For **notifications**, **assistants**, **categories**, and **trust UI**, see the modular docs in [`docs/README.md`](./README.md).

Optional future items (uncommitted) are listed in [`backlog.md`](./backlog.md).

**Subscriptions** — Implemented: **Personal → Subscriptions** (`/subscriptions`, `GET/POST/DELETE /api/subscriptions/...`). Product copy avoids “following.”

**Subscribers (author-facing)** — Public author profile `stats.subscribers`: distinct users subscribed to any tenant hosting that author’s KBs (`GET /api/public/authors/{user_id}`).

---

## 8. Legacy removal notes

- **UX:** Single shell for all signed-in users; no reader-only vs author-only nav trees.
- **Redirects:** `frontend/src/App.tsx` keeps **`/reader/*`** and **`/author/*`** redirects to unified paths so bookmarks and external links keep working.
- **Future:** See [`backlog.md`](./backlog.md) (engineering) for removing legacy redirect routes after an inbound-link audit.

---

## 9. Files touched (reference)

- **Routes:** `frontend/src/App.tsx` — unified routes, legacy redirects, post-login → `/home`.
- **Layout:** `frontend/src/components/shell/AppShell.tsx` — right sidebar, footer.
- **Left sidebar:** `frontend/src/components/shell/Sidebar.tsx` — Browse, Social (Threads, Community), Personal, Author Studio, Categories, whoami.
- **Header:** `frontend/src/components/shell/TopBar.tsx` — platform assistant, notifications, theme, profile; contextual search where used.
- **Home:** `frontend/src/pages/HomeFeedPage.tsx` — tabs, filters, mixed feed cards.
- **Threads / community:** e.g. `MyThreadsPage`, `CommunityPage`, `ThreadDetailPage` (+ related services/types).
- **Notifications:** bell UI + `NotificationsPage` (see [`notifications.md`](./notifications.md)).
- **Right sidebar:** `frontend/src/components/shell/RightSidebar.tsx` — Ask AI, Featured Communities, Trending Categories.
- **Auth entry:** `LandingPage`, `LoginPage`, `SignupPage` — redirect to `/home` when appropriate.
- **useAuth:** May still expose `role` / `prefix` for compatibility; navigation uses unified paths.
