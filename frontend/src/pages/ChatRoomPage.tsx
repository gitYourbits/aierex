import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import type { ChatMessage, ChatRoom } from "@/types";
import { threadService } from "@/services/threadService";
import { Button } from "@/components/ui/button";
import { Send, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";
import { useInvalidateChatsList } from "@/hooks/queries/chats";

function formatMessageTime(s: string) {
  return new Date(s).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export default function ChatRoomPage() {
  const navigate = useNavigate();
  const invalidateChatsList = useInvalidateChatsList();
  const { chat_id } = useParams<{ chat_id: string }>();
  const [chat, setChat] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const sendQuery = async () => {
    if (!chat || !query.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await chatService.askInChat(chat.chat_id, query.trim(), {
        tone: "expert",
        opposing_views: false,
        step_by_step: false,
        assistant_mode: "reader-personal",
        scope_kb_ids: chat.kb_id ? [chat.kb_id] : undefined,
        scope_doc_ids: chat.doc_scope === "specific" ? chat.doc_ids ?? [] : undefined,
      });
      setQuery("");
      invalidateChatsList();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send query.");
    } finally {
      setSending(false);
    }
  };

  const createThreadFromMessage = async (message: ChatMessage) => {
    if (!chat || !message.query_response) return;
    try {
      const evidence = message.query_response.evidence_bundle.evidence ?? [];
      const atomIds = evidence.map((item) => item.atom_id).filter(Boolean);
      const thread = await threadService.createThread({
        title: `Discussion: ${message.query_response.answer.slice(0, 80)}`,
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
    <div className="flex flex-col flex-1 min-h-0 h-full bg-background">
      {error && (
        <div className="px-4 py-2 bg-destructive/10 text-destructive text-sm shrink-0" role="alert">
          {error}
        </div>
      )}

      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto min-h-0 scrollbar-reveal"
      >
        <div className="p-4 max-w-3xl mx-auto space-y-4 pb-4">
          {messages.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-muted/30 p-8 text-center">
              <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground/60 mb-2" />
              <p className="text-sm text-muted-foreground">No messages yet.</p>
              <p className="text-xs text-muted-foreground mt-1">Ask a question below to get started.</p>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.message_id}
                className={cn(
                  "flex flex-col gap-1",
                  message.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "rounded-2xl px-4 py-3 max-w-[85%] shadow-sm",
                    message.role === "user"
                      ? "bg-primary text-primary-foreground rounded-br-md"
                      : "bg-card border rounded-bl-md",
                  )}
                >
                  <p className="text-xs font-medium opacity-80 mb-0.5">
                    {message.role === "user" ? "You" : "Assistant"}
                  </p>
                  {message.role === "user" ? (
                    <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
                  ) : (
                    <AssistantMarkdown content={message.content} className="text-sm" />
                  )}
                  {message.query_response && (
                    <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
                      <p className="text-xs text-muted-foreground">
                        Confidence {Math.round(message.query_response.confidence * 100)}% · {message.query_response.action}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => createThreadFromMessage(message)}>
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
                </div>
                <span className="text-[10px] text-muted-foreground px-1">
                  {formatMessageTime(message.created_at)}
                </span>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="shrink-0 border-t bg-background p-4">
        <div className="max-w-3xl mx-auto flex gap-2">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendQuery();
              }
            }}
            placeholder="Ask about this knowledge base…"
            rows={2}
            className="flex-1 min-h-[44px] max-h-32 px-4 py-3 rounded-xl border bg-background text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary"
          />
          <Button
            onClick={sendQuery}
            disabled={!query.trim() || sending}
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
