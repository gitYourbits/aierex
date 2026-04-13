import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { threadService } from "@/services/threadService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Thread, Knowledgebase, KBDocument } from "@/types";
import { DiscussionThreadCard } from "@/components/shared/DiscussionThreadCard";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MessageSquare, Plus, Search } from "lucide-react";

/**
 * Social → Community: discussions you have participated in (started or replied).
 * Platform-wide discovery: Home feed → Discussions tab; short standalone posts: Social → Experience desks.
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

  const kbNameMap = useMemo(() => new Map(kbs.map((kb) => [kb.kb_id, kb.name])), [kbs]);

  useEffect(() => {
    setLoading(true);
    knowledgebaseService
      .feedThreads({ view: "social" })
      .then((data) => setThreads(data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load discussions."))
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
    const matchesSearch =
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      (t.body_preview ?? "").toLowerCase().includes(search.toLowerCase()) ||
      t.tags.some((tag) => tag.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    try {
      const thread = await threadService.createThread({
        title: newTitle.trim(),
        discussion_source: "community",
        kb_ids: selectedKbId ? [selectedKbId] : [],
        tags: selectedKbId ? ["community", "kb-linked"] : ["community"],
        metadata: {
          priority: "medium",
          references: {
            referenced_doc_ids: selectedDocId ? [selectedDocId] : [],
            reference_note: referenceNote.trim() || undefined,
          },
        },
      });
      setThreads((prev) => [thread, ...prev]);
      setShowCreate(false);
      setNewTitle("");
      setSelectedKbId("");
      setSelectedDocId("");
      setReferenceNote("");
      navigate(`${basePath}/${thread.thread_id}`, { state: { discussionBack: "/community" } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create discussion.");
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-medium text-foreground">Community</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl leading-relaxed">
            Conversations you&apos;ve joined — as starter or participant. To browse everything on the platform before
            joining, use{" "}
            <Link to="/home" className="text-primary font-medium hover:underline">
              Home feed → Discussions
            </Link>
            . For short standalone posts, use{" "}
            <Link to="/threads" className="text-primary font-medium hover:underline">
              Social → Experience desks
            </Link>
            .
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />
          Start discussion
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {showCreate && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-sm animate-fade-in">
          <h3 className="font-medium text-foreground">Start a discussion</h3>
          <p className="text-xs text-muted-foreground">
            Optional links to a desk or document. For ideas without desks, use experience desks instead.
          </p>
          <Input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Title — what are you opening for discussion?"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <select
              className="w-full border border-border rounded-md px-3 py-2 bg-background text-sm text-foreground"
              value={selectedKbId}
              onChange={(e) => setSelectedKbId(e.target.value)}
            >
              <option value="">Optional: link a desk</option>
              {kbs.map((kb) => (
                <option key={kb.kb_id} value={kb.kb_id}>
                  {kb.name}
                </option>
              ))}
            </select>
            <select
              className="w-full border border-border rounded-md px-3 py-2 bg-background text-sm text-foreground"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={!selectedKbId}
            >
              <option value="">Optional: link a document</option>
              {docs.map((doc) => (
                <option key={doc.doc_id} value={doc.doc_id}>
                  {doc.title}
                </option>
              ))}
            </select>
            <Input
              className="md:col-span-2"
              value={referenceNote}
              onChange={(e) => setReferenceNote(e.target.value)}
              placeholder="Optional context or claim note"
            />
          </div>
          <div className="flex gap-2">
            <Button onClick={handleCreate} disabled={!newTitle.trim()}>
              Create
            </Button>
            <Button variant="outline" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-9" />
        </div>
        <div className="flex gap-2 flex-wrap">
          {["all", "open", "contested", "resolved", "closed"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                "px-3 h-9 text-sm rounded-lg border transition-colors capitalize",
                statusFilter === s
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background text-muted-foreground border-border hover:bg-muted",
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonList count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No discussions yet"
          description="When you start or reply to a discussion, it appears here. Explore open topics from Home, or post from Social → Experience desks."
          action={{ label: "Go to Home", onClick: () => navigate("/home") }}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <DiscussionThreadCard
              key={t.thread_id}
              thread={t}
              kbNameMap={kbNameMap}
              detailed
              onClick={() => navigate(`${basePath}/${t.thread_id}`, { state: { discussionBack: "/community" } })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
