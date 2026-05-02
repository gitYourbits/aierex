import { AUTH_TOKEN_KEY, TENANT_KEY } from "@/lib/storageKeys";
import type { QueryOptions, QueryResponse } from "@/types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

export type StreamProgressPayload = {
  type: "progress";
  stage: string;
  message: string;
  ts?: string;
};

/**
 * Callbacks for the optional token-level streaming surface the core KB chat
 * exposes via ``/api/query/ask/stream``.
 *
 * - ``onDelta`` is invoked once per incremental text chunk emitted by the
 *   synthesizer. Append the chunk to whatever draft buffer your UI is showing.
 * - ``onDeltaReset`` is invoked when the synthesizer is about to retry and the
 *   prior attempt had already forwarded text. The consumer must discard its
 *   draft buffer before the next ``onDelta`` arrives — otherwise text from the
 *   failed attempt and the retry will overlap on screen.
 *
 * Both are optional. Callers that don't pass them keep working exactly as
 * before: the final payload still arrives in the ``result`` event.
 */
export type StreamDeltaCallbacks = {
  onDelta?: (text: string) => void;
  onDeltaReset?: () => void;
};

/**
 * Thrown when the streaming endpoint returns a non-2xx HTTP response. The
 * ``status`` field lets callers (notably ``chatService.askInChatStream``)
 * decide whether a non-streaming fallback is worthwhile: 4xx responses are
 * client bugs (bad payload, auth, rate-limit) and re-running the request
 * non-streamed cannot fix them, while 5xx responses are usually transient.
 */
export class StreamHttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "StreamHttpError";
    this.status = status;
  }
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  const tenantId = localStorage.getItem(TENANT_KEY);
  return {
    "Content-Type": "application/json",
    ...(tenantId ? { "x-tenant-id": tenantId } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function readSseQueryStream(
  path: string,
  body: Record<string, unknown>,
  onProgress: (e: StreamProgressPayload) => void,
  deltaCallbacks?: StreamDeltaCallbacks,
  signal?: AbortSignal,
): Promise<QueryResponse> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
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
    throw new StreamHttpError(message, res.status);
  }
  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming is not supported in this environment.");
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let result: QueryResponse | null = null;
  const safeCall = <T extends unknown[]>(fn: ((...args: T) => void) | undefined, ...args: T) => {
    if (!fn) return;
    try {
      fn(...args);
    } catch (err) {
      // A consumer error must never tear down the stream — surface to the
      // console and keep reading. The final ``result`` event will still
      // resolve the promise correctly.
      console.warn("stream consumer threw", err);
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const block of chunks) {
      const trimmed = block.trim();
      if (!trimmed) continue;
      const dataLine = trimmed.startsWith("data:") ? trimmed.slice(5).trim() : trimmed;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(dataLine) as Record<string, unknown>;
      } catch {
        continue;
      }
      const t = String(obj.type || "");
      if (t === "progress") {
        safeCall(onProgress, {
          type: "progress",
          stage: String(obj.stage ?? ""),
          message: String(obj.message ?? ""),
          ts: obj.ts != null ? String(obj.ts) : undefined,
        });
      } else if (t === "delta") {
        const text = typeof obj.text === "string" ? obj.text : "";
        if (text) {
          safeCall(deltaCallbacks?.onDelta, text);
        }
      } else if (t === "delta_reset") {
        safeCall(deltaCallbacks?.onDeltaReset);
      } else if (t === "error") {
        throw new Error(String(obj.message || "Stream error"));
      } else if (t === "result") {
        result = obj.payload as QueryResponse;
      }
    }
  }
  if (!result) {
    throw new Error("Stream ended without a result payload.");
  }
  return result;
}

/**
 * KB core assistant — same auth and body shape as ``POST /query/ask``.
 *
 * Backwards compatible: callers that pass only ``onProgress`` keep working
 * exactly as before. Callers that pass ``deltaCallbacks`` additionally receive
 * incremental synthesizer text via ``onDelta`` (and ``onDeltaReset`` when the
 * synthesizer retries mid-stream), enabling token-level UI rendering.
 *
 * Pass an ``AbortSignal`` to cancel the in-flight stream cleanly when the user
 * navigates away or unmounts the consumer — without it the underlying fetch
 * keeps running until the synthesizer completes (wasting tokens / CPU).
 */
export async function streamCoreQueryAsk(
  payload: { query: string; options?: QueryOptions; tenant_id?: string; chat_id?: string },
  onProgress: (e: StreamProgressPayload) => void,
  deltaCallbacks?: StreamDeltaCallbacks,
  signal?: AbortSignal,
): Promise<QueryResponse> {
  return readSseQueryStream(
    "/query/ask/stream",
    {
      query: payload.query,
      options: { ...(payload.options ?? {}), assistant_mode: "core-rag" },
      tenant_id: payload.tenant_id,
      chat_id: payload.chat_id,
    },
    onProgress,
    deltaCallbacks,
    signal,
  );
}

/** Authenticated platform assistant — same body as ``POST /assistant/reader/ask``. */
export async function streamReaderGuideAsk(
  payload: { query: string; session_id?: string },
  onProgress: (e: StreamProgressPayload) => void,
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE}/assistant/reader/ask/stream`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      query: payload.query,
      session_id: payload.session_id,
      options: { assistant_mode: "reader-guide" },
    }),
  });
  if (!res.ok) {
    let message = `API ${res.status}: ${res.statusText}`;
    try {
      const j = (await res.json()) as { detail?: string };
      if (j?.detail) {
        message = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("Streaming is not supported in this environment.");
  const decoder = new TextDecoder();
  let buffer = "";
  let result: Record<string, unknown> | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const block of chunks) {
      const trimmed = block.trim();
      if (!trimmed) continue;
      const dataLine = trimmed.startsWith("data:") ? trimmed.slice(5).trim() : trimmed;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(dataLine) as Record<string, unknown>;
      } catch {
        continue;
      }
      const t = String(obj.type || "");
      if (t === "progress") {
        onProgress({
          type: "progress",
          stage: String(obj.stage ?? ""),
          message: String(obj.message ?? ""),
          ts: obj.ts != null ? String(obj.ts) : undefined,
        });
      } else if (t === "error") {
        throw new Error(String(obj.message || "Stream error"));
      } else if (t === "result") {
        result = obj.payload as Record<string, unknown>;
      }
    }
  }
  if (!result) {
    throw new Error("Stream ended without a result payload.");
  }
  return result;
}
