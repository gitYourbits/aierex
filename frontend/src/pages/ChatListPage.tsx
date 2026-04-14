import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { chatService } from "@/services/chatService";
import { useInvalidateChatsList } from "@/hooks/queries/chats";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { authService } from "@/services/authService";
import type { Knowledgebase, KBDocument } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageSquare, Plus, FileText } from "lucide-react";

export default function ChatListPage() {
  const navigate = useNavigate();
  const invalidateChatsList = useInvalidateChatsList();
  const [searchParams] = useSearchParams();
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedKb, setSelectedKb] = useState<string>("");
  const [availableDocs, setAvailableDocs] = useState<KBDocument[]>([]);
  const [docScope, setDocScope] = useState<"all" | "specific">("all");
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [deskSearch, setDeskSearch] = useState("");
  const kbFromQuery = searchParams.get("kb") ?? "";
  const user = authService.getCurrentUser();
  const normalizedRole = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;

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

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [tenantKbs, feedKbs] = await Promise.all([
          knowledgebaseService.list().catch(() => [] as Knowledgebase[]),
          knowledgebaseService.feed().catch(() => [] as Knowledgebase[]),
        ]);
        if (!cancelled) {
          // For authors/admins, list() can be tenant-scoped; merge with discovery feed to allow cross-platform linking.
          const merged = new Map<string, Knowledgebase>();
          for (const kb of [...tenantKbs, ...feedKbs]) {
            const id = String(kb.kb_id || "").trim();
            if (!id) continue;
            merged.set(id, kb);
          }
          const rows = [...merged.values()].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
          setKbs(rows);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load desks.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredKbs = useMemo(() => {
    const q = deskSearch.trim().toLowerCase();
    if (!q) return kbs;
    return kbs.filter((kb) =>
      `${kb.name || ""} ${kb.owner_name || ""} ${kb.domain || ""} ${(kb.tags || []).join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [kbs, deskSearch]);

  const createChat = async () => {
    try {
      const chat = await chatService.create({
        kb_id: selectedKb || undefined,
        title: title.trim() || undefined,
        doc_scope: docScope,
        doc_ids: docScope === "specific" && selectedDocId ? [selectedDocId] : [],
      });
      invalidateChatsList();
      navigate(`/chats/${chat.chat_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create chat.");
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-medium text-foreground">Chats</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Desk-focused conversations. Start a new chat from a desk or open an existing one from the left panel.
        </p>
      </div>

      <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
        <h2 className="font-medium text-foreground flex items-center gap-2">
          <Plus className="h-4 w-4 text-primary" />
          New chat
        </h2>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading desks…</p>
        ) : null}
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
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Desk</label>
            {kbFromQuery ? (
              <div className="h-9 px-3 py-2 rounded-md border bg-muted/50 text-sm flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                {kbs.find((kb) => kb.kb_id === selectedKb)?.name ?? selectedKb}
              </div>
            ) : (
              <div className="space-y-2">
                <Input
                  value={deskSearch}
                  onChange={(e) => setDeskSearch(e.target.value)}
                  placeholder="Search desks by name, publisher, or domain..."
                  className="h-9"
                />
                <select
                  className="w-full h-9 rounded-md border bg-background px-3 py-2 text-sm"
                  value={selectedKb}
                  onChange={(e) => setSelectedKb(e.target.value)}
                >
                  <option value="">Choose desk</option>
                  {filteredKbs.map((kb) => (
                    <option key={kb.kb_id} value={kb.kb_id}>
                      {kb.name}{normalizedRole === "author" || normalizedRole === "admin" ? ` · ${kb.owner_name || "Publisher"}` : ""}
                    </option>
                  ))}
                </select>
                {!loading && filteredKbs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No desks match your search.</p>
                ) : null}
              </div>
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

      <p className="text-xs text-muted-foreground flex items-center gap-2">
        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-primary" />
        Your conversations are listed in the left chat panel. Open one to continue, or start a new chat above.
      </p>
    </div>
  );
}
