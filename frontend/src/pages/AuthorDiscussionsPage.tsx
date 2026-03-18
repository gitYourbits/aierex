import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { threadService } from "@/services/threadService";
import { authService } from "@/services/authService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Thread, Knowledgebase } from "@/types";
import { ThreadCard } from "@/components/shared/ThreadCard";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Input } from "@/components/ui/input";
import { MessageSquare, Search } from "lucide-react";

export default function AuthorDiscussionsPage() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const navigate = useNavigate();
  const user = authService.getCurrentUser();

  const kbNameMap = useMemo(() => new Map(kbs.map((kb) => [kb.kb_id, kb.name])), [kbs]);
  const myKbIds = useMemo(() => new Set(kbs.map((kb) => kb.kb_id)), [kbs]);

  useEffect(() => {
    Promise.all([threadService.list(), knowledgebaseService.list()])
      .then(([threadList, kbList]) => {
        setThreads(threadList);
        setKbs(kbList);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load discussions."))
      .finally(() => setLoading(false));
  }, []);

  const authorDiscussions = useMemo(() => {
    return threads.filter((t) => {
      const createdByMe = String(t.created_by) === String(user.user_id);
      const touchesMyKb = (t.kb_ids ?? []).some((kbId) => myKbIds.has(kbId));
      const mentionsMe =
        t.metadata?.references?.kb_author_id != null &&
        String(t.metadata.references.kb_author_id) === String(user.user_id);
      return createdByMe || touchesMyKb || mentionsMe;
    });
  }, [threads, user.user_id, myKbIds]);

  const filtered = authorDiscussions.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      t.tags.some((tag) => tag.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Author Discussions</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Discussions that start with your knowledge bases or mention you as the author.
        </p>
      </div>
      {error && <p className="text-sm text-confidence-low">{error}</p>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search discussions..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          {["all", "open", "contested", "resolved", "closed"].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 h-9 text-sm rounded-lg border transition-colors capitalize ${
                statusFilter === s
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background text-muted-foreground border-border hover:bg-muted"
              }`}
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
          description="Discussions tied to your knowledge bases or that mention you will appear here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <ThreadCard
              key={t.thread_id}
              thread={t}
              kbNameMap={kbNameMap}
              onClick={() => navigate(`/community/${t.thread_id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
