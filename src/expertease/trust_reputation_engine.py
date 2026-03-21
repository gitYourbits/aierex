"""
Deterministic trust & reputation for knowledgebases (author-centric).

Trust (per KB, in [0, 1]):
  engagement = clamp((upvotes + likes - downvotes) / max(unique_views, 1), -1, 1)
  term_engagement = 0.5 + 0.5 * engagement
  view_share = unique_views_kb / max(sum_unique_views_author, 1)
  trust = clamp(0.5 * term_engagement + 0.5 * view_share, 0, 1)

If there is no engagement signal and no views, trust defaults to 0.5.

Reputation (per author): mean of trust values across all KBs owned by that author.

Self-interaction (owner viewing, liking, or voting on own KB) is excluded from counts.

Unique viewer keys (stored in ``kb_unique_viewers``) — **namespaced, never ambiguous**:
  * Authenticated: ``uid:<user_id>`` (e.g. ``uid:u-7a3f2b1c``). One logical viewer per user per KB.
  * Anonymous: ``fp:<48-hex>`` derived from SHA-256 of ``expertease.viewer.fp.v1|`` + client fingerprint.
    The same person logged out then logged in may appear as **two** viewers (``fp:…`` and ``uid:…``); that is allowed.
  * Legacy rows (raw ``u-…``, ``anon:…``) are normalized on recompute via ``migrate_kb_unique_viewer_keys``.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any, Dict, List, Optional, Set, Tuple

VIEW_AUTH_PREFIX = "uid:"
VIEW_FP_PREFIX = "fp:"


def auth_viewer_key(user_id: str) -> str:
    """Stable key for a signed-in user; never overlaps ``fp:`` space."""
    uid = (user_id or "").strip() or "unknown"
    return f"{VIEW_AUTH_PREFIX}{uid}"


def fp_key_from_client_fingerprint(client_fingerprint: str) -> str:
    """
    Derive anonymous viewer key from a client-provided string (min 8 chars).
    Same fingerprint string always maps to the same ``fp:`` key (deterministic).
    """
    raw = (client_fingerprint or "").strip()
    if len(raw) < 8:
        raise ValueError("client_fingerprint must be at least 8 characters")
    if len(raw) > 512:
        raw = raw[:512]
    digest = hashlib.sha256(b"expertease.viewer.fp.v1|" + raw.encode("utf-8")).hexdigest()[:48]
    return f"{VIEW_FP_PREFIX}{digest}"


def normalize_stored_viewer_key(key: str) -> str:
    """Idempotent migration from older storage formats into ``uid:`` / ``fp:``."""
    k = str(key).strip()
    if not k:
        return f"{VIEW_FP_PREFIX}empty"
    if k.startswith(VIEW_AUTH_PREFIX) or k.startswith(VIEW_FP_PREFIX):
        return k
    if k.startswith("anon:"):
        digest = hashlib.sha256(k.encode("utf-8")).hexdigest()[:48]
        return f"{VIEW_FP_PREFIX}mig:{digest}"
    if re.match(r"^u-[a-f0-9]{4,32}$", k, re.I):
        return f"{VIEW_AUTH_PREFIX}{k}"
    digest = hashlib.sha256(b"expertease.viewer.legacy.v1|" + k.encode("utf-8")).hexdigest()[:48]
    return f"{VIEW_FP_PREFIX}legacy:{digest}"


def migrate_kb_unique_viewer_keys(state: Any) -> None:
    """Dedupe and normalize all stored viewer keys (safe to call every recompute)."""
    buckets = getattr(state, "kb_unique_viewers", None)
    if not isinstance(buckets, dict):
        return
    for kb_id, raw in list(buckets.items()):
        if not isinstance(raw, list):
            continue
        seen: Set[str] = set()
        out: List[str] = []
        for x in raw:
            nk = normalize_stored_viewer_key(str(x))
            if nk not in seen:
                seen.add(nk)
                out.append(nk)
        buckets[kb_id] = out


def owner_excluded_viewer_keys(owner_id: str) -> Set[str]:
    """Keys that must not count as audience views (owner’s own consumption)."""
    oid = str(owner_id or "").strip()
    if not oid:
        return set()
    return {oid, auth_viewer_key(oid)}


def viewer_key_is_owner(owner_id: str, viewer_key: str) -> bool:
    return str(viewer_key) in owner_excluded_viewer_keys(owner_id)


def tier_from_trust_unit(t: float) -> str:
    """Map trust or reputation in [0,1] to product tier labels."""
    x = float(t)
    if x >= 0.85:
        return "verified"
    if x >= 0.65:
        return "trusted"
    if x >= 0.35:
        return "provisional"
    return "contested"


def compute_kb_trust_unit(
    *,
    upvotes: int,
    downvotes: int,
    likes: int,
    unique_views: int,
    author_total_unique_views: int,
) -> float:
    up = max(int(upvotes), 0)
    down = max(int(downvotes), 0)
    lk = max(int(likes), 0)
    uv = max(int(unique_views), 0)
    atv = max(int(author_total_unique_views), 0)

    if up + down + lk == 0 and uv == 0:
        return 0.5

    denom = max(uv, 1)
    engagement_raw = (up + lk - down) / denom
    engagement = max(-1.0, min(1.0, engagement_raw))
    term_engagement = 0.5 + 0.5 * engagement

    if atv <= 0:
        term_view = 1.0
    else:
        term_view = max(0.0, min(1.0, uv / atv))

    trust = 0.5 * term_engagement + 0.5 * term_view
    return max(0.0, min(1.0, trust))


def compute_kb_like_counts(state: Any) -> Dict[str, int]:
    """Distinct likers per KB, excluding self-likes by the KB owner."""
    counts: Dict[str, int] = {}
    user_likes: Dict[str, List[Dict[str, Any]]] = getattr(state, "user_likes", {})
    kb_records: Dict[str, Dict[str, Any]] = getattr(state, "kb_records", {})
    for uid, rows in user_likes.items():
        for item in rows:
            kb_id = str(item.get("kb_id", "") or "").strip()
            if not kb_id:
                continue
            kb = kb_records.get(kb_id)
            if kb and str(kb.get("owner_id", "") or "") == str(uid):
                continue
            counts[kb_id] = counts.get(kb_id, 0) + 1
    return counts


def _vote_tallies_for_kb(state: Any, kb_id: str, owner_id: str) -> Tuple[int, int]:
    votes = getattr(state, "kb_votes", {}).get(kb_id, {})
    up = down = 0
    for uid, val in votes.items():
        if str(uid) == str(owner_id):
            continue
        if val == "up":
            up += 1
        elif val == "down":
            down += 1
    return up, down


def _unique_view_count_for_kb(state: Any, kb_id: str, owner_id: str) -> int:
    raw = getattr(state, "kb_unique_viewers", {}).get(kb_id, [])
    if not isinstance(raw, list):
        return 0
    excluded = owner_excluded_viewer_keys(owner_id)
    return len([x for x in raw if str(x) not in excluded])


def recompute_trust_and_reputation(state: Any) -> None:
    """
    Refresh denormalized counters on each KB, trust_value / trust_score / trust_tier,
    and author reputation_score / trust_tier. Mutates kb_records and users in place.
    """
    migrate_kb_unique_viewer_keys(state)
    kb_records: Dict[str, Dict[str, Any]] = getattr(state, "kb_records", {})
    like_counts = compute_kb_like_counts(state)

    owner_total_views: Dict[str, int] = {}
    for kb_id, kb in kb_records.items():
        oid = str(kb.get("owner_id", "") or "").strip()
        if not oid:
            continue
        uv = _unique_view_count_for_kb(state, kb_id, oid)
        owner_total_views[oid] = owner_total_views.get(oid, 0) + uv

    for kb_id, kb in kb_records.items():
        oid = str(kb.get("owner_id", "") or "").strip()
        up, down = _vote_tallies_for_kb(state, kb_id, oid)
        lk = int(like_counts.get(kb_id, 0))
        uv = _unique_view_count_for_kb(state, kb_id, oid)
        atv = owner_total_views.get(oid, 0)

        t = compute_kb_trust_unit(
            upvotes=up,
            downvotes=down,
            likes=lk,
            unique_views=uv,
            author_total_unique_views=atv,
        )
        kb["upvote_count"] = up
        kb["downvote_count"] = down
        kb["like_count"] = lk
        kb["unique_view_count"] = uv
        kb["trust_value"] = t
        kb["trust_score"] = int(round(t * 100))
        kb["trust_tier"] = tier_from_trust_unit(t)

    owner_trusts: Dict[str, List[float]] = {}
    for kb in kb_records.values():
        oid = str(kb.get("owner_id", "") or "").strip()
        if not oid:
            continue
        owner_trusts.setdefault(oid, []).append(float(kb.get("trust_value", 0.5)))

    users: Dict[str, Dict[str, Any]] = getattr(state, "users", {})
    for oid, trusts in owner_trusts.items():
        rep = sum(trusts) / len(trusts) if trusts else 0.5
        user = users.get(oid)
        if user:
            user["reputation_score"] = int(round(rep * 100))
            user["trust_tier"] = tier_from_trust_unit(rep)


def append_daily_history(
    history_store: Dict[str, List[Dict[str, Any]]],
    key: str,
    value: float,
    day: str,
    *,
    max_points: int = 120,
) -> None:
    """One point per calendar day (UTC date string); overwrites same-day entry."""
    series = history_store.setdefault(key, [])
    if series and str(series[-1].get("date", "")) == day:
        series[-1]["value"] = float(value)
    else:
        series.append({"date": day, "value": float(value)})
    overflow = len(series) - max_points
    if overflow > 0:
        del series[0:overflow]


def bump_activity_day(
    activity: Dict[str, Dict[str, Dict[str, int]]],
    kb_id: str,
    day: str,
    field: str,
    delta: int = 1,
) -> None:
    outer = activity.setdefault(kb_id, {})
    bucket = outer.setdefault(day, {"views": 0, "upvotes": 0, "downvotes": 0, "likes": 0})
    bucket[field] = int(bucket.get(field, 0)) + delta
    # Trim old days (keep last 120 keys per kb)
    if len(outer) > 140:
        sorted_days = sorted(outer.keys())
        for old in sorted_days[: len(sorted_days) - 120]:
            del outer[old]
