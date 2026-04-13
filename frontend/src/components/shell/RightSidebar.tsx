import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePublisherApplicationMine } from "@/hooks/usePublisherApplicationMine";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";
import { MessageCircle, PanelRightClose, PenLine, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useShellChrome } from "@/contexts/ShellChromeContext";
import { cn } from "@/lib/utils";
import { subscriptionService } from "@/services/subscriptionService";
import { categoryService } from "@/services/categoryService";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import type { CategoryOption, Subscription } from "@/types";

/** Matches `KbStudioCard` horizontal hover wash (light / dark) for visual continuity with Home desk list. */
const PUBLISHER_CTA_SURFACE =
  "bg-[hsl(220_52%_94.8%)] dark:bg-[hsl(158_11%_13%)] border border-border/40 dark:border-border/30";

export function RightSidebar() {
  const { user, isAuthor, isAdmin } = useAuth();
  const { application: pubApp } = usePublisherApplicationMine(Boolean(user && !user.author_opted_in && !isAuthor && !isAdmin));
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
      className="hidden lg:flex flex-col h-full max-h-full w-72 shrink-0 min-h-0 border-l bg-sidebar text-sidebar-foreground p-4 space-y-6 overflow-y-auto scrollbar-reveal"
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

      {!user.author_opted_in ? (
        <section
          className={cn(
            "rounded-xl p-4 space-y-3 shadow-sm ring-1 ring-inset ring-foreground/[0.06] dark:ring-white/[0.06]",
            PUBLISHER_CTA_SURFACE,
          )}
          aria-labelledby="home-publisher-cta-title"
        >
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background/55 dark:bg-background/15">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            </div>
            <div className="min-w-0 space-y-1">
              <h2
                id="home-publisher-cta-title"
                className="text-[12px] font-semibold leading-snug tracking-tight text-[hsl(220_28%_16%)] dark:text-[hsl(158_20%_92%)]"
              >
                {pubApp ? "Your publisher application" : "Become a publisher and get paid for your expertise that you share on the platform"}
              </h2>
              <p className="text-[11px] leading-relaxed text-[hsl(220_22%_34%)]/95 dark:text-[hsl(158_12%_72%)]">
                {pubApp
                  ? "Status and team updates live in one place until you're approved."
                  : "One-time opt-in unlocks publisher workspace, desks, and your public publisher profile."}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="w-full gap-2 font-medium shadow-sm"
            onClick={() => navigate(pubApp ? "/publisher" : "/apply/publisher")}
          >
            <PenLine className="h-3.5 w-3.5 opacity-90" aria-hidden />
            {pubApp ? "Open application status" : "Apply to publish"}
          </Button>
        </section>
      ) : null}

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
