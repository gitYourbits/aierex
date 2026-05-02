import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NavigateFunction, useNavigate, useParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import { billingService } from "@/services/billingService";
import type { ChatMessage, ChatRoom, CitationRetrievalDetail } from "@/types";
import { threadService } from "@/services/threadService";
import { Button } from "@/components/ui/button";
import { Send, MessageSquare, FileSearch, Wallet } from "lucide-react";
import { CitationRetrievalDialog } from "@/components/shared/CitationRetrievalDialog";
import { cn } from "@/lib/utils";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";
import { AssistantPhaseIndicator } from "@/components/shared/AssistantPhaseIndicator";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";
import { useInvalidateChatsList } from "@/hooks/queries/chats";
import { useAuth } from "@/hooks/useAuth";

function formatMessageTime(s: string) {
  return new Date(s).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function ChatAssistantTurn({
  message,
  navigate,
  onOpenDiscussion,
}: {
  message: ChatMessage;
  navigate: NavigateFunction;
  onOpenDiscussion: () => void;
}) {
  const [citationOpen, setCitationOpen] = useState(false);
  const [citationDetail, setCitationDetail] = useState<CitationRetrievalDetail | null>(null);
  const qr = message.query_response;
  const byCitationId = qr?.metadata?.citation_retrieval?.by_citation_id;
  const hasAnchors = Boolean(byCitationId && Object.keys(byCitationId).length);

  const openCitation = (citationId: string) => {
    setCitationDetail(byCitationId?.[citationId] ?? null);
    setCitationOpen(true);
  };

  /**
   * Sources are deduplicated by ``source_title`` for display. The deeper data
   * (``qr.citations`` and ``byCitationId``) is left intact so inline ``[c-N]``
   * markers in the answer body still resolve to their underlying citation
   * record — only the visible "Sources" pill row is collapsed so the user
   * doesn't see "1. Foo" and "2. Foo" side by side. The button click target
   * uses the *first* citation_id we saw for each unique title; the citation
   * dialog content is identical for duplicates anyway.
   */
  const uniqueSources = useMemo(() => {
    const cs = qr?.citations;
    if (!cs || cs.length === 0) return [];
    const seen = new Set<string>();
    const out: typeof cs = [];
    for (const c of cs) {
      const key = (c.source_title || "").trim().toLowerCase();
      if (!key) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out;
  }, [qr?.citations]);

  return (
    <>
      <AssistantMarkdown
        content={message.content}
        className="text-[13px] leading-[1.65] [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-1.5 [&_blockquote]:my-2"
        enableCitationAnchors={hasAnchors}
        onCitationAnchorClick={hasAnchors ? openCitation : undefined}
      />
      {uniqueSources.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Sources</span>
          {uniqueSources.map((c, i) => (
            <Button
              key={c.citation_id}
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 rounded-full px-2.5 text-xs font-normal"
              title={c.source_title}
              onClick={() => openCitation(c.citation_id)}
            >
              <FileSearch className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
              <span className="max-w-[10rem] truncate">{i + 1}. {c.source_title}</span>
            </Button>
          ))}
        </div>
      ) : null}
      {qr && (
        <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
          <p className="text-xs text-muted-foreground">
            Confidence {Math.round(qr.confidence * 100)}% · {qr.action}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={onOpenDiscussion}>
              Open in Discussion
            </Button>
            {(message.related_thread_ids ?? []).map((threadId) => (
              <Button key={threadId} size="sm" variant="ghost" onClick={() => navigate(`/community/${threadId}`)}>
                View thread
              </Button>
            ))}
          </div>
        </div>
      )}
      <CitationRetrievalDialog open={citationOpen} onOpenChange={setCitationOpen} detail={citationDetail} />
    </>
  );
}

export default function ChatRoomPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const invalidateChatsList = useInvalidateChatsList();
  const { chat_id } = useParams<{ chat_id: string }>();
  const [chat, setChat] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendPhase, setSendPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [billingBanner, setBillingBanner] = useState<{ title: string; detail: string } | null>(null);
  const [canSendByCredits, setCanSendByCredits] = useState(true);
  const [readinessLoading, setReadinessLoading] = useState(false);
  // Optimistic user message shown immediately on send. Cleared after the
  // canonical messages reload from the server in ``load()`` post-stream.
  const [pendingUserMessage, setPendingUserMessage] = useState<string | null>(null);
  // Live token-level draft of the assistant's reply. Populated by ``onDelta``
  // events from ``/api/query/ask/stream``. Reset on ``onDeltaReset`` (issued by
  // the backend between synthesizer retries) and cleared after ``load()``.
  const [streamingDraft, setStreamingDraft] = useState<string | null>(null);
  // Refs make the streaming callbacks order-stable across rapid React renders;
  // every delta uses ``ref.current`` instead of a stale closure over state.
  const streamingDraftRef = useRef<string>("");
  // requestAnimationFrame coalescer for delta -> setState. Token streams from
  // gpt-4.1-mini commonly fire 50-100 deltas/sec; pushing each one through
  // ``setState`` causes wasted re-renders the browser would drop anyway. We
  // accumulate into ``streamingDraftRef`` and flush state at most once per
  // frame, which both lowers React work to ~60 renders/sec max and pauses
  // automatically when the tab is hidden (rAF doesn't fire on hidden tabs).
  const draftFlushFrameRef = useRef<number | null>(null);
  // Holds the in-flight stream's AbortController so we can cancel cleanly
  // when the user navigates away mid-stream (the underlying fetch + SSE
  // reader both terminate, and the synthesizer's ``on_delta`` becomes a
  // no-op once the connection drops).
  const inflightAbortRef = useRef<AbortController | null>(null);
  const lastTurnRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useScrollbarReveal<HTMLDivElement>();
  // Tracks whether the user is currently parked near the bottom of the
  // scrollport. We use it to decide whether to auto-follow live streaming
  // tokens: yanking the viewport while someone has scrolled up to re-read an
  // earlier part of the conversation is a classic chat-UX regression. The
  // 80px threshold gives us a small "close enough" zone so a single mouse
  // wheel tick or rubber-band scroll doesn't disable auto-follow.
  const userAtBottomRef = useRef(true);

  /** Cancel any pending coalesced flush so unmount / reset is race-free. */
  const cancelDraftFlush = () => {
    if (draftFlushFrameRef.current !== null) {
      cancelAnimationFrame(draftFlushFrameRef.current);
      draftFlushFrameRef.current = null;
    }
  };

  /** Schedule a single React update for the current accumulated draft. */
  const scheduleDraftFlush = () => {
    if (draftFlushFrameRef.current !== null) return;
    draftFlushFrameRef.current = requestAnimationFrame(() => {
      draftFlushFrameRef.current = null;
      setStreamingDraft(streamingDraftRef.current);
    });
  };

  // Tear down any in-flight rAF AND any in-flight SSE stream when the
  // component unmounts mid-stream so we don't (a) try to setState on an
  // unmounted component or (b) leave a server-side synthesizer running when
  // the user has navigated away (wastes tokens / CPU).
  useEffect(
    () => () => {
      cancelDraftFlush();
      const ctrl = inflightAbortRef.current;
      if (ctrl) {
        try {
          ctrl.abort();
        } catch {
          // ignore: AbortController.abort() never throws on modern browsers,
          // but keep the try/catch to be robust to old WebKit edge cases.
        }
        inflightAbortRef.current = null;
      }
    },
    [],
  );

  /**
   * Two-mode chat loading.
   *
   * - **Initial load** (``mode: "initial"``): shows the full "Loading chat…"
   *   overlay because we have nothing to render yet. This runs exactly once
   *   per ``chat_id`` change, on mount.
   * - **Silent refresh** (``mode: "refresh"``): used after ``sendQuery`` to
   *   reconcile the optimistic streaming pair with the canonical messages
   *   from the server. Does NOT toggle the loading state, so the chat doesn't
   *   visibly flash to "Loading chat…" between the streamed answer rendering
   *   and the final hydrated message appearing. Errors during a refresh are
   *   swallowed silently (we already have stale-but-valid state on screen);
   *   they only surface if a future user action also fails.
   */
  const load = async (mode: "initial" | "refresh" = "initial") => {
    if (!chat_id) return;
    if (mode === "initial") {
      setLoading(true);
      setError(null);
    }
    try {
      const [room, items] = await Promise.all([
        chatService.getById(chat_id),
        chatService.getMessages(chat_id),
      ]);
      setChat(room);
      setMessages(items);
    } catch (err) {
      if (mode === "initial") {
        setError(err instanceof Error ? err.message : "Failed to load chat.");
      }
      // Silent refresh failures: keep current UI; user retries naturally.
    } finally {
      if (mode === "initial") setLoading(false);
    }
  };

  useEffect(() => {
    void load("initial");
  }, [chat_id]);

  /**
   * Keep ``userAtBottomRef`` in sync with where the user is currently parked
   * inside the messages scrollport. Used by the streaming auto-follow effect
   * below so we don't fight the user's scroll if they've moved up to re-read
   * older turns.
   */
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const handleScroll = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      userAtBottomRef.current = distanceFromBottom < 80;
    };
    // Seed the initial value (mount races: scroll fires only on user input).
    handleScroll();
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
    // ``messagesContainerRef`` is a stable ref object; safe to omit from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Align the end of the latest turn with the bottom of the scrollport, without smooth-scrolling on every update. */
  useLayoutEffect(() => {
    if (messages.length === 0) return;
    lastTurnRef.current?.scrollIntoView({ block: "end", behavior: "auto" });
    // Reaching here means messages just changed — server canonical state. If
    // the user wasn't actively reading older content, snap them flush to the
    // bottom and reset the auto-follow gate.
    userAtBottomRef.current = true;
  }, [messages]);

  /**
   * Force-scroll to the bottom the instant the user hits send. This makes
   * the optimistic user bubble + "Sending…" indicator visible without
   * requiring a manual scroll, which is the standard chat behaviour the user
   * expects from Slack / ChatGPT / WhatsApp etc. We override
   * ``userAtBottomRef`` because pressing send is an explicit "I want to see
   * what happens next" intent regardless of where they were scrolled.
   */
  useLayoutEffect(() => {
    if (!pendingUserMessage) return;
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    userAtBottomRef.current = true;
    // ``messagesContainerRef`` is a stable ref object created once via
    // ``useScrollbarReveal``; it never re-fires this effect.
  }, [pendingUserMessage, messagesContainerRef]);

  /**
   * Auto-follow the live streaming draft while it grows — but only if the
   * user is currently near the bottom. The rAF coalescer in ``onDelta``
   * already caps these updates at one per frame so this listener fires at
   * most ~60Hz; setting ``scrollTop`` is a cheap layout-only mutation. We
   * deliberately don't snap when the user has scrolled up: that's the
   * "let me read older context while the answer streams" affordance.
   */
  useLayoutEffect(() => {
    if (streamingDraft === null) return;
    if (!userAtBottomRef.current) return;
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    // ``messagesContainerRef`` is a stable ref object created once via
    // ``useScrollbarReveal``; it never re-fires this effect.
  }, [streamingDraft, messagesContainerRef]);

  useEffect(() => {
    if (!chat?.chat_id || !query.trim()) {
      setBillingBanner(null);
      setCanSendByCredits(true);
      return;
    }
    let cancelled = false;
    setReadinessLoading(true);
    const handle = window.setTimeout(() => {
      void billingService
        .getQueryReadiness({ chat_id: chat.chat_id, query: query.trim() })
        .then((res) => {
          if (cancelled) return;
          setCanSendByCredits(Boolean(res.can_send));
          if (!res.can_send) {
            const dt = res.desk_type;
            const title =
              dt === "information"
                ? "More credits needed for this desk"
                : "Credits are low for this paid desk";
            const detail =
              (res.message && res.message.trim()) ||
              (dt === "information"
                ? "Your trial allocation won’t cover this message. Add purchased credits to continue."
                : "Please recharge to continue.");
            setBillingBanner({ title, detail });
          } else {
            setBillingBanner(null);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setCanSendByCredits(true);
          setBillingBanner(null);
        })
        .finally(() => {
          if (!cancelled) setReadinessLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [chat?.chat_id, query]);

  const sendQuery = async () => {
    if (!chat || !query.trim() || sending) return;
    if (!canSendByCredits) return;
    const trimmedQuery = query.trim();
    setSending(true);
    setSendPhase(null);
    setError(null);
    setPendingUserMessage(trimmedQuery);
    streamingDraftRef.current = "";
    cancelDraftFlush();
    setStreamingDraft(null);
    // One AbortController per send. We expose it to the unmount cleanup so
    // navigation-away cancels cleanly; we also abort it on completion below
    // so the same controller isn't reused for a future send.
    const controller = new AbortController();
    inflightAbortRef.current = controller;
    try {
      await chatService.askInChatStream(
        chat.chat_id,
        trimmedQuery,
        {
          tone: "expert",
          opposing_views: false,
          step_by_step: false,
          assistant_mode: "core-rag",
          scope_kb_ids: chat.kb_id ? [chat.kb_id] : undefined,
          scope_doc_ids: chat.doc_scope === "specific" ? chat.doc_ids ?? [] : undefined,
        },
        (ev) => setSendPhase(ev.message),
        {
          onDelta: (text) => {
            // Append into the ref synchronously (no order risk on rapid
            // deltas) and coalesce the React state update via rAF.
            streamingDraftRef.current = streamingDraftRef.current + text;
            scheduleDraftFlush();
            // Once the model is producing tokens, the phase indicator becomes
            // noisy; clear it so the user's eye lands on the streaming text.
            setSendPhase(null);
          },
          onDeltaReset: () => {
            // The synthesizer is retrying after a partial-stream failure —
            // discard everything we accumulated for the failed attempt before
            // the next deltas start arriving.
            cancelDraftFlush();
            streamingDraftRef.current = "";
            setStreamingDraft("");
          },
        },
        controller.signal,
        () => {
          // Streaming transport failed before any tokens arrived — chatService
          // is about to dispatch the non-streaming ``/query/ask`` request as a
          // transparent fallback. Clear any leftover draft state (there
          // shouldn't be any, but be defensive) and show a brief indicator so
          // the user understands why the live cursor stopped. The non-streamed
          // response will resolve the awaited promise normally and ``load``
          // below will paint the canonical message with citations.
          cancelDraftFlush();
          streamingDraftRef.current = "";
          setStreamingDraft(null);
          setSendPhase("Streaming hiccup — finishing without live tokens…");
        },
      );
      setQuery("");
      invalidateChatsList();
      // Silent refresh: hydrates citations / metadata onto the streamed message
      // without showing the "Loading chat…" overlay between turns.
      await load("refresh");
    } catch (err) {
      // Aborts are intentional (unmount / navigation) and not user errors.
      const aborted =
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError");
      if (!aborted) {
        setError(err instanceof Error ? err.message : "Failed to send query.");
      }
    } finally {
      // Clearing in this order avoids a frame where the optimistic pair
      // disappears before the canonical messages from ``load()`` paint:
      // (1) ``load()`` already populated ``messages``; (2) we then drop the
      // optimistic placeholders and any pending flush that didn't run. React
      // batches these in the same tick so there's no flicker.
      cancelDraftFlush();
      setPendingUserMessage(null);
      streamingDraftRef.current = "";
      setStreamingDraft(null);
      setSending(false);
      setSendPhase(null);
      if (inflightAbortRef.current === controller) {
        inflightAbortRef.current = null;
      }
    }
  };

  const createThreadFromMessage = async (message: ChatMessage) => {
    if (!chat || !message.query_response) return;
    try {
      const evidence = message.query_response.evidence_bundle.evidence ?? [];
      const atomIds = evidence.map((item) => item.atom_id).filter(Boolean);
      const assistantContext = (
        message.content ||
        message.query_response.answer ||
        ""
      ).trim();
      const rawChatTitle = chat.title?.trim() ?? "";
      const creatorName = user.name?.trim() || "Member";
      const kbName = chat.kb_name?.trim();
      let deskTitle: string;
      if (kbName) {
        deskTitle = kbName;
      } else if (chat.kb_id) {
        deskTitle = "Desk chat";
      } else {
        const truncated =
          rawChatTitle.length > 56 ? `${rawChatTitle.slice(0, 53)}…` : rawChatTitle;
        const base = truncated || "Chat";
        deskTitle = `${base} · ${creatorName}`;
      }
      const thread = await threadService.createThread({
        title: `Discussion · ${deskTitle}`,
        assistant_context: assistantContext,
        kb_ids: chat.kb_id ? [chat.kb_id] : [],
        atom_ids: atomIds,
        tags: ["chat-derived"],
        metadata: {
          priority: "medium",
          references: {
            chat_id: chat.chat_id,
            chat_message_id: message.message_id,
          },
        },
      });
      navigate(`/community/${thread.thread_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create thread from message.");
    }
  };

  if (loading) {
    return (
      <div className="flex flex-1 flex-col min-h-0 items-center justify-center p-6 text-sm text-muted-foreground">
        Loading chat…
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="flex flex-1 flex-col min-h-0 items-center justify-center p-6 text-muted-foreground">
        <MessageSquare className="h-12 w-12 mb-3 opacity-50" />
        <p>Chat not found.</p>
        <Button variant="link" className="mt-2" onClick={() => navigate("/chats")}>
          Back to Chats
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-transparent">
      {error && (
        <div className="px-4 py-2 bg-destructive/10 text-destructive text-sm shrink-0" role="alert">
          {error}
        </div>
      )}
      {billingBanner ? (
        <div className="mx-auto mt-3 w-full max-w-5xl px-4 sm:px-6">
          <div className="rounded-xl border border-amber-300/40 bg-amber-50/60 px-4 py-3 dark:bg-amber-950/20">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                    <Wallet className="h-3.5 w-3.5" />
                  </span>
                  {billingBanner.title}
                </p>
                <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-200/90">
                  {billingBanner.detail}
                </p>
              </div>
              <Button size="sm" variant="outline" className="gap-1.5 border-amber-300/60 bg-background/80" onClick={() => navigate("/billing/credits")}>
                <Wallet className="h-4 w-4" />
                Recharge
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <div
        ref={messagesContainerRef}
        className="min-h-0 flex-1 overflow-y-auto scrollbar-reveal"
      >
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pb-4 pt-2 sm:px-6">
          {messages.length === 0 && !pendingUserMessage && !streamingDraft ? (
            <div className="rounded-xl border border-dashed bg-muted/30 p-8 text-center">
              <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground/60 mb-2" />
              <p className="text-sm text-muted-foreground">No messages yet.</p>
              <p className="text-xs text-muted-foreground mt-1">Ask a question below to get started.</p>
            </div>
          ) : (
            <>
              {messages.map((message, idx) => {
                const isLastCanonical = idx === messages.length - 1;
                // Anchor the bottom-of-scrollport ref to the streaming pair when
                // it's painted; otherwise pin to the last canonical turn.
                const isAnchorTarget =
                  isLastCanonical && !pendingUserMessage && !streamingDraft;
                return (
                  <div
                    key={message.message_id}
                    ref={isAnchorTarget ? lastTurnRef : undefined}
                    className={cn(
                      "flex flex-col gap-1",
                      message.role === "user" ? "items-end" : "items-start",
                    )}
                  >
                    <div
                      className={cn(
                        "rounded-2xl px-4 py-3 max-w-[92%] shadow-sm",
                        message.role === "user"
                          ? "bg-primary text-primary-foreground rounded-br-md"
                          : "bg-transparent border-0 shadow-none rounded-none px-0 py-0",
                      )}
                    >
                      <p className="text-xs font-medium opacity-80 mb-0.5">
                        {message.role === "user" ? "You" : "Assistant"}
                      </p>
                      {message.role === "user" ? (
                        <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
                      ) : (
                        <ChatAssistantTurn
                          message={message}
                          navigate={navigate}
                          onOpenDiscussion={() => createThreadFromMessage(message)}
                        />
                      )}
                    </div>
                    <span className="text-[10px] text-muted-foreground px-1">
                      {formatMessageTime(message.created_at)}
                    </span>
                  </div>
                );
              })}
              {pendingUserMessage ? (
                <div className="flex flex-col gap-1 items-end">
                  <div className="rounded-2xl px-4 py-3 max-w-[92%] shadow-sm bg-primary text-primary-foreground rounded-br-md">
                    <p className="text-xs font-medium opacity-80 mb-0.5">You</p>
                    <p className="text-sm whitespace-pre-wrap break-words">{pendingUserMessage}</p>
                  </div>
                  <span className="text-[10px] text-muted-foreground/70 px-1">Sending…</span>
                </div>
              ) : null}
              {streamingDraft !== null ? (
                <div
                  ref={lastTurnRef}
                  className="flex flex-col gap-1 items-start"
                  aria-live="polite"
                  aria-atomic="false"
                >
                  <div className="rounded-2xl max-w-[92%] bg-transparent border-0 shadow-none rounded-none px-0 py-0">
                    <p className="text-xs font-medium opacity-80 mb-0.5">Assistant</p>
                    {streamingDraft.length > 0 ? (
                      <AssistantMarkdown
                        content={streamingDraft}
                        className="text-[13px] leading-[1.65] [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-1.5 [&_blockquote]:my-2"
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground italic">Thinking…</p>
                    )}
                    <span
                      className="ml-1 inline-block w-1.5 h-3.5 align-middle bg-foreground/60 animate-pulse"
                      aria-hidden
                    />
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div
        className={cn(
          "shrink-0 border-t border-border/80 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
          /* Match AppShell SidebarInset glass so AuthenticatedSpaceBackdrop shows through in light + dark */
          "bg-background/52 backdrop-blur-xl dark:bg-background/46",
          "supports-[backdrop-filter]:bg-background/48 supports-[backdrop-filter]:dark:bg-background/42",
          "shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.12)] dark:shadow-[0_-8px_28px_-14px_rgba(0,0,0,0.35)]",
        )}
      >
        <div className="mx-auto mb-2 w-full max-w-5xl px-4 sm:px-6">
          <AssistantPhaseIndicator message={sending ? (sendPhase ?? "Working") : null} />
        </div>
        <div className="mx-auto flex w-full max-w-5xl gap-2 px-4 sm:px-6">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendQuery();
              }
            }}
            placeholder="Ask about this desk…"
            rows={2}
            className="min-h-[44px] max-h-32 flex-1 resize-none rounded-xl border bg-background px-4 py-3 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button
            onClick={sendQuery}
            disabled={!query.trim() || sending || readinessLoading || !canSendByCredits}
            className="shrink-0 gap-1.5 self-end"
          >
            <Send className="h-4 w-4" />
            {sending ? "…" : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
}
