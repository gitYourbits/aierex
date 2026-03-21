"""Unit tests for deterministic KB trust + author reputation engine."""

import unittest

from expertease.trust_reputation_engine import (
    auth_viewer_key,
    compute_kb_trust_unit,
    fp_key_from_client_fingerprint,
    tier_from_trust_unit,
)


class TrustReputationEngineTests(unittest.TestCase):
    def test_default_neutral(self) -> None:
        t = compute_kb_trust_unit(
            upvotes=0,
            downvotes=0,
            likes=0,
            unique_views=0,
            author_total_unique_views=0,
        )
        self.assertAlmostEqual(t, 0.5, places=5)

    def test_single_kb_full_views(self) -> None:
        t = compute_kb_trust_unit(
            upvotes=0,
            downvotes=0,
            likes=0,
            unique_views=100,
            author_total_unique_views=100,
        )
        self.assertAlmostEqual(t, 0.75, places=5)

    def test_engagement_positive(self) -> None:
        t = compute_kb_trust_unit(
            upvotes=10,
            downvotes=0,
            likes=10,
            unique_views=20,
            author_total_unique_views=20,
        )
        self.assertGreater(t, 0.75)

    def test_downvotes_pull_down(self) -> None:
        # Low view share + negative engagement drives trust below neutral.
        t = compute_kb_trust_unit(
            upvotes=0,
            downvotes=10,
            likes=0,
            unique_views=10,
            author_total_unique_views=100,
        )
        self.assertLess(t, 0.5)

    def test_tiers(self) -> None:
        self.assertEqual(tier_from_trust_unit(0.9), "verified")
        self.assertEqual(tier_from_trust_unit(0.7), "trusted")
        self.assertEqual(tier_from_trust_unit(0.4), "provisional")
        self.assertEqual(tier_from_trust_unit(0.2), "contested")

    def test_fp_key_never_equals_auth_key_for_same_user_id_string(self) -> None:
        """Client cannot forge uid: by sending user id as fingerprint; fp: is always hashed namespace."""
        uid = "u-7a3f2b1c"
        auth_k = auth_viewer_key(uid)
        fp_k = fp_key_from_client_fingerprint("x" * 8 + uid)
        self.assertTrue(auth_k.startswith("uid:"))
        self.assertTrue(fp_k.startswith("fp:"))
        self.assertNotEqual(auth_k, fp_k)

    def test_fp_key_deterministic(self) -> None:
        fp_k = fp_key_from_client_fingerprint("my-browser-secret-1")
        self.assertEqual(fp_k, fp_key_from_client_fingerprint("my-browser-secret-1"))


if __name__ == "__main__":
    unittest.main()
