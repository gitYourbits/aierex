# About aierex — internal product notes (not for public web)

This document holds **detailed product vocabulary, roadmap context, and implementation-facing notes** that previously appeared on the public About page. The **public** About route should present a shorter, visitor-safe overview only (`/about` in the web app).

**Audience:** operators, contributors, and partners under NDA. Do not treat this file as customer-facing marketing.

---

## Positioning (reference)

aierex is positioned as an **AI information browser**: structured **knowledge**, lived **experience**, and vetted **information** from publishers—not random web pages. In-app AI assistants use the **Xpert** name in discussions and help surfaces.

## Desks (three types) — vocabulary

In product vocabulary, **knowledgebases** are referred to as **desks**. Desk **types**:

- **Knowledge desks** — structured, document-backed collections (files, metadata, access rules). Planned **training infrastructure** may let publishers tune how AI reflects material, tone, and identity.
- **Experience desks** — **thread**-based discussions under Social (async conversation, linked context). Same logical behavior; the label reflects experience as a first-class desk type.
- **Information desks** — a **tag** for desks (often knowledge desks) offered **free to access** for trial and discovery. Initial information desks may be populated by the team for visitors.

## Publishers and sites

**Authors** are called **publishers** in product copy. A publisher’s **channel** is called a **site**. Backend fields may still use names like `author` or `tenant`; the UI prefers publisher/site language where possible.

## Consultancy (roadmap direction)

Full **consultancy workflows** (booking paid sessions, video calls, structured engagements beyond async desks and discussions) are **not yet built in the app**. Direction: a **smart consultancy ecosystem** where subscribers get value from desks and AI first; live consultation is the exception when depth is needed.

## Desk training (near-term roadmap)

For **knowledge desks**, planned **training infrastructure** may allow publishers to refine retrieval/answers, inject **personal expertise**, customize assistant behavior, and present a consistent **identity**—within safety and policy limits.

## Example use cases (reference)

- Certification prep (e.g. materials via knowledge desks + community).
- Teaching: structured content + AI grounded in uploads.
- Professional identity: reputation and activity compounding over time.

## Private desks & personal AI (future direction)

A future offering may let users create **private knowledgebases** for personal documents, the same retrieval stack, and an **all-in-one AI advisor** over their own corpus. Not part of current beta scope.

## Enterprise APIs & SDK (reference)

The platform’s APIs may support **enterprise integrations** later via a planned **SDK**. This is **not** promised on the public marketing surface; packaging and SLAs would ship with that program.

## Community and assistants

**Discussions** and thread-based workflows are the validated community layer. In-thread and platform help use **Xpert** branding.

## Quick start (internal checklist)

**Readers:** sign in; Home / History; open desks; join experience desks and community discussions.

**Publishers:** opt in in Settings; use publisher workspace → Desks; upload; monitor trust and stats.

## Navigation map (reference)

- Browse: Home, History, About, Terms.
- Social: Experience desks (`/threads`), Community (`/community`).
- Personal: notifications, subscriptions, likes, saved, chats.
- Publisher workspace (when eligible): Desks, publisher discussions, stats, trust.

## Support

Contact: hello@aierex.com — see public site footer for current links.
