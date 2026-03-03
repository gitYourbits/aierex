import unittest

from fastapi.testclient import TestClient

from expertease.web_api import create_app


class ChatPersistenceTests(unittest.TestCase):
    def test_chat_room_turns_persist_and_link_to_thread(self) -> None:
        client = TestClient(create_app())

        signup = client.post(
            "/api/auth/signup",
                    json={"name": "Chat User", "email": "chat.user@example.com", "password": "secure1234", "role": "author"},
        )
        self.assertEqual(signup.status_code, 200)
        token = signup.json()["access_token"]
        tenant_id = signup.json()["tenant"]["tenant_id"]
        headers = {"Authorization": f"Bearer {token}", "x-tenant-id": tenant_id}

        kb = client.post(
            "/api/knowledgebases",
            headers=headers,
            json={"name": "AI KB", "description": "AI docs", "domain": "AI", "tags": ["ai"]},
        ).json()
        kb_id = kb["kb_id"]

        upload = client.post(
            f"/api/knowledgebases/{kb_id}/documents",
            headers=headers,
            files={"file": ("notes.txt", b"Transformers are useful for sequence modeling.")},
        )
        self.assertEqual(upload.status_code, 200)
        self.assertEqual(upload.json()["status"], "indexed")

        chat = client.post("/api/chats", headers=headers, json={"kb_id": kb_id, "title": "AI discussion"})
        self.assertEqual(chat.status_code, 200)
        chat_id = chat.json()["chat_id"]

        ask = client.post(
            "/api/query/ask",
            headers=headers,
            json={"query": "What are transformers?", "chat_id": chat_id, "options": {"scope_kb_ids": [kb_id]}},
        )
        self.assertEqual(ask.status_code, 200)

        messages = client.get(f"/api/chats/{chat_id}/messages", headers=headers)
        self.assertEqual(messages.status_code, 200)
        items = messages.json()
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["role"], "user")
        self.assertEqual(items[1]["role"], "assistant")

        thread = client.post(
            "/api/threads",
            headers=headers,
            json={
                "title": "Discuss transformer claim",
                "kb_ids": [kb_id],
                "chat_id": chat_id,
                "chat_message_id": items[1]["message_id"],
                "tags": ["chat-derived"],
            },
        )
        self.assertEqual(thread.status_code, 200)
        refs = thread.json()["metadata"]["references"]
        self.assertEqual(refs["chat_id"], chat_id)
        self.assertEqual(refs["chat_message_id"], items[1]["message_id"])

        deleted = client.delete(f"/api/chats/{chat_id}", headers=headers)
        self.assertEqual(deleted.status_code, 200)
        missing = client.get(f"/api/chats/{chat_id}", headers=headers)
        self.assertEqual(missing.status_code, 404)


if __name__ == "__main__":
    unittest.main()
