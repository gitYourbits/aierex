import type { ChatMessage, ChatRoom, QueryOptions, QueryResponse } from "@/types";
import type { StreamProgressPayload } from "@/services/assistantProgressStream";
import { streamCoreQueryAsk } from "@/services/assistantProgressStream";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for chat.");
  }
}

export const chatService = {
  list: async (kbId?: string): Promise<ChatRoom[]> => {
    ensureBackend();
    const suffix = kbId ? `?kb_id=${encodeURIComponent(kbId)}` : "";
    return apiClient.get<ChatRoom[]>(`/chats${suffix}`);
  },
  create: async (payload: { kb_id?: string; title?: string; doc_scope?: "all" | "specific"; doc_ids?: string[] }): Promise<ChatRoom> => {
    ensureBackend();
    return apiClient.post<ChatRoom>("/chats", payload);
  },
  getById: async (chatId: string): Promise<ChatRoom> => {
    ensureBackend();
    return apiClient.get<ChatRoom>(`/chats/${chatId}`);
  },
  updateTitle: async (chatId: string, title: string): Promise<ChatRoom> => {
    ensureBackend();
    return apiClient.patch<ChatRoom>(`/chats/${chatId}`, { title });
  },
  remove: async (chatId: string): Promise<void> => {
    ensureBackend();
    await apiClient.delete(`/chats/${chatId}`);
  },
  getMessages: async (chatId: string): Promise<ChatMessage[]> => {
    ensureBackend();
    return apiClient.get<ChatMessage[]>(`/chats/${chatId}/messages`);
  },
  askInChat: async (chatId: string, query: string, options?: QueryOptions): Promise<QueryResponse> => {
    ensureBackend();
    return apiClient.post<QueryResponse>("/query/ask", {
      chat_id: chatId,
      query,
      options: options ?? {},
    });
  },
  askInChatStream: async (
    chatId: string,
    query: string,
    options: QueryOptions | undefined,
    onProgress: (e: StreamProgressPayload) => void,
  ): Promise<QueryResponse> => {
    ensureBackend();
    return streamCoreQueryAsk(
      {
        query,
        options: { ...(options ?? {}), assistant_mode: "core-rag" },
        chat_id: chatId,
      },
      onProgress,
    );
  },
};
