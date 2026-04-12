import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";
import { MessageCircle, PanelRightClose, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useShellChrome } from "@/contexts/ShellChromeContext";
import { subscriptionService } from "@/services/subscriptionService";
import { categoryService } from "@/services/categoryService";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import type { CategoryOption, Subscription } from "@/types";

export function RightSidebar() {
  const { toggleHomeRightSidebar } = useShellChrome();
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>([]);
  const navigate = useNavigate();
  const scrollRef = useScrollbarReveal<HTMLElement>();

  useEffect(() => {
    subscriptionService.list().then(setSubscriptions).catch(() => []);
  }, []);

  useEffect(() => {
    categoryService
      .list()
      .then(setCategoryOptions)
      .catch(() => setCategoryOptions(BUILTIN_CATEGORY_FALLBACK));
  }, []);

  return (
    <aside
      ref={scrollRef}
      className="hidden lg:flex flex-col w-72 shrink-0 min-h-0 border-l bg-sidebar text-sidebar-foreground p-4 space-y-6 overflow-y-auto scrollbar-reveal"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-sidebar-border shrink-0">
        <span className="text-xs font-medium text-sidebar-foreground/90">Home panel</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-sidebar-foreground"
          aria-label="Hide right sidebar"
          title="Hide right sidebar"
          onClick={() => toggleHomeRightSidebar()}
        >
          <PanelRightClose className="h-4 w-4" />
        </Button>
      </div>
      <section className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-primary" />
          <h2 className="font-medium text-sm">Ask AI</h2>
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
          <h2 className="font-medium text-sm">Publishers you follow</h2>
        </div>
        <div className="space-y-2">
          {subscriptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Subscribe to publishers from a desk or from publisher cards on your home feed.
            </p>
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
                    <p className="text-xs text-muted-foreground truncate">
                      Public desks from this publisher rank higher in your Home feed.
                    </p>
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/public/authors/${sub.author_id}`)}
                >
                  View site
                </Button>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 space-y-3">
        <h2 className="font-medium text-sm">Categories</h2>
        <p className="text-xs text-muted-foreground">Filter your Home feed (same as top chips &amp; sidebar).</p>
        <div className="flex flex-wrap gap-2">
          {(categoryOptions.length ? categoryOptions : BUILTIN_CATEGORY_FALLBACK).slice(0, 8).map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => navigate(`/home?category=${encodeURIComponent(c.slug)}`)}
              className="text-xs rounded-full border bg-background px-3 py-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {c.label}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}
