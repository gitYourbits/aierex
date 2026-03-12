import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { threadService } from "@/services/threadService";
import { apiClient } from "@/services/apiClient";
import { authService } from "@/services/authService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Thread, Knowledgebase, KBDocument } from "@/types";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MessageSquare, Plus, Search, CheckCircle, XCircle, Clock, Tag } from "lucide-react";

function ThreadCard({
  thread,
  onClick,
  kbNameMap,
}: {
  thread: Thread;
  onClick: () => void;
  kbNameMap: Map<string, string>;
}) {
  const priorityColor = {
    low: "bg-muted text-muted-foreground",
    medium: "bg-confidence-med-bg text-confidence-med",
    high: "bg-drift-warning-bg text-drift-warning",
    critical: "bg-confidence-low-bg text-confidence-low",
  }[thread.metadata.priority];

  return (
    <div onClick={onClick} className="rounded-xl border bg-card p-5 cursor-pointer card-hover space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h3 className="font-semibold text-foreground leading-snug flex-1">{thread.title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", priorityColor)}>
            {thread.metadata.priority}
          </span>
          <ThreadStatusPill status={thread.status} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {thread.tags.slice(0, 5).map((tag) => (
          <span key={tag} className="flex items-center gap-1 text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
            <Tag className="h-2.5 w-2.5" />{tag}
          </span>
        ))}
      </div>
      {(thread.kb_ids.length > 0 || thread.metadata.references?.chat_id) && (
        <p className="text-xs text-muted-foreground">
          Linked: {thread.kb_ids.length > 0 ? `KBs (${thread.kb_ids.map((kbId) => kbNameMap.get(kbId) ?? kbId).join(", ")})` : "No KB"}
          {thread.metadata.references?.chat_id ? ` · Chat ${thread.metadata.references.chat_id}` : ""}
          {(thread.metadata.references?.referenced_doc_ids ?? []).length > 0 ? ` · ${thread.metadata.references?.referenced_doc_ids?.length} linked document(s)` : ""}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
        <span className="flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" />{thread.message_count} messages</span>
        <span className="flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5 text-confidence-high" />{thread.validation_count} validated</span>
        <span className="flex items-center gap-1"><XCircle className="h-3.5 w-3.5 text-confidence-low" />{thread.rejection_count} rejected</span>
        <span className="flex items-center gap-1 ml-auto"><Clock className="h-3.5 w-3.5" />{new Date(thread.updated_at).toLocaleDateString()}</span>
        <span>by {thread.created_by_name}</span>
      </div>
      {thread.resolution_note && (
        <div className="bg-confidence-high-bg text-confidence-high text-xs p-2.5 rounded-lg">
          ✓ {thread.resolution_note}
        </div>
      )}
    </div>
  );
}

export default function CommunityPage({ mode = "reader" }: { mode?: "author" | "reader" }) {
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
  const basePath = mode === "author" ? "/author/community" : "/reader/community";

  const user = authService.getCurrentUser();
  const kbNameMap = useMemo(() => new Map(kbs.map((kb) => [kb.kb_id, kb.name])), [kbs]);
  useEffect(() => {
    const loader = mode === "reader" ? apiClient.get<Thread[]>("/feed/threads") : threadService.list();
    loader
      .then((data) => setThreads(data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load threads."))
      .finally(() => setLoading(false));
    knowledgebaseService
      .list()
      .then((items) => setKbs(items))
      .catch(() => setKbs([]));
  }, [mode, user.user_id]);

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

  const visibleThreads = useMemo(() => {
    if (mode !== "author") {
      return threads;
    }
    const manageableKbIds = new Set(kbs.map((kb) => kb.kb_id));
    return threads.filter((item) => item.created_by === user.user_id || item.kb_ids.some((kbId) => manageableKbIds.has(kbId)));
  }, [kbs, mode, threads, user.user_id]);

  const filtered = visibleThreads.filter((t) => {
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
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{mode === "author" ? "Author Community" : "Community Threads"}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {mode === "author"
              ? "Discussions connected to your authored knowledge and contested claims."
              : "Personalized and trending discussions across knowledge threads."}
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
            <ThreadCard
              key={t.thread_id}
              thread={t}
              kbNameMap={kbNameMap}
              onClick={() => navigate(`${basePath}/${t.thread_id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
