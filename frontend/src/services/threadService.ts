import type { Thread, ThreadMessage } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for this action.");
  }
}

export const threadService = {
  list: async (): Promise<Thread[]> => {
    ensureBackend();
    return apiClient.get<Thread[]>("/threads");
  },
  getById: async (thread_id: string): Promise<Thread | undefined> => {
    ensureBackend();
    return apiClient.get<Thread>(`/threads/${thread_id}`);
  },
  getMessages: async (thread_id: string): Promise<ThreadMessage[]> => {
    ensureBackend();
    return apiClient.get<ThreadMessage[]>(`/threads/${thread_id}/messages`);
  },
  createThread: async (
    data: Partial<Thread> & {
      discussion_source?: "community" | "idea_post";
      content?: string;
      /** Stored as thread metadata reference for full desk-chat context on the thread page. */
      assistant_context?: string;
    },
  ): Promise<Thread> => {
    ensureBackend();
    const ac =
      (data.assistant_context ?? "").trim() ||
      (data.metadata?.references?.assistant_context ?? "").trim() ||
      undefined;
    return apiClient.post<Thread>("/threads", {
      title: data.title ?? "New Thread",
      kb_ids: data.kb_ids ?? [],
      atom_ids: data.atom_ids ?? [],
      tags: data.tags ?? [],
      discussion_source: data.discussion_source ?? "community",
      content: data.content,
      kb_author_id: data.metadata?.references?.kb_author_id,
      chat_id: data.metadata?.references?.chat_id,
      chat_message_id: data.metadata?.references?.chat_message_id,
      referenced_doc_ids: data.metadata?.references?.referenced_doc_ids ?? [],
      reference_note: data.metadata?.references?.reference_note,
      assistant_context: ac,
    });
  },
  resolveThread: async (thread_id: string, note: string): Promise<Thread> => {
    ensureBackend();
    return apiClient.post<Thread>(`/threads/${thread_id}/resolve`, { note });
  },
  postMessage: async (thread_id: string, content: string): Promise<ThreadMessage> => {
    ensureBackend();
    return apiClient.post<ThreadMessage>(`/threads/${thread_id}/messages`, {
      content,
    });
  },
};
