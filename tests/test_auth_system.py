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
                "tenant_id": "t-001",
            },
        )
        self.assertEqual(signup.status_code, 200)
        token = signup.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}", "x-tenant-id": "t-001"}

        me = client.get("/api/auth/me", headers=headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["user"]["email"], "test.user@example.com")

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
            json={"query": "testing", "tenant_id": "t-001", "options": {}},
        )
        self.assertEqual(ask.status_code, 200)


if __name__ == "__main__":
    unittest.main()

