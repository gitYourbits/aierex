import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { threadService } from "@/services/threadService";
import { authService } from "@/services/authService";
import type { Knowledgebase, Thread } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Database, Plus, Search, FileText, Zap, Clock, MessageSquare } from "lucide-react";

const STATUS_COLORS: Record<string, string> = {
  active: "bg-confidence-high-bg text-confidence-high",
  indexing: "bg-confidence-med-bg text-confidence-med",
  draft: "bg-muted text-muted-foreground",
  error: "bg-confidence-low-bg text-confidence-low",
};

function KBCard({ kb, onClick }: { kb: Knowledgebase; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      className="rounded-xl border bg-card p-5 cursor-pointer card-hover space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="font-semibold text-foreground truncate">{kb.name}</h3>
            <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", STATUS_COLORS[kb.status])}>
              {kb.status}
            </span>
          </div>
          <p className="text-sm text-muted-foreground line-clamp-2">{kb.description}</p>
        </div>
        <TrustBadge tier={kb.trust_tier} score={kb.trust_score} showScore size="sm" />
      </div>

      <ConfidenceMeter confidence={kb.trust_score / 100} showValue={false} size="sm" />

      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <FileText className="h-3.5 w-3.5" />
          {kb.doc_count} docs
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Zap className="h-3.5 w-3.5" />
          {kb.query_count.toLocaleString()} queries
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          {new Date(kb.last_activity).toLocaleDateString()}
        </div>
        <span className="ml-auto text-xs text-muted-foreground">{kb.domain}</span>
      </div>

      <div className="flex flex-wrap gap-1">
        {kb.is_subscribed && (
          <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
            subscribed
          </span>
        )}
        {kb.tags.includes("seeded") && (
          <span className="text-xs bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full dark:bg-amber-950/20 dark:text-amber-200">
            demo
          </span>
        )}
        {kb.tags.slice(0, 4).map((tag) => (
          <span key={tag} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
            {tag}
          </span>
        ))}
        {kb.tags.length > 4 && (
          <span className="text-xs text-muted-foreground">+{kb.tags.length - 4}</span>
        )}
      </div>
    </div>
  );
}

export default function KnowledgebasesPage() {
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = location.pathname.startsWith("/author") ? "/author" : "/reader";
  const [searchParams] = useSearchParams();
  const queryParam = searchParams.get("q") ?? "";
  const user = authService.getCurrentUser();
  const canCreate = user.role === "author" || user.role === "expert" || user.role === "admin";

  useEffect(() => {
    const q = searchParams.get("q");
    if (q) {
      setSearch(q);
    }
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const data = await knowledgebaseService.list();
        if (!cancelled) {
          setKbs(data);
          setError(null);
        }
        if (prefix === "/author") {
          const threadRows = await threadService.list().catch(() => []);
          if (!cancelled) {
            setThreads(threadRows);
          }
        } else if (!cancelled) {
          setThreads([]);
        }
      } catch (err) {
        if (prefix === "/reader") {
          try {
            const data = await knowledgebaseService.getPublicKnowledgebases(queryParam);
            if (!cancelled) {
              setKbs(data);
              setError(null);
            }
            return;
          } catch {
            // Fall through to surface the original authenticated call error.
          }
        }
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load knowledgebases.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [prefix, queryParam]);

  const filtered = kbs.filter((kb) => {
    const matchesSearch = kb.name.toLowerCase().includes(search.toLowerCase()) ||
      kb.domain.toLowerCase().includes(search.toLowerCase()) ||
      kb.description.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || kb.status === statusFilter;
    return matchesSearch && matchesStatus;
  });
  const threadMatches = prefix === "/author" && search.trim()
    ? threads.filter((thread) => {
        const needle = search.toLowerCase();
        return (
          thread.title.toLowerCase().includes(needle) ||
          thread.tags.some((tag) => tag.toLowerCase().includes(needle))
        );
      })
    : [];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Knowledgebases</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {prefix === "/author"
              ? "Manage your published knowledge repositories and document collections."
              : "Explore published knowledgebases, search by topic, and jump into queries."}
          </p>
        </div>
        {canCreate && prefix === "/author" && (
          <Button onClick={() => navigate(`${prefix}/knowledgebases/new`)} className="gap-2">
            <Plus className="h-4 w-4" />
            New Knowledgebase
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-confidence-low">{error}</p>}

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search KBs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex gap-2">
          {["all", "active", "indexing", "draft", "error"].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={cn(
                "px-3 h-9 text-sm rounded-lg border transition-colors capitalize",
                statusFilter === s
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background text-muted-foreground border-border hover:bg-muted"
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <SkeletonList count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Database}
          title="No knowledgebases found"
          description={prefix === "/author" ? "Try adjusting your search or filters, or create a new knowledgebase." : "Try adjusting your search or browse trending published knowledge."}
          action={canCreate && prefix === "/author" ? { label: "Create Knowledgebase", onClick: () => navigate(`${prefix}/knowledgebases/new`) } : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((kb) => (
            <KBCard key={kb.kb_id} kb={kb} onClick={() => navigate(`${prefix}/knowledgebases/${kb.kb_id}`)} />
          ))}
        </div>
      )}
      {prefix === "/author" && search.trim() && (
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <div>
            <h2 className="font-semibold text-foreground">Matching Discussions</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Search results here are limited to discussions tied to your owned work.
            </p>
          </div>
          {threadMatches.length === 0 ? (
            <p className="text-sm text-muted-foreground">No related discussions matched this search.</p>
          ) : (
            <div className="space-y-2">
              {threadMatches.slice(0, 6).map((thread) => (
                <button
                  key={thread.thread_id}
                  type="button"
                  onClick={() => navigate(`/author/community/${thread.thread_id}`)}
                  className="w-full rounded-lg border bg-background p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{thread.title}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {thread.status} · {thread.message_count} messages · {thread.tags.slice(0, 3).join(", ") || "discussion"}
                      </p>
                    </div>
                    <MessageSquare className="h-4 w-4 text-muted-foreground shrink-0" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
