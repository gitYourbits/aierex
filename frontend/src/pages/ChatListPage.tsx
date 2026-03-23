import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { ChatRoom, Knowledgebase, KBDocument } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SkeletonList } from "@/components/shared/StateComponents";
import { MessageSquare, Plus, Trash2, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

function formatDate(s: string) {
  const d = new Date(s);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
}

export default function ChatListPage() {
  const navigate = useNavigate();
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
    if (!selectedKb) return chats;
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
      navigate(`/chats/${chat.chat_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create chat.");
    }
  };

  const deleteChat = async (e: React.MouseEvent, chatId: string) => {
    e.stopPropagation();
    try {
      await chatService.remove(chatId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete chat.");
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Chats</h1>
        <p className="text-sm text-muted-foreground mt-1">
          KB-focused conversations. Start a new chat from a knowledgebase or open an existing one.
        </p>
      </div>

      {/* New chat card */}
      <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Plus className="h-4 w-4 text-primary" />
          New chat
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Optional title</label>
            <Input
              placeholder="e.g. Q&A on risk models"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-9"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Knowledge base</label>
            {kbFromQuery ? (
              <div className="h-9 px-3 py-2 rounded-md border bg-muted/50 text-sm flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                {kbs.find((kb) => kb.kb_id === selectedKb)?.name ?? selectedKb}
              </div>
            ) : (
              <select
                className="w-full h-9 rounded-md border bg-background px-3 py-2 text-sm"
                value={selectedKb}
                onChange={(e) => setSelectedKb(e.target.value)}
              >
                <option value="">Choose knowledge base</option>
                {kbs.map((kb) => (
                  <option key={kb.kb_id} value={kb.kb_id}>
                    {kb.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        {selectedKb && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Document scope</label>
              <select
                className="w-full h-9 rounded-md border bg-background px-3 py-2 text-sm"
                value={docScope}
                onChange={(e) => {
                  const next = e.target.value as "all" | "specific";
                  setDocScope(next);
                  if (next === "all") setSelectedDocId("");
                }}
              >
                <option value="all">All docs (smart filtering)</option>
                <option value="specific">Specific document</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Document</label>
              <select
                className="w-full h-9 rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-50"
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
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={createChat}
            className="gap-2"
            disabled={!selectedKb || (docScope === "specific" && !selectedDocId)}
          >
            <Plus className="h-4 w-4" />
            Start chat
          </Button>
          <Button variant="outline" onClick={() => navigate(`/chats/studio${selectedKb ? `?kb=${selectedKb}` : ""}`)}>
            Quick query (studio)
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {/* Chat list */}
      <div>
        <h2 className="font-semibold text-foreground mb-3 flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary" />
          Your chats
          {selectedKb && (
            <span className="text-xs font-normal text-muted-foreground">
              (filtered by KB)
            </span>
          )}
        </h2>
        {loading ? (
          <SkeletonList count={4} />
        ) : filteredChats.length === 0 ? (
          <div className="rounded-xl border bg-card p-10 text-center">
            <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground/60 mb-3" />
            <p className="text-sm text-muted-foreground">No chats yet.</p>
            <p className="text-xs text-muted-foreground mt-1">Create one above or open a KB from the Home feed and start a chat there.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredChats.map((chat) => (
              <div
                key={chat.chat_id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/chats/${chat.chat_id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(`/chats/${chat.chat_id}`);
                  }
                }}
                className={cn(
                  "w-full rounded-xl border bg-card p-4 text-left shadow-sm transition-colors",
                  "hover:border-primary/40 hover:bg-primary/5 flex items-center gap-3 cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring"
                )}
              >
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground truncate">{chat.title || "Untitled chat"}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {chat.kb_name ?? chat.kb_id ?? "No KB"} · {chat.message_count} messages · {formatDate(chat.updated_at)}
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={(e) => deleteChat(e, chat.chat_id)}
                  title="Delete chat"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
