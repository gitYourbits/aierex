import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

  return (
    <>
      <AssistantMarkdown
        content={message.content}
        className="text-[13px] leading-[1.65] [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-1.5 [&_blockquote]:my-2"
        enableCitationAnchors={hasAnchors}
        onCitationAnchorClick={hasAnchors ? openCitation : undefined}
      />
      {qr && (qr.citations?.length ?? 0) > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Sources</span>
          {qr.citations.map((c, i) => (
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
  const lastTurnRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useScrollbarReveal<HTMLDivElement>();

  const load = async () => {
    if (!chat_id) return;
    setLoading(true);
    setError(null);
    try {
      const [room, items] = await Promise.all([
        chatService.getById(chat_id),
        chatService.getMessages(chat_id),
      ]);
      setChat(room);
      setMessages(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chat.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [chat_id]);

  /** Align the end of the latest turn with the bottom of the scrollport, without smooth-scrolling on every update. */
  useLayoutEffect(() => {
    if (messages.length === 0) return;
    lastTurnRef.current?.scrollIntoView({ block: "end", behavior: "auto" });
  }, [messages]);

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
    setSending(true);
    setSendPhase(null);
    setError(null);
    try {
      await chatService.askInChatStream(
        chat.chat_id,
        query.trim(),
        {
          tone: "expert",
          opposing_views: false,
          step_by_step: false,
          assistant_mode: "core-rag",
          scope_kb_ids: chat.kb_id ? [chat.kb_id] : undefined,
          scope_doc_ids: chat.doc_scope === "specific" ? chat.doc_ids ?? [] : undefined,
        },
        (ev) => setSendPhase(ev.message),
      );
      setQuery("");
      invalidateChatsList();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send query.");
    } finally {
      setSending(false);
      setSendPhase(null);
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
          {messages.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-muted/30 p-8 text-center">
              <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground/60 mb-2" />
              <p className="text-sm text-muted-foreground">No messages yet.</p>
              <p className="text-xs text-muted-foreground mt-1">Ask a question below to get started.</p>
            </div>
          ) : (
            messages.map((message, idx) => (
              <div
                key={message.message_id}
                ref={idx === messages.length - 1 ? lastTurnRef : undefined}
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
            ))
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
