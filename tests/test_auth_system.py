import io
import os
import unittest

from fastapi.testclient import TestClient

from expertease.web_api import create_app


class AuthSystemTests(unittest.TestCase):
    def setUp(self) -> None:
        self._env_backup = dict(os.environ)

    def tearDown(self) -> None:
        os.environ.clear()
        os.environ.update(self._env_backup)

    def test_signup_login_me_logout_flow(self) -> None:
        client = TestClient(create_app())
        signup = client.post(
            "/api/auth/signup",
            json={
                "name": "Test User",
                "email": "test.user@example.com",
                "password": "secure1234",
                "role": "expert",
            },
        )
        self.assertEqual(signup.status_code, 200)
        signup_payload = signup.json()
        token = signup_payload["access_token"]
        tenant_id = signup_payload["tenant"]["tenant_id"]
        headers = {"Authorization": f"Bearer {token}", "x-tenant-id": tenant_id}
        self.assertEqual(signup_payload["user"]["role"], "author")
        self.assertEqual(signup_payload["memberships"][0]["tenant_id"], tenant_id)

        me = client.get("/api/auth/me", headers=headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["user"]["email"], "test.user@example.com")
        self.assertGreaterEqual(len(me.json().get("memberships", [])), 1)

        logout = client.post("/api/auth/logout", headers=headers)
        self.assertEqual(logout.status_code, 200)

        me_after = client.get("/api/auth/me", headers=headers)
        self.assertEqual(me_after.status_code, 401)

    def test_user_auth_and_sdk_auth_are_distinct(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        os.environ["EXPERTEASE_API_KEYS"] = "sdk-key:t-001:writer"
        client = TestClient(create_app())

        # Human login path (bearer token)
        login = client.post(
            "/api/auth/login",
            json={"email": "aisha@expertease.ai", "password": "demo12345"},
        )
        self.assertEqual(login.status_code, 200)
        bearer = {"Authorization": f"Bearer {login.json()['access_token']}", "x-tenant-id": "t-001"}

        # SDK/API-key path
        api_key_headers = {"x-api-key": "sdk-key", "x-tenant-id": "t-001"}
        kbs = client.get("/api/knowledgebases", headers=api_key_headers)
        self.assertEqual(kbs.status_code, 200)

        # Bearer also works for app/user requests
        ask = client.post(
            "/api/query/ask",
            headers=bearer,
            json={"query": "testing", "options": {}},
        )
        self.assertEqual(ask.status_code, 200)

    def test_switch_tenant_membership_flow(self) -> None:
        client = TestClient(create_app())
        signup = client.post(
            "/api/auth/signup",
            json={"name": "Switch User", "email": "switch.user@example.com", "password": "secure1234"},
        )
        self.assertEqual(signup.status_code, 200)
        payload = signup.json()
        token = payload["access_token"]
        initial_tenant = payload["tenant"]["tenant_id"]
        headers = {"Authorization": f"Bearer {token}", "x-tenant-id": initial_tenant}

        workspace = client.post(
            "/api/auth/workspaces",
            headers=headers,
            json={"name": "Second Workspace", "role": "member"},
        )
        self.assertEqual(workspace.status_code, 200)
        second_tenant = workspace.json()["tenant"]["tenant_id"]

        switched = client.post(
            "/api/auth/switch-tenant",
            headers=headers,
            json={"tenant_id": second_tenant},
        )
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(switched.json()["tenant"]["tenant_id"], second_tenant)

    def test_reader_can_discover_public_cross_tenant_kbs(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        os.environ["EXPERTEASE_API_KEYS"] = "sdk-key:t-001:writer"
        client = TestClient(create_app())

        # Seed an externally-owned KB that should remain discoverable.
        created = client.post(
            "/api/knowledgebases",
            headers={"x-api-key": "sdk-key", "x-tenant-id": "t-001"},
            json={
                "name": "Public Discovery Contract KB",
                "description": "Cross-tenant discoverability verification",
                "domain": "Testing",
                "tags": ["discoverability"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(created.status_code, 200)
        external_kb_id = created.json()["kb_id"]

        signup = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "reader.user@example.com", "password": "secure1234", "role": "member"},
        )
        self.assertEqual(signup.status_code, 200)
        payload = signup.json()
        tenant_id = payload["tenant"]["tenant_id"]
        headers = {"Authorization": f"Bearer {payload['access_token']}", "x-tenant-id": tenant_id}

        listed = client.get("/api/knowledgebases", headers=headers)
        self.assertEqual(listed.status_code, 200)
        kb_ids = {row["kb_id"] for row in listed.json()}
        self.assertIn(external_kb_id, kb_ids)

        details = client.get(f"/api/knowledgebases/{external_kb_id}", headers=headers)
        self.assertEqual(details.status_code, 200)

        search = client.get("/api/search/knowledge", params={"q": "Public Discovery Contract"}, headers=headers)
        self.assertEqual(search.status_code, 200)
        search_rows = search.json()
        self.assertTrue(any(row.get("entity_type") == "knowledgebase" and row.get("id") == external_kb_id for row in search_rows))

    def test_reader_can_query_and_chat_on_public_cross_tenant_kb(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        os.environ["EXPERTEASE_API_KEYS"] = "sdk-key:t-001:writer"
        client = TestClient(create_app())

        created = client.post(
            "/api/knowledgebases",
            headers={"x-api-key": "sdk-key", "x-tenant-id": "t-001"},
            json={
                "name": "Public Query Contract KB",
                "description": "Public query behavior",
                "domain": "Testing",
                "tags": ["queryability"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(created.status_code, 200)
        external_kb_id = created.json()["kb_id"]
        upload = client.post(
            f"/api/knowledgebases/{external_kb_id}/documents",
            headers={"x-api-key": "sdk-key", "x-tenant-id": "t-001"},
            files={"file": ("public-query.txt", io.BytesIO(b"Public readers may query published knowledge."), "text/plain")},
        )
        self.assertEqual(upload.status_code, 200)

        signup = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "public.reader@example.com", "password": "secure1234", "role": "member"},
        )
        self.assertEqual(signup.status_code, 200)
        payload = signup.json()
        tenant_id = payload["tenant"]["tenant_id"]
        headers = {"Authorization": f"Bearer {payload['access_token']}", "x-tenant-id": tenant_id}

        ask = client.post(
            "/api/query/ask",
            headers=headers,
            json={"query": "public readers queryability", "options": {"scope_kb_ids": [external_kb_id]}},
        )
        self.assertEqual(ask.status_code, 200)
        self.assertIn(external_kb_id, ask.json()["metadata"]["kb_ids"])

        chat = client.post(
            "/api/chats",
            headers=headers,
            json={"kb_id": external_kb_id, "title": "Public KB Chat"},
        )
        self.assertEqual(chat.status_code, 200)
        self.assertEqual(chat.json()["kb_id"], external_kb_id)

        ingestion = client.get(f"/api/knowledgebases/{external_kb_id}/ingestion", headers=headers)
        self.assertEqual(ingestion.status_code, 403)

    def test_private_kb_blocks_cross_tenant_read_and_query(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        os.environ["EXPERTEASE_API_KEYS"] = "sdk-key:t-001:writer"
        app = create_app()
        client = TestClient(app)

        created = client.post(
            "/api/knowledgebases",
            headers={"x-api-key": "sdk-key", "x-tenant-id": "t-001"},
            json={
                "name": "Private KB",
                "description": "Private visibility contract",
                "domain": "Testing",
                "tags": ["private"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(created.status_code, 200)
        private_kb_id = created.json()["kb_id"]
        app.state.runtime.kb_records[private_kb_id]["is_public"] = False

        signup = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "private.reader@example.com", "password": "secure1234", "role": "member"},
        )
        payload = signup.json()
        tenant_id = payload["tenant"]["tenant_id"]
        headers = {"Authorization": f"Bearer {payload['access_token']}", "x-tenant-id": tenant_id}

        details = client.get(f"/api/knowledgebases/{private_kb_id}", headers=headers)
        self.assertEqual(details.status_code, 403)

        ask = client.post(
            "/api/query/ask",
            headers=headers,
            json={"query": "can i access this", "options": {"scope_kb_ids": [private_kb_id]}},
        )
        self.assertEqual(ask.status_code, 403)

    def test_public_threads_allow_cross_tenant_participation_but_not_owner_controls(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        os.environ["EXPERTEASE_API_KEYS"] = "sdk-key:t-001:writer"
        client = TestClient(create_app())

        author_login = client.post(
            "/api/auth/login",
            json={"email": "aisha@expertease.ai", "password": "demo12345"},
        )
        self.assertEqual(author_login.status_code, 200)
        author_headers = {"Authorization": f"Bearer {author_login.json()['access_token']}", "x-tenant-id": "t-001"}

        created = client.post(
            "/api/knowledgebases",
            headers=author_headers,
            json={
                "name": "Public Thread KB",
                "description": "Public thread behavior",
                "domain": "Testing",
                "tags": ["threads"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(created.status_code, 200)
        kb_id = created.json()["kb_id"]

        thread = client.post(
            "/api/threads",
            headers=author_headers,
            json={"title": "Public thread", "kb_ids": [kb_id], "atom_ids": [], "tags": ["public-thread"]},
        )
        self.assertEqual(thread.status_code, 200)
        thread_id = thread.json()["thread_id"]

        signup = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "thread.reader@example.com", "password": "secure1234", "role": "member"},
        )
        payload = signup.json()
        headers = {"Authorization": f"Bearer {payload['access_token']}", "x-tenant-id": payload["tenant"]["tenant_id"]}

        listed = client.get("/api/feed/threads", headers=headers)
        self.assertEqual(listed.status_code, 200)
        self.assertTrue(any(item["thread_id"] == thread_id for item in listed.json()))

        posted = client.post(
            f"/api/threads/{thread_id}/messages",
            headers=headers,
            json={"content": "Reader participation is allowed."},
        )
        self.assertEqual(posted.status_code, 200)

        resolved = client.post(
            f"/api/threads/{thread_id}/resolve",
            headers=headers,
            json={"note": "Reader should not be able to resolve."},
        )
        self.assertEqual(resolved.status_code, 403)

    def test_subscription_marks_reader_feed_and_listing(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        client = TestClient(create_app())

        signup = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "subscriber.reader@example.com", "password": "secure1234", "role": "member"},
        )
        payload = signup.json()
        headers = {"Authorization": f"Bearer {payload['access_token']}", "x-tenant-id": payload["tenant"]["tenant_id"]}

        subscribed = client.post("/api/subscriptions/t-001", headers=headers)
        self.assertEqual(subscribed.status_code, 200)

        subscriptions = client.get("/api/subscriptions", headers=headers)
        self.assertEqual(subscriptions.status_code, 200)
        self.assertTrue(any(item["tenant_id"] == "t-001" for item in subscriptions.json()))

        feed = client.get("/api/feed/knowledgebases", headers=headers)
        self.assertEqual(feed.status_code, 200)
        self.assertTrue(any(item.get("tenant_id") == "t-001" and item.get("is_subscribed") for item in feed.json()))

    def test_reader_guide_and_dashboard_activity_are_navigable(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        client = TestClient(create_app())

        signup = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "guide.reader@example.com", "password": "secure1234", "role": "member"},
        )
        payload = signup.json()
        headers = {"Authorization": f"Bearer {payload['access_token']}", "x-tenant-id": payload["tenant"]["tenant_id"]}

        guide = client.post(
            "/api/assistant/reader/ask",
            headers=headers,
            json={"query": "What should I explore next on the platform?"},
        )
        self.assertEqual(guide.status_code, 200)
        self.assertEqual(guide.json()["assistant_mode"], "reader-guide")
        ans = guide.json()["answer"].lower()
        self.assertTrue("expertease" in ans or "platform" in ans or "kb" in ans, msg=ans[:200])

        chat = client.post(
            "/api/chats",
            headers=headers,
            json={"kb_id": "kb-001", "title": "Guide-linked KB chat"},
        )
        self.assertEqual(chat.status_code, 200)

        activity = client.get("/api/trust/dashboard/activity", headers=headers)
        self.assertEqual(activity.status_code, 200)
        self.assertTrue(any(item.get("metadata", {}).get("path") for item in activity.json()))

    def test_query_followups_and_thread_helper_use_human_readable_context(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        client = TestClient(create_app())

        login = client.post(
            "/api/auth/login",
            json={"email": "aisha@expertease.ai", "password": "demo12345"},
        )
        headers = {"Authorization": f"Bearer {login.json()['access_token']}", "x-tenant-id": "t-001"}

        chat = client.post(
            "/api/chats",
            headers=headers,
            json={"kb_id": "kb-001", "title": "Follow-up chat"},
        )
        self.assertEqual(chat.status_code, 200)
        chat_id = chat.json()["chat_id"]

        first = client.post(
            "/api/query/ask",
            headers=headers,
            json={"chat_id": chat_id, "query": "What does the first KB document say?", "options": {"scope_kb_ids": ["kb-001"]}},
        )
        self.assertEqual(first.status_code, 200)
        self.assertTrue(all("d-kb-001-1" not in citation["source_title"] for citation in first.json()["citations"]))

        follow_up = client.post(
            "/api/query/ask",
            headers=headers,
            json={"chat_id": chat_id, "query": "Can you expand on that?", "options": {"scope_kb_ids": ["kb-001"]}},
        )
        self.assertEqual(follow_up.status_code, 200)
        self.assertGreaterEqual(follow_up.json()["metadata"].get("llm_context_recent_turns", 0), 1)

        thread = client.post(
            "/api/threads",
            headers=headers,
            json={"title": "Thread helper", "kb_ids": ["kb-001"], "atom_ids": [], "tags": ["helper"], "referenced_doc_ids": ["d-kb-001-1"]},
        )
        self.assertEqual(thread.status_code, 200)
        thread_id = thread.json()["thread_id"]

        msg = client.post(
            f"/api/threads/{thread_id}/messages",
            headers=headers,
            json={"content": "@xpert summarize the context"},
        )
        self.assertEqual(msg.status_code, 200)

        messages = client.get(f"/api/threads/{thread_id}/messages", headers=headers)
        self.assertEqual(messages.status_code, 200)
        assistant_messages = [item for item in messages.json() if item.get("author_id") == "assistant-xpert"]
        self.assertTrue(assistant_messages)
        self.assertIn("Clinical Oncology Research 2024", assistant_messages[-1]["content"])

    def test_author_assistant_activity_and_trust_scope_to_owned_work(self) -> None:
        os.environ["EXPERTEASE_REQUIRE_AUTH"] = "true"
        app = create_app()
        client = TestClient(app)

        login = client.post(
            "/api/auth/login",
            json={"email": "marcus@expertease.ai", "password": "demo12345"},
        )
        self.assertEqual(login.status_code, 200)
        headers = {"Authorization": f"Bearer {login.json()['access_token']}", "x-tenant-id": "t-001"}

        created = client.post(
            "/api/knowledgebases",
            headers=headers,
            json={
                "name": "Marcus Owned KB",
                "description": "Author-owned trust scope verification",
                "domain": "Finance",
                "tags": ["owned"],
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(created.status_code, 200)
        kb_id = created.json()["kb_id"]

        uploaded = client.post(
            f"/api/knowledgebases/{kb_id}/documents",
            headers=headers,
            files={"file": ("marcus-owned.txt", io.BytesIO(b"Author owned document"), "text/plain")},
        )
        self.assertEqual(uploaded.status_code, 200)

        thread = client.post(
            "/api/threads",
            headers=headers,
            json={"title": "Marcus discussion", "kb_ids": [kb_id], "atom_ids": [], "tags": ["owned-thread"]},
        )
        self.assertEqual(thread.status_code, 200)
        thread_id = thread.json()["thread_id"]

        reader = client.post(
            "/api/auth/signup",
            json={"name": "Reader User", "email": "owned.scope.reader@example.com", "password": "secure1234", "role": "member"},
        )
        self.assertEqual(reader.status_code, 200)
        reader_payload = reader.json()
        reader_headers = {
            "Authorization": f"Bearer {reader_payload['access_token']}",
            "x-tenant-id": reader_payload["tenant"]["tenant_id"],
        }
        reply = client.post(
            f"/api/threads/{thread_id}/messages",
            headers=reader_headers,
            json={"content": "Reader reply on owned work."},
        )
        self.assertEqual(reply.status_code, 200)

        guide = client.post(
            "/api/assistant/author/ask",
            headers=headers,
            json={"query": "What needs my attention?"},
        )
        self.assertEqual(guide.status_code, 200)
        self.assertEqual(guide.json()["assistant_mode"], "author-guide")
        self.assertIn("author assistant", guide.json()["answer"].lower())

        activity = client.get("/api/trust/dashboard/activity", headers=headers)
        self.assertEqual(activity.status_code, 200)
        activity_rows = activity.json()
        self.assertTrue(any(str(item.get("metadata", {}).get("path", "")).startswith("/author/") for item in activity_rows))
        self.assertTrue(any("Marcus Owned KB" in item.get("description", "") or "owned work" in item.get("description", "") for item in activity_rows))

        trust_kbs = client.get("/api/trust/kbs", headers=headers)
        self.assertEqual(trust_kbs.status_code, 200)
        kb_rows = trust_kbs.json()
        self.assertEqual(len(kb_rows), 1)
        self.assertEqual(kb_rows[0]["kb_id"], kb_id)
        self.assertGreaterEqual(kb_rows[0]["trust_score"], 50)


if __name__ == "__main__":
    unittest.main()

