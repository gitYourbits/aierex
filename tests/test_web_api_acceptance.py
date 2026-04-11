import io
import json
import os
import unittest

from fastapi.testclient import TestClient

from expertease.web_api import create_app


class WebApiAcceptanceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(create_app())

    def test_end_to_end_ui_journey_contracts(self) -> None:
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json().get("status"), "ok")

        create_kb = self.client.post(
            "/api/knowledgebases",
            json={
                "name": "Acceptance KB",
                "description": "UI acceptance flow KB",
                "domain": "QA",
                "tags": ["acceptance"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(create_kb.status_code, 200)
        kb_payload = create_kb.json()
        kb_id = kb_payload["kb_id"]
        kb_tenant = kb_payload.get("tenant_id") or "t-001"

        upload = self.client.post(
            f"/api/knowledgebases/{kb_id}/documents",
            headers={"x-tenant-id": kb_tenant},
            files={"file": ("acceptance.txt", io.BytesIO(b"Testing helps quality and speed."), "text/plain")},
        )
        self.assertEqual(upload.status_code, 200)
        self.assertEqual(upload.json().get("kb_id"), kb_id)

        ask = self.client.post(
            "/api/query/ask",
            json={
                "query": "testing guidance",
                "tenant_id": "t-001",
                "options": {"step_by_step": True, "opposing_views": True},
            },
        )
        self.assertEqual(ask.status_code, 200)
        ask_payload = ask.json()
        self.assertIn("query_id", ask_payload)
        self.assertIn("action", ask_payload)
        self.assertIn("metadata", ask_payload)

        feedback = self.client.post(
            "/api/query/feedback",
            json={"query_id": ask_payload["query_id"], "score": 0.8, "correction": ""},
        )
        self.assertEqual(feedback.status_code, 200)
        self.assertEqual(feedback.json().get("status"), "ok")

        create_thread = self.client.post(
            "/api/threads",
            json={"title": "Acceptance discussion", "kb_ids": [kb_id], "atom_ids": [], "tags": ["acceptance"]},
        )
        self.assertEqual(create_thread.status_code, 200)
        thread_id = create_thread.json()["thread_id"]

        post_msg = self.client.post(
            f"/api/threads/{thread_id}/messages",
            json={"content": "Looks good, but please verify sources."},
        )
        self.assertEqual(post_msg.status_code, 200)
        self.assertEqual(post_msg.json().get("thread_id"), thread_id)

        resolve = self.client.post(f"/api/threads/{thread_id}/resolve", json={"note": "Resolved in acceptance run."})
        self.assertEqual(resolve.status_code, 200)
        self.assertEqual(resolve.json().get("status"), "resolved")

    def test_trust_and_admin_dashboards_contracts(self) -> None:
        for path in [
            "/api/trust/authors",
            "/api/trust/kbs",
            "/api/trust/users",
            "/api/trust/drift-alerts",
            "/api/trust/disputes",
            "/api/trust/audit-log",
            "/api/trust/dashboard/kpis",
            "/api/trust/dashboard/activity",
        ]:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, msg=f"endpoint failed: {path}")

    def test_pageindex_hybrid_query_contract(self) -> None:
        previous = os.environ.get("EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE")
        os.environ["EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE"] = "hybrid"
        try:
            client = TestClient(create_app())
            create_kb = client.post(
                "/api/knowledgebases",
                json={
                    "name": "Hybrid Contract KB",
                    "description": "PageIndex hybrid retrieval contract",
                    "domain": "QA",
                    "tags": ["hybrid"],
                    "tenant_id": "t-001",
                },
            )
            self.assertEqual(create_kb.status_code, 200)
            kb_payload = create_kb.json()
            kb_id = kb_payload["kb_id"]
            kb_tenant = kb_payload.get("tenant_id") or "t-001"

            upload = client.post(
                f"/api/knowledgebases/{kb_id}/documents",
                headers={"x-tenant-id": kb_tenant},
                files={
                    "file": (
                        "hybrid.txt",
                        io.BytesIO(
                            b"Risk register controls must be reviewed weekly.\n\nEscalation policy requires incident owner acknowledgement."
                        ),
                        "text/plain",
                    )
                },
            )
            self.assertEqual(upload.status_code, 200)
            self.assertIn("pageindex", upload.json())
            self.assertEqual(upload.json().get("extraction_status"), "ok")
            self.assertGreater(upload.json().get("extracted_char_count", 0), 0)

            ask = client.post(
                "/api/query/ask",
                json={
                    "query": "what does the escalation policy require",
                    "tenant_id": "t-001",
                    "options": {"assistant_mode": "core-rag"},
                },
            )
            self.assertEqual(ask.status_code, 200)
            payload = ask.json()
            metadata = payload.get("metadata", {})
            self.assertIn("retrieval_mode", metadata)
            self.assertIn("pageindex_selected_docs", metadata)
            self.assertIn("pageindex_selected_sections", metadata)
            self.assertIn("pageindex_debug", metadata)
            self.assertIn("reason", metadata.get("pageindex_debug", {}))
        finally:
            if previous is None:
                os.environ.pop("EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE", None)
            else:
                os.environ["EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE"] = previous

    def test_core_ask_stream_ends_with_result_payload(self) -> None:
        client = TestClient(create_app())
        create_kb = client.post(
            "/api/knowledgebases",
            json={
                "name": "Stream KB",
                "description": "SSE contract",
                "domain": "QA",
                "tags": ["stream"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(create_kb.status_code, 200)
        kb_id = create_kb.json()["kb_id"]
        kb_tenant = create_kb.json().get("tenant_id") or "t-001"
        upload = client.post(
            f"/api/knowledgebases/{kb_id}/documents",
            headers={"x-tenant-id": kb_tenant},
            files={"file": ("s.txt", io.BytesIO(b"Alpha beta gamma stream test."), "text/plain")},
        )
        self.assertEqual(upload.status_code, 200)
        stream = client.post(
            "/api/query/ask/stream",
            json={
                "query": "what is alpha",
                "tenant_id": "t-001",
                "options": {"assistant_mode": "core-rag", "scope_kb_ids": [kb_id]},
            },
        )
        self.assertEqual(stream.status_code, 200)
        self.assertIn("text/event-stream", stream.headers.get("content-type", ""))
        data_lines = [ln for ln in stream.text.splitlines() if ln.startswith("data:")]
        self.assertGreaterEqual(len(data_lines), 1)
        last = json.loads(data_lines[-1][5:].strip())
        self.assertEqual(last.get("type"), "result")
        payload = last.get("payload") or {}
        self.assertIn("query_id", payload)
        self.assertIn("answer", payload)


if __name__ == "__main__":
    unittest.main()

