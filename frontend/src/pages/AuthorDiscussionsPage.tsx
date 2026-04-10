import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Thread, Knowledgebase } from "@/types";
import { DiscussionThreadCard } from "@/components/shared/DiscussionThreadCard";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Input } from "@/components/ui/input";
import { MessageSquare, Search } from "lucide-react";

/**
 * Author Studio → Discussions: threads linked to this author's knowledge bases or reader chats on those KBs.
 */
export default function AuthorDiscussionsPage() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const navigate = useNavigate();

  const kbNameMap = useMemo(() => new Map(kbs.map((kb) => [kb.kb_id, kb.name])), [kbs]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      knowledgebaseService.feedThreads({ view: "author" }),
      knowledgebaseService.list({ scope: "owned" }),
    ])
      .then(([threadList, kbList]) => {
        setThreads(threadList);
        setKbs(kbList);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load discussions."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = threads.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      (t.body_preview ?? "").toLowerCase().includes(search.toLowerCase()) ||
      t.tags.some((tag) => tag.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-medium text-foreground tracking-tight">Discussions on your work</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
          Discussions that reference your knowledge bases or reader chats scoped to them — including platform-wide
          questions that surfaced from your content. This is separate from{" "}
          <span className="text-foreground font-medium">Social → Discussions</span> (what you joined as a reader) and{" "}
          <span className="text-foreground font-medium">Home → Discussions</span> (open exploration).
        </p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          {["all", "open", "contested", "resolved", "closed"].map((s) => (
            <button
              key={s}
              type="button"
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
          title="No discussions on your work yet"
          description="When readers link chats or discussions to your KBs, they will show up here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <DiscussionThreadCard
              key={t.thread_id}
              thread={t}
              kbNameMap={kbNameMap}
              detailed
              onClick={() => navigate(`/community/${t.thread_id}`, { state: { discussionBack: "/discussions" } })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
