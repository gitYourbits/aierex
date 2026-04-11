# Security reference (Xpert / Expertease)

Audience: operators and engineers shipping **beta** through **post-funding** hardening. This document lists **project-relevant** risks and mitigations. It is not a penetration-test report, a compliance certification, or an exhaustive threat model.

---

## 1. Posture

- **Beta:** prioritize correct **authorization** on multi-tenant data, safe **upload/ingestion**, and **LLM** abuse paths; keep dependencies patched; do not expose internal API documentation publicly (see §8).
- **After validation / funding:** engage security specialists for **architecture review**, **DAST/SAST**, **formal authz testing**, and **incident response** playbooks.

Defense is layered: **network** (firewall, TLS), **platform** (managed DB, secrets store), **application** (authz, validation, safe queries), **dependencies** (updates, scanning). No single layer removes application bugs.

---

## 2. Authorization and tenant isolation (critical)

**Risk:** Insecure direct object reference (**IDOR**) — user A accesses user B’s knowledgebase, document, thread, chat, or tenant-scoped admin data by guessing or replaying IDs.

**Why it matters:** The product is multi-tenant; most serious data breaches here are **logic bugs**, not SQL strings.

**Mitigations (ongoing):**

- Every mutating and sensitive read path must enforce **tenant_id** and **user_id** (or role) from the **authenticated principal**, never from client-supplied “tenant” fields alone.
- Centralize checks (e.g. single `_authorize`-style gate plus resource-level “does this KB belong to this tenant / membership?”) and add **automated tests** for cross-tenant denial.
- Audit **admin / trust / metering** endpoints for role gates (`reader` vs `author` vs `admin`).
- Log **authorization failures** at appropriate verbosity; avoid leaking internal IDs in public error messages.

**Not mitigated by:** UFW, SSL, or managed Postgres alone.

---

## 3. Malicious and abusive file upload / ingestion (critical)

**Risk:** Malware-infected files, **polyglots**, decompression bombs, huge PDFs/images, path tricks, OCR / parser crashes (**availability**), or content crafted to skew RAG or downstream LLM behavior.

**Mitigations:**

- **Size limits** per upload and total storage quotas; reject oversized requests at reverse proxy and application layers.
- **Type allowlisting** where possible (extension + MIME is weak alone; magic-byte sniffing helps but is not perfect).
- **Sandbox or isolate** heavy parsers (PDF, images, OCR) so CPU/memory spikes do not take down the API process; queue ingestion and cap concurrency.
- **Virus scanning** (optional ClamAV or cloud AV) for enterprise expectations; not always mandatory for MVP but document the gap.
- **Do not** execute uploaded content; treat all uploads as data. Watch for **SSRF** if ingestion fetches **URLs** supplied by users.
- **Idempotency** and deduplication to reduce abuse amplification.

**Not mitigated by:** External Postgres (DB does not validate file semantics).

---

## 4. LLM-specific risks (critical where LLM is enabled)

**Prompt injection (direct):** User text in chat/query instructs the model to ignore policy, leak system text, or exfiltrate context (other users’ snippets, tool outputs, RAG chunks).

**Indirect injection:** Document text or retrieved chunks contain adversarial instructions interpreted as instructions by the model.

**Mitigations:**

- **Treat model output as untrusted** for any UI that runs HTML/JS, email rendering, or server-side actions.
- **Separate system vs user content** in prompts; never assume delimiter lines are robust—models can be confused.
- **Minimize** secrets, tokens, and PII in prompts and in **retrieved context**; redact where possible.
- **Tool / function calling:** if introduced, strict allowlists, no arbitrary URLs, timeouts, and least-privilege credentials.
- **Public vs authenticated assistants:** public guide has higher abuse exposure; rate-limit and cap tokens; disable LLM for public surface if abuse is observed.
- **Monitoring:** anomalous token usage, repeated identical adversarial prompts, jailbreak patterns.

**Not mitigated by:** TLS to OpenAI; encryption does not reduce model-level misuse.

---

## 5. Injection classes (SQL, OS command, template)

**SQL:** Prefer **parameterized** queries everywhere (`%s` / bound parameters). Avoid building SQL from user-controlled **identifiers** (`ORDER BY`, table/column names) unless from a fixed allowlist.

