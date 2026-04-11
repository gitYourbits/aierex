"""Unit tests for citation-grouped synthesis text and citation_retrieval metadata builders."""

from __future__ import annotations

import unittest

from expertease.web_api import (
    _build_citation_retrieval_scoped,
    _build_synthesis_citation_excerpt_block,
)


class _MiniRuntime:
    """Minimal duck-typed object for _humanize_source_label / retrieval helpers."""

    kb_records: dict = {"kb-a": {"name": "KB A"}}
    documents: dict = {}


class CitationRetrievalHelpersTests(unittest.TestCase):
    def test_synthesis_excerpt_block_groups_claims_under_stable_citation_ids(self) -> None:
        state = _MiniRuntime()
        # Use `;` between kb and doc tokens so `_parse_kb_doc_from_source` does not over-capture kb_id.
        block = _build_synthesis_citation_excerpt_block(
            state,
            raw_citation_sources=["kb:kb-a;doc:d1"],
            evidence_items=[
                {"source_ref": "kb:kb-a;doc:d1", "claim": "First claim."},
                {"source_ref": "kb:kb-a;doc:d1", "claim": "Second claim."},
            ],
        )
        self.assertIn("Citation id `[c-1]`", block)
        self.assertIn("First claim.", block)
        self.assertIn("Second claim.", block)

    def test_citation_retrieval_scoped_matches_evidence_and_resolves_doc_path(self) -> None:
        state = _MiniRuntime()
        out = _build_citation_retrieval_scoped(
            state,
            raw_citation_sources=["kb:kb-a;doc:d1"],
            evidence_items=[
                {
                    "source_ref": "kb:kb-a;doc:d1",
                    "claim": "Grounding text.",
                    "evidence_id": "e1",
                }
            ],
            kb_ids=["kb-a"],
        )
        self.assertEqual(out["version"], 1)
        detail = out["by_citation_id"]["c-1"]
        self.assertEqual(detail["citation_index"], 1)
        self.assertEqual(detail["kb_id"], "kb-a")
        self.assertEqual(detail["doc_id"], "d1")
        self.assertEqual(detail["chunk_count"], 1)
        self.assertEqual(len(detail["chunks"]), 1)
        self.assertEqual(detail["chunks"][0]["text"], "Grounding text.")
        path = str(detail.get("document_detail_path") or "")
        self.assertTrue(path.endswith("/knowledgebases/kb-a/documents/d1"))


if __name__ == "__main__":
    unittest.main()
