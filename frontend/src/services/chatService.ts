import { AUTH_TOKEN_KEY, TENANT_KEY } from "@/lib/storageKeys";
import type { ChatMessage, ChatRoom, QueryOptions, QueryResponse } from "@/types";
import type { StreamDeltaCallbacks, StreamProgressPayload } from "@/services/assistantProgressStream";
import { StreamHttpError, streamCoreQueryAsk } from "@/services/assistantProgressStream";
import { apiClient } from "./apiClient";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

/**
 * Authenticated POST that honours an ``AbortSignal``. Used by the streaming
 * fallback path where we need cancellation parity with the streaming
 * request — the shared ``apiClient.post`` does not (yet) take a signal and
 * we deliberately avoid widening that helper just for one call site.
 */
async function postJsonWithSignal<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  const tenantId = localStorage.getItem(TENANT_KEY);
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    let message = `API ${res.status}: ${res.statusText}`;
    try {
      const payload = (await res.json()) as { detail?: string };
      if (payload?.detail) {
        message = typeof payload.detail === "string" ? payload.detail : JSON.stringify(payload.detail);
      }
    } catch {
      // non-JSON body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

/**
 * Reason the streaming attempt failed and was salvaged by the non-streaming
 * fallback. Surfaced via {@link StreamFallbackCallback} so the UI can display
 * a brief "retrying without live streaming" indicator.
 *
 * - ``http_5xx``: server returned 5xx before the SSE stream began.
 * - ``network``: ``fetch`` itself rejected (DNS, TLS, offline, dropped before
 *   first byte) — the request never reached a meaningful server-side state.
 * - ``stream_ended_early``: the SSE stream opened but closed before any
 *   ``result`` event AND before any ``delta`` arrived. Pipeline almost
 *   certainly hasn't persisted yet, so re-running is safe.
 */
export type StreamFallbackReason = "http_5xx" | "network" | "stream_ended_early";

export type StreamFallbackInfo = {
  reason: StreamFallbackReason;
  message: string;
};

export type StreamFallbackCallback = (info: StreamFallbackInfo) => void;

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof Error && err.name === "AbortError") return true;
  return false;
}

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
  /**
   * Send a chat message with progress streaming. Pass ``deltaCallbacks`` to
   * additionally receive incremental synthesizer text for token-level UI
   * rendering. The promise still resolves with the full ``QueryResponse``
   * (citations, evidence, metadata) when the server emits the final ``result``
   * event — deltas are an in-flight UX feature, not a substitute for the
   * authoritative payload.
   *
   * Pass ``signal`` to cancel an in-flight stream cleanly (e.g. on unmount or
   * navigation away). The fetch and the SSE reader will both abort, the
   * promise rejects with an ``AbortError``, and no further deltas/result
   * events will be delivered.
   *
   * Transparent transport fallback:
   * If the streaming attempt fails for a transient transport-level reason
   * (5xx response, network error, or the stream ending without any delta
   * **or** result event), this method automatically retries the request once
   * via the non-streaming ``/query/ask`` endpoint and resolves with that
   * payload. ``onFallback`` (when provided) is invoked exactly once just
   * before the fallback request is dispatched, so the UI can clear any
   * partial draft state and show a brief "retrying" indicator.
   *
   * The fallback intentionally does **not** fire when:
   * - the caller's ``signal`` was aborted (intentional cancellation),
   * - the server returned a 4xx (client bug — re-running won't help),
   * - any ``delta`` was already forwarded for this attempt. Once the server
   *   started streaming text, the synthesis pipeline is in flight and may
   *   persist the turn server-side even if the client lost the connection.
   *   Re-running would double-charge the user and risk a duplicate persisted
   *   assistant message in the chat. In that case the original error
   *   propagates and the caller (typically a ``load("refresh")``) will pick
   *   up whatever the server actually committed.
   */
  askInChatStream: async (
    chatId: string,
    query: string,
    options: QueryOptions | undefined,
    onProgress: (e: StreamProgressPayload) => void,
    deltaCallbacks?: StreamDeltaCallbacks,
    signal?: AbortSignal,
    onFallback?: StreamFallbackCallback,
  ): Promise<QueryResponse> => {
    ensureBackend();
    let receivedAnyDelta = false;
    const wrappedDeltaCallbacks: StreamDeltaCallbacks | undefined = deltaCallbacks
      ? {
          onDelta: deltaCallbacks.onDelta
            ? (text: string) => {
                receivedAnyDelta = true;
                deltaCallbacks.onDelta?.(text);
              }
            : undefined,
          onDeltaReset: deltaCallbacks.onDeltaReset,
        }
      : undefined;

    const mergedOptions: QueryOptions = { ...(options ?? {}), assistant_mode: "core-rag" };

    try {
      return await streamCoreQueryAsk(
        {
          query,
          options: mergedOptions,
          chat_id: chatId,
        },
        onProgress,
        wrappedDeltaCallbacks,
        signal,
      );
    } catch (err) {
      if (isAbortError(err)) throw err;
      if (signal?.aborted) throw err;

      // 4xx is a client error — payload, auth, rate-limit. Re-running
      // non-streamed will return the same status. Don't waste a request.
      if (err instanceof StreamHttpError && err.status >= 400 && err.status < 500) {
        throw err;
      }

      // Once any delta was forwarded, the server-side pipeline has started
      // synthesising and will (likely) finish + persist on its own even if
      // the SSE delivery dropped. Falling back here would re-run the whole
      // pipeline → duplicate persisted assistant message + double OpenAI
      // spend. Surface the error; the caller's post-send refresh will pick
      // up whatever was actually committed.
      if (receivedAnyDelta) throw err;

      const reason: StreamFallbackReason =
        err instanceof StreamHttpError
          ? "http_5xx"
          : err instanceof Error && err.message === "Stream ended without a result payload."
          ? "stream_ended_early"
          : "network";
      const message = err instanceof Error ? err.message : String(err);
      try {
        onFallback?.({ reason, message });
      } catch {
        // A consumer error in the notification callback must not block the
        // fallback request — we still want to deliver an answer.
      }

      return postJsonWithSignal<QueryResponse>(
        "/query/ask",
        {
          chat_id: chatId,
          query,
          options: mergedOptions,
        },
        signal,
      );
    }
  },
};