**OS command:** Avoid `shell=True` and string concatenation with user input in workers/scripts.

**Template / XSS:** If server-generated HTML or markdown is shown in the browser, use safe rendering pipelines; React escapes text nodes by default but not all rich-text paths.

**Not mitigated by:** Managed Postgres alone (the DB runs whatever the app sends).

---

## 6. Authentication, sessions, and credentials

**Sessions / tokens:** Transport tokens only over HTTPS in production; set secure cookie flags if cookies are ever used for auth.

**Password storage:** Prefer slow, memory-hard hashing (Argon2id / bcrypt) for new systems; if legacy fast hashes exist, plan migration.

**API keys:** Store hashed or in vaults; rotate; scope by tenant and role; never log key material.

**Brute force:** Rate-limit login and password-reset; consider lockout or exponential backoff.

---

## 7. Rate limiting and availability

**Risk:** Scraping, credential stuffing, spam on public endpoints (`/api/public/*`, contact form), ingestion flooding.

**Mitigations:** Per-IP and per-key limits (already partially present); stricter limits on unauthenticated routes; body size limits at Nginx and app.

---

## 8. OpenAPI / Swagger / ReDoc exposure (information disclosure)

**Default FastAPI behavior:** Serves interactive docs (`/docs`, `/redoc`) and machine-readable schema (`/openapi.json`) when enabled.

**Why it matters:** Enumerating routes and parameters **lowers the cost** of probing for missing authorization checks. It does not create bugs by itself but **aids attackers** and can reveal internal field names or beta features.

**Industry practice:**

- **Production:** disable public docs and OpenJSON (`docs_url=None`, `redoc_url=None`, `openapi_url=None`) or serve them only on an **internal** network / VPN / admin SSO.
- **Optional extra:** Nginx `location` blocks returning 404 for `/docs`, `/redoc`, `/openapi.json` in case the app is misconfigured.

**This project:** Set `EXPERTEASE_EXPOSE_OPENAPI=false` in production env (see `docs/env.md`). When false, those routes are not registered. Local development defaults to **exposed** when the variable is unset so engineers keep Swagger unless they opt out.

---

## 9. Network, TLS, and service exposure

- **UFW / SGs:** Only `22` (or bastion), `80`, `443` on the app host; Postgres and Redis **not** on the public internet.
- **TLS:** Terminate HTTPS at Nginx; use `sslmode=require` (or stricter) for Postgres client connections when using Option B (remote DB).
- **Admin interfaces:** Do not expose Flower, Qdrant dashboard, Neo4j browser, etc., without auth and network restriction.

---

## 10. CORS

The API currently allows broad CORS (`allow_origins=["*"]` with credentials enabled in code). That pattern can be **problematic** with cookies; with Bearer tokens in headers, risk profile differs. For production hardening, **restrict** `allow_origins` to known frontend origins and review `allow_credentials` vs header-only auth. Coordinate changes with the SPA’s deployment URL.

---

## 11. Secrets, configuration, and logging

- No secrets in git; use env + secret manager in production.
- Rotate API keys and DB passwords on compromise or schedule.
- Avoid logging **passwords**, **tokens**, **full DSNs**, or **document bodies** at info level in shared logs.

---

## 12. Dependencies and supply chain

- Run **`pip-audit`** / **`npm audit`** (or equivalent) in CI; pin versions where practical; review major upgrades.
- Container images: rebuild on base image security updates.

---

## 13. Related runbooks

- Deployment and network baseline: `docs/vps_production_deployment_guide.md`
- Environment variables (including `EXPERTEASE_EXPOSE_OPENAPI`): `docs/env.md`

---

## 14. Pre-scale checklist (condensed)

- [ ] `EXPERTEASE_EXPOSE_OPENAPI=false` in production
- [ ] Authz tests for cross-tenant access on KBs, docs, chats, threads
- [ ] Upload size/type limits and ingestion concurrency caps
- [ ] LLM-enabled paths reviewed for injection and data minimization in context
- [ ] CORS tightened to real origins
- [ ] TLS end-to-end documented and verified
- [ ] Dependency audit in CI
