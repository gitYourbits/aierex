import os
import unittest

from fastapi.testclient import TestClient

from expertease.web_api import create_app


class TrustPersistenceCutoverTests(unittest.TestCase):
    def setUp(self) -> None:
        self._env_backup = dict(os.environ)

    def tearDown(self) -> None:
        os.environ.clear()
        os.environ.update(self._env_backup)

    def test_strict_mode_has_no_synthetic_drift_or_disputes(self) -> None:
        os.environ["EXPERTEASE_STRICT_TRUST_READS"] = "true"
        os.environ["EXPERTEASE_SEED_DEMO_DATA"] = "false"
        os.environ["EXPERTEASE_SEED_AUTH_DEMO"] = "true"
        os.environ["EXPERTEASE_TRUST_DB_PATH"] = ":memory:"
        client = TestClient(create_app())
        headers = {"x-tenant-id": "t-001"}

        drift = client.get("/api/trust/drift-alerts", headers=headers)
        disputes = client.get("/api/trust/disputes", headers=headers)

        self.assertEqual(drift.status_code, 200)
        self.assertEqual(disputes.status_code, 200)
        self.assertEqual(drift.json(), [])
        self.assertEqual(disputes.json(), [])

    def test_projected_metrics_are_persisted_and_tenant_scoped(self) -> None:
        os.environ["EXPERTEASE_STRICT_TRUST_READS"] = "true"
        os.environ["EXPERTEASE_TRUST_DB_PATH"] = ":memory:"
        client = TestClient(create_app())

        t1_headers = {"x-tenant-id": "t-001"}
        t2_headers = {"x-tenant-id": "t-002"}

        create = client.post(
            "/api/knowledgebases",
            headers=t1_headers,
            json={"name": "Scoped KB", "tenant_id": "t-001"},
        )
        self.assertEqual(create.status_code, 200)

        kpis_t1 = client.get("/api/trust/dashboard/kpis", headers=t1_headers)
        self.assertEqual(kpis_t1.status_code, 200)
        labels = {item["label"]: item["value"] for item in kpis_t1.json()}
        self.assertGreaterEqual(labels.get("Active KBs", 0), 1)

        kpis_t2 = client.get("/api/trust/dashboard/kpis", headers=t2_headers)
        self.assertEqual(kpis_t2.status_code, 200)
        labels_t2 = {item["label"]: item["value"] for item in kpis_t2.json()}
        self.assertEqual(labels_t2.get("Active KBs", 0), 0)

        app = client.app
        store = app.state.runtime.trust_store
        self.assertIsNotNone(store)
        users = store.list_rows("trust_users", "t-001")
        self.assertTrue(users)
        for row in users:
            self.assertEqual(row["tenant_id"], "t-001")
            self.assertIn("created_at", row)
            self.assertIn("updated_at", row)


if __name__ == "__main__":
    unittest.main()

