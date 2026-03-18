import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { threadService } from "@/services/threadService";
import { apiClient } from "@/services/apiClient";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Thread, Knowledgebase, KBDocument } from "@/types";
import { DiscussionThreadCard } from "@/components/shared/DiscussionThreadCard";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MessageSquare, Plus, Search } from "lucide-react";

/**
 * Combined public discussions/threads page. Same view as the Discussions section
 * on the Home feed: platform-wide threads for the current tenant. Accessible from
 * Social → Discussions in the sidebar.
 */
export default function CommunityPage() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [docs, setDocs] = useState<KBDocument[]>([]);
  const [selectedKbId, setSelectedKbId] = useState("");
  const [selectedDocId, setSelectedDocId] = useState("");
  const [referenceNote, setReferenceNote] = useState("");
  const navigate = useNavigate();
  const basePath = "/community";

  useEffect(() => {
    apiClient
      .get<Thread[]>("/feed/threads")
      .then((data) => setThreads(data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load threads."))
      .finally(() => setLoading(false));
    knowledgebaseService
      .list()
      .then((items) => setKbs(items))
      .catch(() => setKbs([]));
  }, []);

  useEffect(() => {
    if (!selectedKbId) {
      setDocs([]);
      setSelectedDocId("");
      return;
    }
    knowledgebaseService
      .getDocuments(selectedKbId)
      .then((items) => setDocs(items))
      .catch(() => setDocs([]));
  }, [selectedKbId]);

  const filtered = threads.filter((t) => {
    const matchesSearch = t.title.toLowerCase().includes(search.toLowerCase()) || t.tags.some((tag) => tag.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    try {
      const payload: Partial<Thread> = {
        title: newTitle,
        kb_ids: selectedKbId ? [selectedKbId] : [],
        tags: ["community"],
        metadata: {
          priority: "medium",
          references: {
            referenced_doc_ids: selectedDocId ? [selectedDocId] : [],
            reference_note: referenceNote.trim() || undefined,
          },
        },
      };
      const thread = await threadService.createThread(payload);
      setThreads((prev) => [thread, ...prev]);
      setShowCreate(false);
      setNewTitle("");
      setSelectedKbId("");
      setSelectedDocId("");
      setReferenceNote("");
      navigate(`${basePath}/${thread.thread_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create thread.");
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-bold text-foreground">Discussions</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Platform-wide discussions and threads. Same view as the Discussions section on your Home feed.
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="gap-2"><Plus className="h-4 w-4" />New Thread</Button>
      </div>
      {error && <p className="text-sm text-confidence-low">{error}</p>}

      {showCreate && (
        <div className="rounded-xl border bg-card p-5 space-y-3 animate-fade-in">
          <h3 className="font-semibold">Create New Thread</h3>
          <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Thread title — describe the claim or dispute..." />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <select
              className="w-full border rounded px-3 py-2 bg-background text-sm"
              value={selectedKbId}
              onChange={(e) => setSelectedKbId(e.target.value)}
            >
              <option value="">Optional: Reference knowledgebase</option>
              {kbs.map((kb) => (
                <option key={kb.kb_id} value={kb.kb_id}>
                  {kb.name}
                </option>
              ))}
            </select>
            <select
              className="w-full border rounded px-3 py-2 bg-background text-sm"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={!selectedKbId}
            >
              <option value="">Optional: Reference specific document</option>
              {docs.map((doc) => (
                <option key={doc.doc_id} value={doc.doc_id}>
                  {doc.title}
                </option>
              ))}
            </select>
            <Input
              value={referenceNote}
              onChange={(e) => setReferenceNote(e.target.value)}
              placeholder="Optional: caveat / claim reference note"
            />
          </div>
          <div className="flex gap-2">
            <Button onClick={handleCreate} disabled={!newTitle.trim()}>Create Thread</Button>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search threads..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-9" />
        </div>
        <div className="flex gap-2 flex-wrap">
          {["all", "open", "contested", "resolved", "closed"].map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={cn("px-3 h-9 text-sm rounded-lg border transition-colors capitalize",
                statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:bg-muted"
              )}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? <SkeletonList count={4} /> : filtered.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No threads found" description="Be the first to open a discussion thread." action={{ label: "Create Thread", onClick: () => setShowCreate(true) }} />
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <DiscussionThreadCard
              key={t.thread_id}
              thread={t}
              onClick={() => navigate(`${basePath}/${t.thread_id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
