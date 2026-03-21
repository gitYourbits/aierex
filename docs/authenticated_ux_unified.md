# Authenticated UX — Unified User Model & Layout

This document describes the unified authenticated experience: a single user type (no reader vs author role in the UX), one default landing after login, and a three-panel layout with header and footer. Legacy `/reader/*` and `/author/*` routes are deprecated in favor of unified paths; backend flows remain unchanged until wired progressively.

---

## 1. User model: readers by default, opt-in authorship

- **Signup:** New accounts are **readers** (`role: reader` in their workspace). Signup no longer promotes users to author at registration.
- **Author Studio:** The left-nav **Author Studio** block and routes **`/knowledgebases`**, **`/knowledgebases/new`**, **`/knowledgebases/:id/manage`**, **`/discussions`**, **`/trust`** require **author or admin** (after opt-in, membership/session role becomes `author`; admins always have access).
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
| Community / discussions | `/community` | `/reader/community`, `/author/community` → `/community` |
| Thread detail | `/community/:thread_id` | `/reader/community/:id`, `/author/community/:id` → `/community/:id` |
| Chats / query studio | `/chats` | `/reader/query`, `/author/query` → `/chats` |
| Chat room | `/chats/:chat_id` | `/reader/query/chats/:id`, `/author/query/chats/:id` → `/chats/:id` |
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

- **Header (top bar):** Logo + "ExpertEase", global search bar, notification icon (badge count TBS), chat icon, theme toggler, profile button. **No "Create" button.** Profile dropdown: Profile (TBS), Settings, Sign Out.
- **Left panel:** Collapsible sections with arrow toggles (expand/collapse). Sections:
  - **Browse:** Home (`/home`), Popular (TBS), History (TBS), Explore (`/explore`)
  - **Social:** Communities (TBS — "drastic change" per product), Discussions (`/community`)
  - **Personal:** Subscriptions (`/subscriptions`), Likes (`/likes`), Saved (`/saved`), Chats (`/chats`)
  - **Author Studio:** (visible only if **author or admin**) KBs (`/knowledgebases`), Discussions (`/discussions`), Stats (TBS), Trust (`/trust`)
  - **Categories:** Top trending categories (dynamic; source TBS)
  - **Bottom:** Whoami — avatar, name, **reputation 0–1** (replaces trusted/provisional; calculation TBS)
- **Main panel:** Content for current route. Default = Home Feed (tabs: Top, Recent, Most Helpful, Trending; category filters; KB cards).
- **Right panel:** Ask AI (Start a Chat → `/chats` or assistant), Featured Communities (subscriptions/tenants; Join/Joined), Trending Categories.
- **Footer:** Detailed footer similar to unauth landing (Product, For Readers, For Authors, Company, anchors).

---

## 4. Home feed (middle panel)

- Title: "Home Feed".
- Tabs: Top, Recent, Most Helpful, Trending (sort/filter behavior TBS; use existing feed API where applicable).
- Category filters: horizontal pills (All, then dynamic categories). Source: TBS (e.g. from landing or feed API).
- Content: **KB cards only**, in "experience card" style:
  - Left: upvote/downvote style score (or engagement metric; backend TBS).
  - Header: community/topic, author name, date.
  - Title, tags (pills), short description, optional timeline pills (TBS).
  - Footer: comment/chat count, Chat, Save, Share; Trust score (e.g. 0–1 or 0–100; display TBS).
- Clicking a card opens **KB detail** at `/knowledgebases/:kb_id`.
- Data: reuse existing feed/KB APIs (e.g. `/api/feed/knowledgebases`, subscriptions); no backend change required for initial wiring.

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

## 7. To-be-specified (TBS) / later

- **Notifications:** Backend flows and badge count; icon and dropdown behavior.
- **Global search:** Exact behavior (e.g. search experiences, communities, people) and routing.
- **Communities:** "Drastic change" in UX and backend; new flows to be specified.
- **Subscriptions (user → workspaces):** Implemented; list/detail on **Personal → Subscriptions** (`/subscriptions`, `GET/POST/DELETE /api/subscriptions/...`). Not labeled “following” in product copy.
- **Subscribers (author-facing):** Public author profile stat `stats.subscribers` — distinct users subscribed to any tenant that hosts that author’s KBs (`GET /api/public/authors/{user_id}`).
- **Likes, Saved:** Backend and UI.
- **Author Studio — Stats:** High-level trust, reputation, and graphical stats; calculation and APIs TBS.
- **Author Studio — Trust and reputation:** Detail view; reuse/extend existing trust APIs.
- **Reputation 0–1:** How it is calculated and stored; display in whoami and on cards.
- **Categories:** Source of "top trending broad categories" (e.g. from discussion_topics or new API).
- **Featured Communities (right panel):** Join/Joined state and backend (subscriptions/tenants used for now).
- **Timeline pills on KB cards:** Source (e.g. document metadata or new API).

---

## 8. Legacy removal notes

- **Remove from UX:** Role-based navigation (reader vs author sidebar), separate reader/author entry points. All users see the same shell and same default home.
- **Keep for now:** Backend auth role and tenant; existing APIs (feed, KBs, community, trust, etc.). Redirect legacy routes to new paths so existing links keep working.
- **Future:** Remove `/reader/*` and `/author/*` route definitions once all deep links and backend callbacks are updated to unified paths.

---

## 9. Files touched (reference)

- **Routes:** `frontend/src/App.tsx` — new routes under single namespace, legacy redirects, post-login → `/home`.
- **Layout:** `frontend/src/components/shell/AppShell.tsx` — add right sidebar, footer.
- **Left sidebar:** `frontend/src/components/shell/Sidebar.tsx` — replace with collapsible sections (Browse, Social, Personal, Author Studio, Categories), whoami with reputation 0–1.
- **Header:** `frontend/src/components/shell/TopBar.tsx` — notification icon, chat icon, profile dropdown (Profile, Settings, Sign Out); no Create; search placeholder unified.
- **Home:** `frontend/src/pages/HomeFeedPage.tsx` (new) — Home Feed with tabs, filters, KB cards linking to `/knowledgebases/:id`.
- **Right sidebar:** `frontend/src/components/shell/RightSidebar.tsx` (new) — Ask AI, Featured Communities, Trending Categories.
- **Auth redirect:** `frontend/src/pages/LandingPage.tsx`, `LoginPage.tsx`, `SignupPage.tsx` — redirect to `/home`.
- **useAuth:** Keep `role` and `prefix` for backward compatibility; use single home URL in nav.
