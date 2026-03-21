import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageCircle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { subscriptionService } from "@/services/subscriptionService";
import type { Subscription } from "@/types";

const TRENDING_CATEGORIES = ["Career", "Relationships", "Health"];

export function RightSidebar() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    subscriptionService.list().then(setSubscriptions).catch(() => []);
  }, []);

  return (
    <aside className="hidden lg:flex flex-col w-72 shrink-0 border-l bg-sidebar text-sidebar-foreground p-4 space-y-6 overflow-y-auto">
      <section className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-primary" />
          <h2 className="font-semibold text-sm">Ask AI</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Get grounded answers from real experiences.
        </p>
        <Button size="sm" className="w-full" onClick={() => navigate("/chats")}>
          Start a Chat
        </Button>
      </section>

      <section className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <h2 className="font-semibold text-sm">Authors you follow</h2>
        </div>
        <div className="space-y-2">
          {subscriptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">Subscribe to authors from a knowledge base or Explore authors.</p>
          ) : (
            subscriptions.slice(0, 3).map((sub) => (
              <div
                key={sub.author_id}
                className="rounded-lg border bg-background p-3 text-left space-y-2"
              >
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium text-primary">
                    {sub.name?.charAt(0)?.toUpperCase() ?? "A"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{sub.name}</p>
                    <p className="text-xs text-muted-foreground truncate">Public KBs from this author rank higher in your Home feed.</p>
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/public/authors/${sub.author_id}`)}
                >
                  View channel
                </Button>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 space-y-3">
        <h2 className="font-semibold text-sm">Trending Categories</h2>
        <div className="flex flex-wrap gap-2">
          {TRENDING_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => navigate(`/home?category=${encodeURIComponent(cat)}`)}
              className="text-xs rounded-full border bg-background px-3 py-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {cat}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}
