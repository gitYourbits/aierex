import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import type { ChatMessage, ChatRoom } from "@/types";
import { threadService } from "@/services/threadService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Send, Trash2 } from "lucide-react";

export default function ChatRoomPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = location.pathname.startsWith("/author") ? "/author" : "/reader";
  const { chat_id } = useParams<{ chat_id: string }>();
  const [chat, setChat] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    if (!chat_id) {
      return;
    }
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
    if (!messages.length) {
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const sendQuery = async () => {
    if (!chat || !query.trim() || sending) {
      return;
    }
    setSending(true);
    setError(null);
    try {
      await chatService.askInChat(chat.chat_id, query.trim(), {
        tone: "expert",
        opposing_views: false,
        step_by_step: false,
        assistant_mode: prefix === "/author" ? "author-ops" : "reader-personal",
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
    if (!chat || !draftTitle.trim()) {
      return;
    }
    try {
      const updated = await chatService.updateTitle(chat.chat_id, draftTitle.trim());
      setChat(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update title.");
    }
  };

  const removeChat = async () => {
    if (!chat) {
      return;
    }
    try {
      await chatService.remove(chat.chat_id);
      if (prefix === "/reader" && chat.kb_id) {
        navigate(`/reader/knowledgebases/${chat.kb_id}`);
        return;
      }
      navigate(`${prefix}/query`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete chat.");
    }
  };

  const createThreadFromMessage = async (message: ChatMessage) => {
    if (!chat || !message.query_response) {
      return;
    }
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
      navigate(`${prefix}/community/${thread.thread_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create thread from message.");
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading chat...</div>;
  }

  if (!chat) {
    return <div className="p-6 text-sm text-muted-foreground">Chat not found.</div>;
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <button
        onClick={() => navigate(prefix === "/reader" && chat?.kb_id ? `/reader/knowledgebases/${chat.kb_id}` : `${prefix}/query`)}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {prefix === "/reader" ? "Back to KB" : "Back to legacy chats"}
      </button>

      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex gap-2">
          <Input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
          <Button variant="outline" onClick={updateTitle}>Save Title</Button>
          <Button variant="outline" onClick={removeChat} className="gap-1.5">
            <Trash2 className="h-4 w-4" />
            Delete
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Scope: KB {chat.kb_name ?? chat.kb_id ?? "unscoped"} · {chat.doc_scope === "specific" ? `Docs ${((chat.doc_titles ?? chat.doc_ids ?? []).join(", ") || "none")}` : "All docs (intelligent filtering)"} · Updated: {new Date(chat.updated_at).toLocaleString()}
        </p>
      </div>

      {error && <p className="text-sm text-confidence-low">{error}</p>}

      <div className="rounded-xl border bg-card p-4 space-y-3">
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet. Ask your first question.</p>
        ) : (
          messages.map((message) => (
            <div key={message.message_id} className={`rounded-lg p-3 ${message.role === "user" ? "bg-muted" : "bg-primary/5 border border-primary/20"}`}>
              <p className="text-xs font-medium capitalize mb-1">{message.role}</p>
              <p className="text-sm whitespace-pre-wrap">{message.content}</p>
              {message.query_response && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Confidence: {Math.round(message.query_response.confidence * 100)}% · Action: {message.query_response.action}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <Button size="sm" variant="outline" onClick={() => createThreadFromMessage(message)}>
                      Open Community Thread
                    </Button>
                    {(message.related_thread_ids ?? []).map((threadId) => (
                      <Button key={threadId} size="sm" variant="ghost" onClick={() => navigate(`${prefix}/community/${threadId}`)}>
                        View Thread
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="flex gap-2">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={3}
            placeholder={prefix === "/author" ? "Ask about your knowledgebase..." : "Ask about this knowledgebase..."}
            className="w-full p-3 rounded-lg bg-muted border-0 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button onClick={sendQuery} disabled={!query.trim() || sending} className="self-end gap-1.5">
            <Send className="h-4 w-4" />
            {sending ? "Asking..." : "Ask"}
          </Button>
        </div>
      </div>
    </div>
  );
}
