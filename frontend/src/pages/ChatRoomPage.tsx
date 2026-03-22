import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import type { ChatMessage, ChatRoom } from "@/types";
import { threadService } from "@/services/threadService";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Send, Trash2, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";

function formatMessageTime(s: string) {
  return new Date(s).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export default function ChatRoomPage() {
  const navigate = useNavigate();
  const { chat_id } = useParams<{ chat_id: string }>();
  const [chat, setChat] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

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
      setDraftTitle(room.title);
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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send query.");
    } finally {
      setSending(false);
    }
  };

  const updateTitle = async () => {
    if (!chat || !draftTitle.trim()) return;
    setEditingTitle(false);
    try {
      const updated = await chatService.updateTitle(chat.chat_id, draftTitle.trim());
      setChat(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update title.");
    }
  };

  const removeChat = async () => {
    if (!chat) return;
    try {
      await chatService.remove(chat.chat_id);
      if (chat.kb_id) navigate(`/knowledgebases/${chat.kb_id}`);
      else navigate("/chats");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete chat.");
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
      <div className="flex flex-col h-[calc(100vh-3.5rem)]">
        <div className="p-4 border-b flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-muted animate-pulse" />
          <div className="flex-1 h-5 bg-muted rounded animate-pulse" />
        </div>
        <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
          Loading chat…
        </div>
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="flex flex-col h-[calc(100vh-3.5rem)] items-center justify-center p-6 text-muted-foreground">
        <MessageSquare className="h-12 w-12 mb-3 opacity-50" />
        <p>Chat not found.</p>
        <Button variant="link" className="mt-2" onClick={() => navigate("/chats")}>
          Back to Chats
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] bg-background">
      {/* Sticky header */}
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur shrink-0">
        <div className="flex items-center gap-3 px-4 py-3">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={() => (chat.kb_id ? navigate(`/knowledgebases/${chat.kb_id}`) : navigate("/chats"))}
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 min-w-0">
            {editingTitle ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onBlur={updateTitle}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") updateTitle();
                  }}
                  className="flex-1 min-w-0 px-2 py-1 text-sm font-medium border rounded bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  autoFocus
                />
                <Button size="sm" variant="ghost" onClick={() => setEditingTitle(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setEditingTitle(true)}
                className="text-left w-full"
              >
                <p className="font-medium text-foreground truncate">{chat.title || "Untitled chat"}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {chat.kb_name ?? chat.kb_id ?? "Unscoped"} · {chat.doc_scope === "specific" ? "Specific doc" : "All docs"}
                </p>
              </button>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={removeChat} title="Delete chat" className="shrink-0 text-muted-foreground hover:text-destructive">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-2 bg-destructive/10 text-destructive text-sm shrink-0">
          {error}
        </div>
      )}

      {/* Messages */}
      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto min-h-0 scrollbar-chat">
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
                  message.role === "user" ? "items-end" : "items-start"
                )}
              >
                <div
                  className={cn(
                    "rounded-2xl px-4 py-3 max-w-[85%] shadow-sm",
                    message.role === "user"
                      ? "bg-primary text-primary-foreground rounded-br-md"
                      : "bg-card border rounded-bl-md"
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

      {/* Input */}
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
