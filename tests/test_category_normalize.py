"""Tests for category slug normalization and deduplication."""

from expertease.category_normalize import (
    BUILTIN_SLUG_TO_LABEL,
    normalize_tag_list,
    normalize_category_entry,
    slugify_category,
    kb_matches_category_slug,
)


def test_slugify_case_and_hash() -> None:
    assert slugify_category("Career") == slugify_category("#CAREER")
    assert slugify_category("  Health  ") == "health"


def test_builtin_label_wins() -> None:
    slug, label = normalize_category_entry("money")
    assert slug == "money"
    assert label == BUILTIN_SLUG_TO_LABEL["money"]


def test_normalize_tag_list_dedupes() -> None:
    assert normalize_tag_list(["Career", "#career", "CAREER"]) == ["Career"]


def test_kb_matches_domain_and_tags() -> None:
    assert kb_matches_category_slug(["Education"], "Finance / Risk", "education") is True
    assert kb_matches_category_slug([], "BioMed / Oncology", "biomed-oncology") is True
    assert kb_matches_category_slug(["Tech"], None, "health") is False
