"""
Canonical category/tag normalization for KBs, threads, and the global category registry.

Goals (production-oriented, dependency-free):
- Case-insensitive deduplication via a stable ASCII-friendly *slug* key.
- Unicode-safe: NFKC normalization + casefold before slugging.
- User-facing *labels* are stable: built-ins use curated labels; custom tags use cleaned Title Case.
- Hashtags: leading ``#`` stripped.

We intentionally avoid heavy NLP (lemmatization) to keep the stack lean; slugs collapse
``CAREER``, ``career``, ``#Career`` into one bucket. Near-duplicate spellings
(``immigration`` vs ``imigration``) remain distinct unless we add fuzzy rules later.
"""

from __future__ import annotations

import re
import string
import unicodedata
from typing import Dict, Iterable, List, Sequence, Tuple

# Curated platform defaults (slug -> display label). Order preserved for UX.
BUILTIN_SLUG_TO_LABEL: Dict[str, str] = {
    "career": "Career",
    "relationships": "Relationships",
    "health": "Health",
    "money": "Money",
    "education": "Education",
    "immigration": "Immigration",
    "technology": "Technology",
    "business": "Business",
    # Platform-curated "information desk" discovery tag (admin-created desks; see web_api create_kb / create_thread).
    "information": "Information",
}

BUILTIN_ORDER: List[str] = [
    "career",
    "relationships",
    "health",
    "money",
    "education",
    "immigration",
    "technology",
    "business",
    "information",
]

_slug_non_alnum = re.compile(r"[^\w\-]+", re.UNICODE)
_multi_hyphen = re.compile(r"-+")
_ws_underscore = re.compile(r"[\s_]+")


def slugify_category(text: str) -> str:
    """
    Produce a stable slug for deduplication and URL/query params.
    Empty or invalid input becomes ``general``.
    """
    raw = unicodedata.normalize("NFKC", str(text or "")).strip()
    raw = raw.lstrip("#").strip()
    if not raw:
        return "general"
    inter = _ws_underscore.sub("-", raw)
    folded = inter.casefold()
    folded = _slug_non_alnum.sub("", folded)
    folded = _multi_hyphen.sub("-", folded).strip("-")
    return folded or "general"


def _pretty_label_from_raw(raw: str) -> str:
    """Human label for a user-defined category (not in built-in map)."""
    s = unicodedata.normalize("NFKC", str(raw or "").strip()).lstrip("#").strip()
    s = _ws_underscore.sub(" ", s)
    if not s:
        return "General"
    # Title-case words without breaking apostrophes too badly
    return string.capwords(s)


def normalize_category_entry(raw: str) -> Tuple[str, str]:
    """
    Map arbitrary user input to ``(slug, canonical_label)``.
    Built-in slugs always receive the curated label.
    """
    slug = slugify_category(raw)
    if slug in BUILTIN_SLUG_TO_LABEL:
        return slug, BUILTIN_SLUG_TO_LABEL[slug]
    return slug, _pretty_label_from_raw(raw)


def normalize_tag_list(raw_tags: Sequence[str]) -> List[str]:
    """
    Normalize a list of tags: dedupe by slug, preserve first-seen order.
    Returns canonical *labels* suitable for storing on KB/thread records.
    """
    seen: set[str] = set()
    out: List[str] = []
    for item in raw_tags:
        raw_s = str(item).strip()
        if not raw_s:
            continue
        slug, label = normalize_category_entry(raw_s)
        if slug in seen:
            continue
        seen.add(slug)
        out.append(label)
    return out


def merge_registry_entry(registry: Dict[str, str], slug: str, label: str) -> None:
    """
    Upsert slug -> label. Built-in slugs always win on label.
    For custom slugs, keep the first registered label unless empty.
    """
    if slug in BUILTIN_SLUG_TO_LABEL:
        registry[slug] = BUILTIN_SLUG_TO_LABEL[slug]
        return
    prev = registry.get(slug)
    if not prev:
        registry[slug] = label


def register_labels(registry: Dict[str, str], labels: Iterable[str]) -> None:
    for lab in labels:
        slug = slugify_category(lab)
        merge_registry_entry(registry, slug, lab)


def seed_builtin_registry(registry: Dict[str, str]) -> None:
    for slug, lab in BUILTIN_SLUG_TO_LABEL.items():
        registry[slug] = lab


def kb_matches_category_slug(kb_tags: Sequence[str], domain: str | None, category_slug: str) -> bool:
    """True if KB should appear under this category filter (tags or domain slug match)."""
    want = category_slug.strip().casefold()
    if not want or want == "all":
        return True
    dom = domain or ""
    if slugify_category(dom) == want:
        return True
    for t in kb_tags or []:
        if slugify_category(str(t)) == want:
            return True
    return False


def thread_matches_category_slug(thread_tags: Sequence[str], category_slug: str) -> bool:
    want = category_slug.strip().casefold()
    if not want or want == "all":
        return True
    for t in thread_tags or []:
        if slugify_category(str(t)) == want:
            return True
    return False


def list_categories_public(registry: Dict[str, str]) -> List[Dict[str, object]]:
    """
    Rows for GET /api/categories: built-ins first (fixed order), then other slugs by label.
    """
    seed_builtin_registry(registry)
    seen = set(registry.keys())
    rows: List[Dict[str, object]] = []
    for slug in BUILTIN_ORDER:
        if slug in registry:
            rows.append({"slug": slug, "label": registry[slug], "builtin": True})
            seen.discard(slug)
    rest: List[Tuple[str, str]] = [(s, registry[s]) for s in sorted(seen)]
    rest.sort(key=lambda x: x[1].casefold())
    for slug, label in rest:
        rows.append({"slug": slug, "label": label, "builtin": False})
    return rows
