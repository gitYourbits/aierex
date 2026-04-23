import { useEffect, useState } from "react";
import { useFirstVisitHint } from "@/hooks/useFirstVisitHint";
import { useNavigate, useSearchParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { threadService } from "@/services/threadService";
import { authService } from "@/services/authService";
import type { Knowledgebase, Thread } from "@/types";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { KbStudioCard } from "@/components/knowledgebase/KbStudioCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Database, Plus, Search, MessageSquare } from "lucide-react";

export default function KnowledgebasesPage() {
  const { show: showDesksHint, dismiss: dismissDesksHint } = useFirstVisitHint(
    "expertease.ui.hint.desks.v1",
  );
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const navigate = useNavigate();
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
        if (canCreate) {
          const data = await knowledgebaseService.list({ scope: "owned" });
          if (!cancelled) {
            const ownedOnly = (data ?? []).filter((kb) => kb.owner_id === user.user_id);
            setKbs(ownedOnly);
            setError(null);
          }
          const threadRows = await threadService.list().catch(() => []);
          if (!cancelled) {
            setThreads(threadRows);
          }
        } else {
          const data = await knowledgebaseService.getPublicKnowledgebases(queryParam);
          if (!cancelled) {
            setKbs(data);
            setError(null);
          }
        }
      } catch (err) {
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
  }, [canCreate, queryParam, user.user_id]);

  const filtered = kbs.filter((kb) => {
    const matchesSearch = kb.name.toLowerCase().includes(search.toLowerCase()) ||
      kb.domain.toLowerCase().includes(search.toLowerCase()) ||
      kb.description.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || kb.status === statusFilter;
    return matchesSearch && matchesStatus;
  });
  const listedDesks = canCreate ? filtered.filter((kb) => !kb.platform_unlisted) : filtered;
  const unlistedDesks = canCreate ? filtered.filter((kb) => Boolean(kb.platform_unlisted)) : [];
  const threadMatches = canCreate && search.trim()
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
          <h1 className="text-2xl font-medium text-foreground">Desks</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {canCreate
              ? "Manage your knowledge desks—document collections on your site."
              : "Explore published desks, search by topic, and jump into queries."}
          </p>
          {canCreate ? (
            <p className="text-sm font-medium mt-2 text-blue-600 dark:text-emerald-400">
              Share your desks with your target audience on your favorite social media platforms to grow faster and accelerate your earnings; use the Post/Share action on every desk page.
            </p>
          ) : null}
          {showDesksHint ? (
            <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-sm text-muted-foreground max-w-3xl">
              <span>
                {canCreate
                  ? "Listed desks appear in discovery; unlisted ones stay on this page only—open a card to upload or review sources."
                  : "Open a desk to subscribe, save, or start a chat from its page."}
              </span>
              <button
                type="button"
                onClick={dismissDesksHint}
                className="text-xs font-medium text-primary shrink-0 self-end sm:self-auto hover:underline"
              >
                Got it
              </button>
            </div>
          ) : null}
        </div>
        {canCreate && (
          <Button onClick={() => navigate("/knowledgebases/new")} className="gap-2">
            <Plus className="h-4 w-4" />
            New desk
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-confidence-low">{error}</p>}

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search desks..."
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
          title="No desks found"
          description={canCreate ? "Try adjusting your search or filters, or create a new desk." : "Try adjusting your search or browse trending published desks."}
          action={canCreate ? { label: "Create desk", onClick: () => navigate("/knowledgebases/new") } : undefined}
        />
      ) : (
        !canCreate ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {listedDesks.map((kb) => (
              <KbStudioCard
                key={kb.kb_id}
                kb={kb}
                showPublisherAvatar
                onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-10">
            {unlistedDesks.length > 0 ? (
              <section className="space-y-3">
                <div>
                  <h2 className="text-lg font-medium text-foreground">Unlisted</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Only you can see these desks. They stay out of feeds and public discovery until you list them again.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {unlistedDesks.map((kb) => (
                    <KbStudioCard
                      key={kb.kb_id}
                      kb={kb}
                      showPublisherAvatar={false}
                      onClick={() => navigate(`/knowledgebases/${kb.kb_id}/manage`)}
                    />
                  ))}
                </div>
              </section>
            ) : null}
            {listedDesks.length > 0 ? (
              <section className="space-y-3">
                <div>
                  <h2 className="text-lg font-medium text-foreground">
                    {unlistedDesks.length > 0 ? "Listed on platform" : "Your desks"}
                  </h2>
                  {unlistedDesks.length > 0 ? (
                    <p className="text-sm text-muted-foreground mt-1">
                      Visible to readers according to your desk visibility settings.
                    </p>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {listedDesks.map((kb) => (
                    <KbStudioCard
                      key={kb.kb_id}
                      kb={kb}
                      showPublisherAvatar={false}
                      onClick={() => navigate(`/knowledgebases/${kb.kb_id}/manage`)}
                    />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )
      )}
      {canCreate && search.trim() && (
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <div>
            <h2 className="font-medium text-foreground">Matching Discussions</h2>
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
                  onClick={() => navigate(`/community/${thread.thread_id}`)}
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
