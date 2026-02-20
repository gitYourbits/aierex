import os
import unittest

from fastapi.testclient import TestClient

from expertease.web_api import create_app


class Phase10EnterpriseTests(unittest.TestCase):
    def setUp(self) -> None:
        self._env_backup = dict(os.environ)

    def tearDown(self) -> None:
        os.environ.clear()
        os.environ.update(self._env_backup)

    def test_auth_and_tenant_isolation(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        os.environ["EXPERTEASE_API_KEYS"] = "reader-key:t-001:reader,writer-key:t-001:writer,other-key:t-002:writer"
        client = TestClient(create_app())

        denied = client.post("/api/knowledgebases", json={"name": "Denied", "tenant_id": "t-001"})
        self.assertEqual(denied.status_code, 401)

        reader_denied = client.post(
            "/api/knowledgebases",
            headers={"x-api-key": "reader-key"},
            json={"name": "Denied", "tenant_id": "t-001"},
        )
        self.assertEqual(reader_denied.status_code, 403)

        tenant_mismatch = client.post(
            "/api/knowledgebases",
            headers={"x-api-key": "other-key"},
            json={"name": "Mismatch", "tenant_id": "t-001"},
        )
        self.assertEqual(tenant_mismatch.status_code, 403)

        allowed = client.post(
            "/api/knowledgebases",
            headers={"x-api-key": "writer-key"},
            json={"name": "Allowed", "tenant_id": "t-001"},
        )
        self.assertEqual(allowed.status_code, 200)

    def test_rate_limit_enforced(self) -> None:
        os.environ["EXPERTEASE_RATE_LIMIT_PER_MIN"] = "2"
        client = TestClient(create_app())
        headers = {"x-tenant-id": "t-001"}
        self.assertEqual(client.get("/api/knowledgebases", headers=headers).status_code, 200)
        self.assertEqual(client.get("/api/knowledgebases", headers=headers).status_code, 200)
        self.assertEqual(client.get("/api/knowledgebases", headers=headers).status_code, 429)

    def test_metering_and_webhook_events_emitted(self) -> None:
        client = TestClient(create_app())
        headers = {"x-tenant-id": "t-001"}

        created = client.post(
            "/api/knowledgebases",
            headers=headers,
            json={"name": "Usage KB", "tenant_id": "t-001"},
        )
        self.assertEqual(created.status_code, 200)

        ask = client.post(
            "/api/query/ask",
            headers=headers,
            json={"query": "testing", "tenant_id": "t-001", "options": {}},
        )
        self.assertEqual(ask.status_code, 200)
        query_id = ask.json()["query_id"]

        feedback = client.post(
            "/api/query/feedback",
            headers=headers,
            json={"query_id": query_id, "score": 0.9, "correction": ""},
        )
        self.assertEqual(feedback.status_code, 200)

        usage = client.get("/api/metering/usage", headers=headers)
        self.assertEqual(usage.status_code, 200)
        usage_types = {item.get("event_type") for item in usage.json()}
        self.assertIn("kb.create", usage_types)
        self.assertIn("query.ask", usage_types)
        self.assertIn("query.feedback", usage_types)

        webhooks = client.get("/api/webhooks/events", headers=headers)
        self.assertEqual(webhooks.status_code, 200)
        webhook_types = {item.get("event_type") for item in webhooks.json()}
        self.assertIn("validation.updated", webhook_types)


if __name__ == "__main__":
    unittest.main()

