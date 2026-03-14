import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { ChatRoom, Knowledgebase, KBDocument } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageSquare, Plus, Trash2 } from "lucide-react";

export default function ChatListPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = location.pathname.startsWith("/author") ? "/author" : "/reader";
  const [searchParams] = useSearchParams();
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedKb, setSelectedKb] = useState<string>("");
  const [availableDocs, setAvailableDocs] = useState<KBDocument[]>([]);
  const [docScope, setDocScope] = useState<"all" | "specific">("all");
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [title, setTitle] = useState("");
  const kbFromQuery = searchParams.get("kb") ?? "";

  useEffect(() => {
    setSelectedKb(kbFromQuery);
    setDocScope("all");
    setSelectedDocId("");
  }, [kbFromQuery]);

  useEffect(() => {
    if (!selectedKb) {
      setAvailableDocs([]);
      return;
    }
    knowledgebaseService
      .getDocuments(selectedKb)
      .then((docs) => setAvailableDocs(docs.filter((doc) => doc.status === "indexed")))
      .catch(() => setAvailableDocs([]));
  }, [selectedKb]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [kbList, chatList] = await Promise.all([
        knowledgebaseService.list(),
        chatService.list(),
      ]);
      setKbs(kbList);
      setChats(chatList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chats.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredChats = useMemo(() => {
    if (!selectedKb) {
      return chats;
    }
    return chats.filter((chat) => chat.kb_id === selectedKb);
  }, [chats, selectedKb]);

  const createChat = async () => {
    try {
      const chat = await chatService.create({
        kb_id: selectedKb || undefined,
        title: title.trim() || undefined,
        doc_scope: docScope,
        doc_ids: docScope === "specific" && selectedDocId ? [selectedDocId] : [],
      });
      navigate(`${prefix}/query/chats/${chat.chat_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create chat.");
    }
  };

  const deleteChat = async (chatId: string) => {
    try {
      await chatService.remove(chatId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete chat.");
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{prefix === "/reader" ? "KB Chats" : "Author KB Chats"}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {prefix === "/reader"
            ? "Persistent KB-focused chats are entered from a selected knowledgebase."
            : "This fallback route is kept for transition safety. The primary author assistant now lives in the global top bar and authored-work discussions."}
        </p>
      </div>
      {prefix === "/author" && (
        <div className="rounded-xl border bg-card p-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Primary author workflow moved</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Use the top bar for your personalized author assistant and open threads from community discussions around your owned KBs.
            </p>
          </div>
          <Button variant="outline" onClick={() => navigate("/author/dashboard")}>
            Back to dashboard
          </Button>
        </div>
      )}
      {prefix === "/reader" && !kbFromQuery && (
        <div className="rounded-xl border bg-card p-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Open chats from a KB</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Reader chat history is organized by knowledgebase. Start from the feed, open a KB, then create or reopen chats there.
            </p>
          </div>
          <Button variant="outline" onClick={() => navigate("/reader/feed")}>
            Back to feed
          </Button>
        </div>
      )}
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <Input
              placeholder="Optional chat title..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          {kbFromQuery ? (
            <div className="w-full border rounded px-3 py-2 bg-muted text-sm">
              Parent KB: {kbs.find((kb) => kb.kb_id === selectedKb)?.name ?? selectedKb}
            </div>
          ) : (
            <select
              className="w-full border rounded px-3 py-2 bg-background text-sm"
              value={selectedKb}
              onChange={(e) => setSelectedKb(e.target.value)}
            >
              <option value="">Choose knowledgebase</option>
              {kbs.map((kb) => (
                <option key={kb.kb_id} value={kb.kb_id}>
                  {kb.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {selectedKb && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              className="w-full border rounded px-3 py-2 bg-background text-sm"
              value={docScope}
              onChange={(e) => {
                const nextScope = e.target.value as "all" | "specific";
                setDocScope(nextScope);
                if (nextScope === "all") {
                  setSelectedDocId("");
                }
              }}
            >
              <option value="all">All docs in this KB (with intelligent doc filtering)</option>
              <option value="specific">Specific document</option>
            </select>
            <select
              className="w-full border rounded px-3 py-2 bg-background text-sm"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={docScope !== "specific"}
            >
              <option value="">Select document</option>
              {availableDocs.map((doc) => (
                <option key={doc.doc_id} value={doc.doc_id}>
                  {doc.title}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex gap-2">
          <Button onClick={createChat} className="gap-2" disabled={!selectedKb || (docScope === "specific" && !selectedDocId)}>
            <Plus className="h-4 w-4" />
            New Chat
          </Button>
          {prefix === "/reader" && (
            <Button variant="outline" onClick={() => navigate(`${prefix}/query/studio${selectedKb ? `?kb=${selectedKb}` : ""}`)}>
              Quick Single Query
            </Button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-confidence-low">{error}</p>}
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading chats...</p>
      ) : filteredChats.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center">
          <MessageSquare className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground">No chats yet for this scope.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredChats.map((chat) => (
            <div key={chat.chat_id} className="rounded-lg border bg-card p-4 flex items-center gap-3">
              <button
                className="text-left flex-1 min-w-0"
                onClick={() => navigate(`${prefix}/query/chats/${chat.chat_id}`)}
              >
                <p className="font-medium truncate">{chat.title}</p>
                <p className="text-xs text-muted-foreground">
                  {chat.message_count} messages · {chat.kb_id ?? "no KB"} · {chat.doc_scope === "specific" ? `doc:${(chat.doc_ids ?? []).join(",")}` : "all docs"} · {new Date(chat.updated_at).toLocaleString()}
                </p>
              </button>
              <Button size="icon" variant="ghost" onClick={() => deleteChat(chat.chat_id)} title="Delete chat">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
