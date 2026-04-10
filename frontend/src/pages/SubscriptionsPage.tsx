import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { subscriptionService } from "@/services/subscriptionService";
import type { Subscription } from "@/types";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { Bookmark, BookmarkCheck } from "lucide-react";

function formatDate(s: string | undefined) {
  if (!s) return "";
  const d = new Date(s);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

export default function SubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unsubscribingId, setUnsubscribingId] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    setError(null);
    subscriptionService
      .list()
      .then(setSubscriptions)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load subscriptions."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleUnsubscribe = async (authorId: string) => {
    if (unsubscribingId) return;
    setUnsubscribingId(authorId);
    try {
      await subscriptionService.unsubscribe(authorId);
      setSubscriptions((prev) => prev.filter((s) => s.author_id !== authorId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unsubscribe.");
    } finally {
      setUnsubscribingId(null);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-medium text-foreground">Subscriptions</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Authors you follow. Their public knowledgebases are boosted in your Home feed. Subscribe from any knowledge base page.
        </p>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <SkeletonList count={4} />
      ) : subscriptions.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No subscriptions yet"
          description="Subscribe to an author from a knowledge base page. Their content will appear higher in your Home feed."
          action={{
            label: "Go to Home",
            onClick: () => navigate("/home"),
          }}
        />
      ) : (
        <div className="space-y-3">
          {subscriptions.map((sub) => (
            <div
              key={sub.author_id}
              className="w-full rounded-xl border bg-card p-4 shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4 items-start"
            >
              <div className="flex flex-col items-center justify-center w-12 h-12 shrink-0 rounded-full bg-primary/10 text-primary">
                <BookmarkCheck className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Author channel</p>
                <p className="font-medium text-foreground mt-0.5">{sub.name}</p>
                <AuthorReputationSubline score={sub.reputation_score ?? 0} className="mt-1" />
                <span className="text-xs text-muted-foreground mt-2 block">
                  Subscribed {formatDate(sub.subscribed_at)}
                </span>
              </div>
              <div className="shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleUnsubscribe(sub.author_id)}
                  disabled={unsubscribingId === sub.author_id}
                >
                  {unsubscribingId === sub.author_id ? "Unsubscribing…" : "Unsubscribe"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
