import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "@/services/apiClient";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase, LinkedAuthor, Thread } from "@/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import {
  Compass,
  TrendingUp,
  Users,
  Database,
  MessageSquare,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import { resolveMediaUrl } from "@/utils/mediaUrl";

type PublicLandingData = {
  hot_kbs: Knowledgebase[];
  hot_authors: LinkedAuthor[];
  discussion_topics: Array<{ topic: string; score: number }>;
};

export default function AuthorExplorePage() {
  const navigate = useNavigate();
  const [landing, setLanding] = useState<PublicLandingData>({ hot_kbs: [], hot_authors: [], discussion_topics: [] });
  const [publicKbs, setPublicKbs] = useState<Knowledgebase[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      knowledgebaseService.getPublicLanding().catch(() => ({ hot_kbs: [], hot_authors: [], discussion_topics: [] })),
      knowledgebaseService.getPublicKnowledgebases().catch(() => []),
      apiClient.get<Thread[]>("/feed/threads").catch(() => []),
    ])
      .then(([landingData, kbRows, threadRows]) => {
        setLanding(landingData);
        setPublicKbs(kbRows);
        setThreads(threadRows);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load platform explore data."))
      .finally(() => setLoading(false));
  }, []);

  const trendingThreads = useMemo(
    () =>
      threads
        .slice()
        .sort((a, b) => (b.message_count + b.validation_count) - (a.message_count + a.validation_count))
        .slice(0, 6),
    [threads],
  );

  const domainSummary = useMemo(() => {
    const counts = new Map<string, number>();
    publicKbs.forEach((kb) => {
      if (!kb.domain) return;
      counts.set(kb.domain, (counts.get(kb.domain) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [publicKbs]);

  const summaryCards = useMemo(
    () => [
      {
        label: "Public desks",
        value: publicKbs.length,
        icon: Database,
        hint: "Published desks available for platform-wide discovery.",
      },
      {
        label: "Trending publishers",
        value: landing.hot_authors.length,
        icon: Users,
        hint: "Publishers currently drawing the most platform attention.",
      },
      {
        label: "Active experience desks",
        value: threads.length,
        icon: MessageSquare,
        hint: "Open and evolving discussions across the platform.",
      },
      {
        label: "Hot Topics",
        value: landing.discussion_topics.length,
        icon: Sparkles,
        hint: "Recurring themes shaping the platform conversation.",
      },
    ],
    [landing.discussion_topics.length, landing.hot_authors.length, publicKbs.length, threads.length],
  );

  if (loading) {
    return <div className="max-w-6xl mx-auto px-4 py-6"><SkeletonList count={6} /></div>;
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-8">
      <section className="rounded-3xl border bg-card/80 p-6 md:p-8 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
              <Compass className="h-3.5 w-3.5" />
              Publisher Explore
            </div>
            <h1 className="mt-4 text-3xl font-medium tracking-tight">See the platform beyond your own workspace</h1>
            <p className="mt-3 text-sm text-muted-foreground md:text-base">
              Track platform-wide momentum across publishers, desks, and community discussions. This surface is intentionally
              read-only so you can explore the wider ecosystem without affecting your own publishing operations.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/community")}>
              Open community
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("/trust")}>
              Trust view
            </Button>
          </div>
        </div>
      </section>

      {error && <p className="text-sm text-confidence-low">{error}</p>}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <div key={card.label} className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{card.label}</p>
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <card.icon className="h-4.5 w-4.5 text-primary" />
              </div>
            </div>
            <p className="mt-4 text-3xl font-medium">{card.value}</p>
            <p className="mt-2 text-xs text-muted-foreground">{card.hint}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="xl:col-span-2 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-medium">Trending desks</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Published desks drawing the most query and discovery momentum across the platform.
              </p>
            </div>
            <TrendingUp className="h-4.5 w-4.5 text-primary" />
          </div>
          {landing.hot_kbs.length === 0 ? (
            <EmptyState
              title="No trending desks yet"
              description="Platform-wide discovery will appear here once published desk activity grows."
            />
          ) : (
            <div className="space-y-3">
              {landing.hot_kbs.slice(0, 6).map((kb) => (
                <button
                  key={kb.kb_id}
                  type="button"
                  onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                  className="w-full rounded-xl border bg-background p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium truncate">{kb.name}</p>
                        <Badge variant="outline" className="text-[10px] capitalize">{kb.status}</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{kb.description}</p>
                      <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                        <span>{kb.domain}</span>
                        <span>{kb.query_count} queries</span>
                        <span>{kb.doc_count} docs</span>
                        <span>by {kb.owner_name}</span>
                      </div>
                    </div>
                    <TrustBadge tier={kb.trust_tier} score={kb.trust_score} size="sm" showScore />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-medium">Trending publishers</h2>
              <p className="text-sm text-muted-foreground mt-1">Publishers currently leading discovery and trust visibility.</p>
            </div>
            <Users className="h-4.5 w-4.5 text-primary" />
          </div>
          {landing.hot_authors.length === 0 ? (
            <EmptyState title="No publisher trends yet" description="Top publishers will appear here as platform activity grows." />
          ) : (
            <div className="space-y-3">
              {landing.hot_authors.slice(0, 6).map((author) => (
                <div key={author.author_id} className="rounded-xl border bg-background p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-primary flex items-center justify-center shrink-0 overflow-hidden">
                      {resolveMediaUrl(author.avatar_url) ? (
                        <img src={resolveMediaUrl(author.avatar_url)} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <span className="text-xs font-medium text-white">{author.name?.[0] ?? "A"}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{author.name}</p>
                      <AuthorReputationSubline score={author.trust_score} className="mt-1" />
                      {author.bio ? (
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{author.bio}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground truncate mt-1">{author.domain}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {(author.desk_count ?? 0) > 0 && <span>{author.desk_count} desks</span>}
                    <span>{author.document_count ?? author.doc_count ?? 0} docs</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-medium">Trending discussions</h2>
              <p className="text-sm text-muted-foreground mt-1">Active discussion threads across the platform right now.</p>
            </div>
            <MessageSquare className="h-4.5 w-4.5 text-primary" />
          </div>
          {trendingThreads.length === 0 ? (
            <EmptyState title="No thread trends yet" description="Platform-wide discussions will appear here once they pick up momentum." />
          ) : (
            <div className="space-y-3">
              {trendingThreads.map((thread) => (
                <button
                  key={thread.thread_id}
                  type="button"
                  onClick={() => navigate(`/community/${thread.thread_id}`)}
                  className="w-full rounded-xl border bg-background p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{thread.title}</p>
                      <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                        <span>{thread.message_count} messages</span>
                        <span>{thread.validation_count} validations</span>
                        <span>{thread.participant_count} participants</span>
                        <span>by {thread.created_by_name}</span>
                      </div>
                    </div>
                    <ThreadStatusPill status={thread.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-medium">Platform Summary</h2>
              <p className="text-sm text-muted-foreground mt-1">High-signal patterns helping publishers understand the broader ecosystem.</p>
            </div>
            <Sparkles className="h-4.5 w-4.5 text-primary" />
          </div>
          <div className="space-y-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Leading Domains</p>
              <div className="flex flex-wrap gap-2">
                {domainSummary.length === 0 ? (
                  <span className="text-sm text-muted-foreground">No domain concentration data yet.</span>
                ) : (
                  domainSummary.map(([domain, count]) => (
                    <Badge key={domain} variant="outline" className="px-3 py-1">
                      {domain} · {count}
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Hot Topics</p>
              <div className="flex flex-wrap gap-2">
                {landing.discussion_topics.length === 0 ? (
                  <span className="text-sm text-muted-foreground">No topic momentum yet.</span>
                ) : (
                  landing.discussion_topics.slice(0, 8).map((topic) => (
                    <Badge key={topic.topic} variant="secondary" className="px-3 py-1">
                      {topic.topic}
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border bg-background p-4">
              <p className="text-sm font-medium">Explore the platform, then return to your publishing work with better context.</p>
              <p className="text-xs text-muted-foreground mt-1">
                This page is intentionally broader than the publisher dashboard: it helps you understand where platform
                attention, trust, and discussion energy are moving overall.
              </p>
              <Button variant="ghost" size="sm" className="mt-3 px-0" onClick={() => navigate("/home")}>
                Back to your dashboard
                <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
