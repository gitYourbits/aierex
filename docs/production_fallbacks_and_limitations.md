# Production behavior: fallbacks, resilience, and known gaps

This document records how the product behaves when optional capabilities (especially LLMs) are off or fail, how that differs from **engineering workarounds**, and what is **not** production-complete. Use it for expectations with stakeholders and for hardening checklists.

---

## 1. Intentional, detailed fallbacks (by design)

These are **product behavior**, not hidden hacks:

- **Assistants when the LLM is disabled or the model call fails** (platform, author-oriented guide, public guide, in-discussion **Xpert**, etc.): the API returns **structured, readable content** (e.g. Markdown with clear sections) that explains limits and next steps—e.g. use **KB chat** for cited document answers, or that richer replies depend on deployment configuration.
- **User-facing copy** is meant to be **explicit**: the system does not pretend a full model run succeeded when it did not.

See also [`assistants.md`](./assistants.md) for env flags and surfaces.

---

## 2. Engineering resilience (not the same as “assistant fallback”)

Some code paths **avoid failing the whole request** when a secondary system errors:

- Examples: trust-event persistence, notification inserts, or runtime state JSON serialization may **log and continue** (or use safe serialization) so the primary user action (e.g. post a message) still completes.

**Implications for production:**

- This is **operational safety**, not a user-facing “fallback story.”
- **Monitor logs** (e.g. `expertease.web_api`, trust/notification failures) and alert on repeated errors—silent degradation can hide misconfiguration or disk/DB issues.

---

## 3. Known stubs / incomplete integrations (real gaps)

The codebase may still contain **stubs**—endpoints or flows that accept input but do not perform the full real-world action. Treat these as **not production-complete** until implemented or gated off.

- **Example (as of this writing):** public **contact** may accept a payload and return success without sending email or ticketing; see backend implementation and TODOs there.

**“Strict production”** should mean: either implement the integration, or disable/hide the feature behind config until it is real.

---

## 4. Practical summary

| Question | Answer |
|----------|--------|
| Are assistant paths “fallback-first” and explicit? | **Yes**—when LLM is off or fails, users get detailed fallback content, not a fake full-AI answer. |
| Is the **entire** platform free of workarounds/stubs? | **No**—resilience code and documented stubs may still exist; audit before claiming zero gaps. |
| What should ops do? | Enable/configure LLM flags as intended; monitor logs for resilience-path failures; track and close stubs before strict go-live. |

---

## 5. Optional strict-production checklist

Use when you need **no stubs** and minimal surprise in prod:

- [ ] Disable demo seeds (`EXPERTEASE_SEED_*`) and use real data only.
- [ ] Enforce auth / API keys per [`env.md`](./env.md) and [`security_checklist.md`](./security_checklist.md).
- [ ] Replace or hide **stub** endpoints (e.g. contact) until backed by mail/ticket integration.
- [ ] Alert on trust DB, notification DB, and state-file write errors.
- [ ] Confirm assistant env flags and API keys match the promised product tier (public / platform / Xpert).

---

*Last aligned with engineering discussion: explicit fallbacks vs resilience vs stubs. Update this file when major behavior or stubs change.*
