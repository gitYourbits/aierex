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


if __name__ == "__main__":
    unittest.main()

