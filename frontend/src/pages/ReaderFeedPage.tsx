import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { subscriptionService } from "@/services/subscriptionService";
import type { Knowledgebase, Subscription } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Flame, Search, Sparkles } from "lucide-react";

export default function ReaderFeedPage() {
  const [items, setItems] = useState<Knowledgebase[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const navigate = useNavigate();

  useEffect(() => {
    knowledgebaseService.feed().then(setItems).catch(() => setItems([]));
    subscriptionService.list().then(setSubscriptions).catch(() => setSubscriptions([]));
  }, []);

  useEffect(() => {
    setSearch(searchParams.get("q") ?? "");
  }, [searchParams]);

  const filtered = useMemo(
    () =>
      items.filter((kb) =>
        `${kb.name} ${kb.description} ${kb.domain} ${kb.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase()),
      ),
    [items, search],
  );
  const trending = filtered
    .slice()
    .sort((a, b) => (b.query_count ?? 0) - (a.query_count ?? 0))
    .slice(0, 3);
  const personalized = filtered.filter((kb) => !trending.some((item) => item.kb_id === kb.kb_id));

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-medium">Desk feed</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Reader home for discovery. Explore platform-wide trending desks, publishers you subscribe to, and recommendations
          shaped by your activity.
        </p>
      </div>

      {subscriptions.length > 0 && (
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <div>
            <h2 className="font-medium">Subscriptions</h2>
            <p className="text-sm text-muted-foreground">
              Subscriptions boost published desks from those publishers in your feeds. They do not hide or gate public desks.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {subscriptions.slice(0, 6).map((item) => (
              <span key={item.author_id} className="text-xs rounded-full border bg-muted px-3 py-1 text-muted-foreground">
                {item.name}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search your feed..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {items.some((kb) => kb.tags.includes("seeded")) && (
        <div className="rounded-xl border border-amber-300/40 bg-amber-50/60 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
          Demo content is visible in this environment for testing. Seeded items are explicitly labeled so they can be removed cleanly for production cutover.
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-primary" />
          <h2 className="font-medium">Trending Platform-Wide</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {trending.map((kb) => (
            <button
              key={kb.kb_id}
              onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
              className="rounded-2xl border bg-card text-left p-5 card-hover space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium">{kb.name}</p>
                <span className="text-xs rounded-full bg-primary/10 text-primary px-2 py-1">Trending</span>
              </div>
              <p className="text-sm text-muted-foreground line-clamp-3">{kb.description}</p>
              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span>{kb.domain}</span>
                <span>{kb.query_count} queries</span>
                <span>{kb.doc_count} docs</span>
              </div>
              <p className="text-xs text-primary">{kb.ranking_reason_detail ?? kb.ranking_reason}</p>
            </button>
          ))}
          {trending.length === 0 && (
            <div className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
              No trending desks matched your current filter.
            </div>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="font-medium">For You</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {personalized.map((kb) => (
            <button
              key={kb.kb_id}
              onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
              className="rounded-xl border bg-card text-left p-5 card-hover space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{kb.name}</p>
                  <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{kb.description}</p>
                </div>
                {kb.is_subscribed && (
                  <span className="text-[11px] rounded-full bg-primary/10 text-primary px-2 py-1">Subscribed</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="text-xs rounded-full border bg-muted px-2.5 py-1">{kb.ranking_reason ?? "Recommended"}</span>
                {kb.tags.includes("seeded") && (
                  <span className="text-xs rounded-full border border-amber-300/50 bg-amber-100/70 px-2.5 py-1 text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                    Demo content
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>{kb.domain}</span>
                <span>{kb.query_count} queries</span>
              </div>
            </button>
          ))}
        </div>
        {personalized.length === 0 && (
          <div className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
            No desks matched your current feed filter. Try a broader search or explore community threads from the sidebar.
          </div>
        )}
      </section>

      {subscriptions.length === 0 && (
        <div className="rounded-xl border bg-card p-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-medium">Boost what you care about</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Subscribing to a publisher boosts their public desks in your feed and dashboard, but the broader public feed
              still remains open for discovery.
            </p>
          </div>
          <Button variant="outline" onClick={() => navigate("/knowledgebases")}>
            Explore all desks
          </Button>
        </div>
      )}
    </div>
  );
}
