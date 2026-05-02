import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { categoryService } from "@/services/categoryService";
import { trustService } from "@/services/trustService";
import { likesService } from "@/services/likesService";
import { savedService } from "@/services/savedService";
import { useAuth } from "@/hooks/useAuth";
import type { ActivityItem, AuthorTrust, Knowledgebase, Thread } from "@/types";
import { Badge } from "@/components/ui/badge";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { DiscussionThreadCard } from "@/components/shared/DiscussionThreadCard";
import { AvatarOrInitial } from "@/components/shared/AvatarOrInitial";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import {
  ChevronRight,
  MessageSquare,
  Bookmark,
  Users,
  Zap,
  CheckCircle,
  ShieldCheck,
  Upload,
  AlertTriangle,
  Sparkles,
  Heart,
  ThumbsUp,
  ThumbsDown,
  MapPin,
  MessageCircleMore,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import type { CategoryOption } from "@/types";
import { KbStudioCard } from "@/components/knowledgebase/KbStudioCard";

const CATEGORY_ALL_LABEL = "All";

type HomeSection = "knowledgebases" | "discussions" | "authors";

/**
 * Home category chip ordering: "All" first, the curated "Information" desk tag
 * second (admin-curated discovery channel), then any other category in its
 * server-provided order. Centralised so the chip strip stays deterministic
 * across themes/devices.
 */
function orderHomeCategories<T extends { slug: string }>(items: T[]): T[] {
  if (items.length === 0) return items;
  const information = items.filter((c) => c.slug.toLowerCase() === "information");
  const rest = items.filter((c) => c.slug.toLowerCase() !== "information");
  return [...information, ...rest];
}

function formatDate(s: string | undefined) {
  if (!s) return "";
  const d = new Date(s);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "-");
}

function openConsultPrompt() {
  window.alert(
    "You can consult the publishers in-person if their work available on the platform isn't enough to get your answers. The feature is coming soon...",
  );
}

function activityIconForType(type: ActivityItem["type"]) {
  switch (type) {
    case "query":
      return Zap;
    case "thread":
      return MessageSquare;
    case "validation":
      return CheckCircle;
    case "upload":
      return Upload;
    case "dispute":
      return AlertTriangle;
    case "resolution":
      return ShieldCheck;
    default:
      return Sparkles;
  }
}

function typeLabelForActivity(type: ActivityItem["type"]) {
  switch (type) {
    case "query":
      return "Query";
    case "thread":
      return "Experience desk";
    case "validation":
      return "Validation";
    case "upload":
      return "Upload";
    case "dispute":
      return "Dispute";
    case "resolution":
      return "Resolution";
    default:
      return type;
  }
}

export default function HomeFeedPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const historyMode = searchParams.get("sort") === "history";

  const navigate = useNavigate();
  const { tenant, user } = useAuth();
  const { toast } = useToast();

  const categorySlug = (searchParams.get("category") ?? "").trim().toLowerCase();

  const [items, setItems] = useState<Knowledgebase[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [authors, setAuthors] = useState<AuthorTrust[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);

  const [historyItems, setHistoryItems] = useState<ActivityItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>([]);

  const [section, setSection] = useState<HomeSection>("knowledgebases");
  const [likeBusyKbId, setLikeBusyKbId] = useState<string | null>(null);
  const [saveBusyKbId, setSaveBusyKbId] = useState<string | null>(null);
  const [voteBusyKbId, setVoteBusyKbId] = useState<string | null>(null);

  useEffect(() => {
    setSearch(searchParams.get("q") ?? "");
  }, [searchParams]);

  useEffect(() => {
    categoryService
      .list()
      .then(setCategoryOptions)
      .catch(() => setCategoryOptions(BUILTIN_CATEGORY_FALLBACK));
  }, []);

  useEffect(() => {
    if (historyMode) return;
    setFeedLoading(true);
    void Promise.all([
      knowledgebaseService.feed(categorySlug ? { category: categorySlug } : undefined).catch(() => [] as Knowledgebase[]),
      knowledgebaseService
        .feedThreads({
          view: "explore",
          ...(categorySlug ? { category: categorySlug } : {}),
        })
        .catch(() => [] as Thread[]),
      trustService.getAuthorTrust({ discovery: true }).catch(() => [] as AuthorTrust[]),
    ]).then(([kbs, th, auth]) => {
      setItems(kbs);
      setThreads(th);
      setAuthors(auth);
    }).finally(() => setFeedLoading(false));
  }, [historyMode, tenant?.tenant_id, categorySlug]);

  useEffect(() => {
    if (!historyMode) return;
    setHistoryLoading(true);
    setHistoryItems([]);
    void trustService
      .getActivity()
      .then((rows) => setHistoryItems(rows))
      .catch(() => setHistoryItems([]))
      .finally(() => setHistoryLoading(false));
  }, [historyMode, tenant?.tenant_id]);

  const setCategoryInUrl = (slug: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const s = slug.trim().toLowerCase();
        if (!s || s === "all") next.delete("category");
        else next.set("category", s);
        return next;
      },
      { replace: true },
    );
  };

  const filteredKnowledgebases = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = items.filter((kb) =>
      `${kb.name} ${kb.description ?? ""} ${kb.domain ?? ""} ${(kb.tags ?? []).join(" ")}`.toLowerCase().includes(q),
    );
    list = [...list].sort(
      (a, b) =>
        (b.personalization_score ?? b.query_count ?? 0) - (a.personalization_score ?? a.query_count ?? 0),
    );
    return list;
  }, [items, search]);

  const handleFeedLike = async (e: React.MouseEvent, kb: Knowledgebase) => {
    e.preventDefault();
    e.stopPropagation();
    if (likeBusyKbId) return;
    setLikeBusyKbId(kb.kb_id);
    try {
      if (kb.is_liked) {
        await likesService.unlike(kb.kb_id);
        setItems((prev) => prev.map((k) => (k.kb_id === kb.kb_id ? { ...k, is_liked: false } : k)));
      } else {
        await likesService.like(kb.kb_id);
        setItems((prev) => prev.map((k) => (k.kb_id === kb.kb_id ? { ...k, is_liked: true } : k)));
      }
    } finally {
      setLikeBusyKbId(null);
    }
  };

  const handleFeedSave = async (e: React.MouseEvent, kb: Knowledgebase) => {
    e.preventDefault();
    e.stopPropagation();
    if (saveBusyKbId) return;
    setSaveBusyKbId(kb.kb_id);
    try {
      if (kb.is_saved) {
        await savedService.unsave(kb.kb_id);
        setItems((prev) => prev.map((k) => (k.kb_id === kb.kb_id ? { ...k, is_saved: false } : k)));
      } else {
        await savedService.save(kb.kb_id);
        setItems((prev) => prev.map((k) => (k.kb_id === kb.kb_id ? { ...k, is_saved: true } : k)));
      }
    } finally {
      setSaveBusyKbId(null);
    }
  };

  const handleFeedVote = async (e: React.MouseEvent, kb: Knowledgebase, value: "up" | "down" | "neutral") => {
    e.preventDefault();
    e.stopPropagation();
    if (voteBusyKbId) return;
    const ownerId = String(kb.owner_id ?? "").trim();
    const uid = String(user?.user_id ?? "").trim();
    if (ownerId && uid && ownerId === uid) {
      toast({
        title: "Cannot vote",
        description: "You can't upvote or downvote your own desk.",
        variant: "destructive",
      });
      return;
    }
    setVoteBusyKbId(kb.kb_id);
    try {
      const out = await knowledgebaseService.vote(kb.kb_id, value);
      setItems((prev) =>
        prev.map((k) =>
          k.kb_id === kb.kb_id
            ? {
                ...k,
                user_vote: (out.your_vote as "up" | "down" | null | undefined) ?? null,
                upvote_count: out.upvote_count,
                downvote_count: out.downvote_count,
                trust_score: out.trust_score,
                trust_value: out.trust_value,
              }
            : k,
        ),
      );
    } catch (err) {
      toast({
        title: "Vote not recorded",
        description: err instanceof Error ? err.message : "Try again later.",
        variant: "destructive",
      });
    } finally {
      setVoteBusyKbId(null);
    }
  };

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = threads.filter((t) => {
      const hay = `${t.title ?? ""} ${t.created_by_name ?? ""} ${(t.tags ?? []).join(" ")}`.toLowerCase();
      return q ? hay.includes(q) : true;
    });
    list = [...list].sort((a, b) => (b.message_count + b.validation_count) - (a.message_count + a.validation_count));
    return list;
  }, [threads, search]);

  const filteredAuthors = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = authors.filter((a) => {
      const hay = `${a.name ?? ""} ${a.domain ?? ""} ${a.bio ?? ""}`.toLowerCase();
      return q ? hay.includes(q) : true;
    });
    // Important: don't reuse KB-derived `category` chips for authors, since AuthorTrust doesn't expose tags.
    // This prevents accidentally filtering all authors out.
    list = [...list].sort((a, b) => (b.trust_score ?? 0) - (a.trust_score ?? 0) || (b.doc_count ?? 0) - (a.doc_count ?? 0));
    return list;
  }, [authors, search]);

  if (historyMode) {
    return (
      <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-medium text-foreground">History</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Unified recent events across desk activity and community discussions.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/home")}>
            Back to Home
          </Button>
        </div>

        {historyLoading ? (
          <SkeletonList count={6} />
        ) : historyItems.length === 0 ? (
          <EmptyState title="No recent activity" description="As you query, validate, and discuss, recent events will appear here." />
        ) : (
          <div className="space-y-3">
            {historyItems.slice(0, 12).map((item) => {
              const path = typeof item.metadata?.path === "string" ? item.metadata.path : undefined;
              const Icon = activityIconForType(item.type);
              const canNavigate = Boolean(path);

              return (
                <button
                  key={item.activity_id}
                  type="button"
                  onClick={() => {
                    if (path) navigate(path);
                  }}
                  className={cn(
                    "w-full rounded-xl border bg-card p-4 text-left shadow-sm transition-colors",
                    "hover:border-primary/40 hover:bg-primary/5",
                    !canNavigate && "opacity-60 cursor-default hover:border-border hover:bg-card",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <Icon className="h-4 w-4 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium text-foreground leading-snug line-clamp-2">{item.description}</p>
                        {canNavigate && <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" aria-hidden />}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[10px] py-0.5 px-2">
                          {typeLabelForActivity(item.type)}
                        </Badge>
                        <span>{item.actor_name}</span>
                        <span>· {new Date(item.created_at).toLocaleString()}</span>
                        {item.metadata?.label && <span className="text-muted-foreground">· {item.metadata.label}</span>}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // The unified search input now lives in the global TopBar (`?q=` URL param);
  // HomeFeedPage just consumes it through the `search` state synced from the URL.
  // Sub-tab labels: "Sites" was renamed to "Publishers" on the home surface only.
  return (
    <div className="px-5 py-4 md:px-9 md:py-6 lg:px-12 max-w-5xl xl:max-w-6xl mx-auto space-y-4">
      <div
        className="flex gap-2 overflow-x-auto overflow-y-hidden pb-2 touch-pan-x [&::-webkit-scrollbar]:hidden"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
        onWheel={(e) => {
          const el = e.currentTarget;
          if (el.scrollWidth <= el.clientWidth) return;
          const maxScroll = el.scrollWidth - el.clientWidth;
          const canScrollLeft = el.scrollLeft > 0 && e.deltaY > 0;
          const canScrollRight = el.scrollLeft < maxScroll && e.deltaY < 0;
          if (canScrollLeft || canScrollRight) {
            e.preventDefault();
            el.scrollLeft += e.deltaY;
          }
        }}
      >
        <button
          type="button"
          onClick={() => setCategoryInUrl("")}
          className={`shrink-0 rounded-full border px-3 py-1 text-xs transition-colors ${
            !categorySlug
              ? "bg-background text-foreground border-foreground/30"
              : "bg-muted/50 text-muted-foreground border-transparent hover:bg-muted hover:text-foreground"
          }`}
        >
          {CATEGORY_ALL_LABEL}
        </button>
        {orderHomeCategories(categoryOptions.length ? categoryOptions : BUILTIN_CATEGORY_FALLBACK)
          .slice(0, 24)
          .map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCategoryInUrl(c.slug)}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs transition-colors ${
                categorySlug === c.slug.toLowerCase()
                  ? "bg-background text-foreground border-foreground/30"
                  : "bg-muted/50 text-muted-foreground border-transparent hover:bg-muted hover:text-foreground"
              }`}
            >
              {c.label}
            </button>
          ))}
      </div>

      <div className="flex gap-6 border-b border-border pb-3">
        {([
          ["knowledgebases", "Desks"],
          ["discussions", "Discussions"],
          ["authors", "Publishers"],
        ] as Array<[HomeSection, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`relative pb-2 text-sm font-medium transition-colors ${
              section === id ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
            {section === id && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-foreground" aria-hidden />}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-3 pb-16 md:mt-8 md:space-y-4 md:pb-24">
        {section === "knowledgebases" && (
          <>
            {feedLoading ? (
              <SkeletonList count={4} />
            ) : (
              <>
            <div className="flex flex-col gap-4">
              {filteredKnowledgebases.map((kb) => {
                const trustNorm = Math.min(1, Math.max(0, (kb.trust_score ?? 0) / 100));
                const up = kb.upvote_count ?? 0;
                const down = kb.downvote_count ?? 0;
                const netVotes = up - down;
                const uid = String(user?.user_id ?? "").trim();
                const ownerId = String(kb.owner_id ?? "").trim();
                const isOwnKb = Boolean(uid && ownerId && uid === ownerId);
                const voteBusy = voteBusyKbId === kb.kb_id;
                return (
                  <KbStudioCard
                    key={kb.kb_id}
                    kb={kb}
                    layout="horizontal"
                    onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                    badges={
                      <>
                        {kb.is_platform_trending ? (
                          <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">
                            Trending
                          </Badge>
                        ) : null}
                        {kb.reader_affinity_match ? (
                          <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium">
                            For you
                          </Badge>
                        ) : null}
                      </>
                    }
                    footerSlot={
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-[11px] text-muted-foreground order-last sm:order-none">
                          {kb.domain || "General"} · {kb.owner_name || "Publisher"} · {formatDate(kb.updated_at)}
                          {" "}· Trust{" "}
                          {(trustNorm * 100).toFixed(0)}
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                          <div
                            className="flex items-center gap-1 rounded-md border border-border/60 bg-muted/20 px-1 py-0.5"
                            role="group"
                            aria-label="Desk votes"
                          >
                            <button
                              type="button"
                              disabled={voteBusy || isOwnKb}
                              title={isOwnKb ? "You can't vote on your own desk" : kb.user_vote === "up" ? "Remove upvote" : "Upvote"}
                              aria-pressed={kb.user_vote === "up"}
                              onClick={(e) => handleFeedVote(e, kb, kb.user_vote === "up" ? "neutral" : "up")}
                              className={cn(
                                "rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:pointer-events-none",
                                kb.user_vote === "up" && "text-primary bg-primary/10",
                              )}
                            >
                              <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <span className="text-xs font-medium tabular-nums text-foreground min-w-[1.25rem] text-center" title={`${up} up · ${down} down`}>
                              {netVotes}
                            </span>
                            <button
                              type="button"
                              disabled={voteBusy || isOwnKb}
                              title={isOwnKb ? "You can't vote on your own desk" : kb.user_vote === "down" ? "Remove downvote" : "Downvote"}
                              aria-pressed={kb.user_vote === "down"}
                              onClick={(e) => handleFeedVote(e, kb, kb.user_vote === "down" ? "neutral" : "down")}
                              className={cn(
                                "rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:pointer-events-none",
                                kb.user_vote === "down" && "text-destructive bg-destructive/10",
                              )}
                            >
                              <ThumbsDown className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={(e) => handleFeedLike(e, kb)}
                              disabled={likeBusyKbId === kb.kb_id}
                              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                              title={kb.is_liked ? "Unlike" : "Like"}
                              aria-label={kb.is_liked ? "Unlike" : "Like"}
                            >
                              <Heart className={cn("h-4 w-4", kb.is_liked && "fill-destructive text-destructive")} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleFeedSave(e, kb)}
                              disabled={saveBusyKbId === kb.kb_id}
                              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                              title={kb.is_saved ? "Remove from saved" : "Save"}
                              aria-label={kb.is_saved ? "Remove from saved" : "Save"}
                            >
                              <Bookmark className={cn("h-4 w-4", kb.is_saved && "fill-primary text-primary")} />
                            </button>
                          </div>
                          <span className="text-[11px] text-muted-foreground hidden sm:inline">Chat / save from desk page</span>
                        </div>
                      </div>
                    }
                  />
                );
              })}
            </div>
            {filteredKnowledgebases.length === 0 && (
              <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No desks match your filters. Try a different category or search.
              </div>
            )}
              </>
            )}
          </>
        )}

        {section === "discussions" && (
          <>
            <p className="text-sm text-muted-foreground -mt-1 mb-3 max-w-2xl leading-relaxed">
              Explore platform-wide discussions you haven&apos;t joined yet. After you participate, they appear under{" "}
              <span className="text-foreground font-medium">Social → Community</span>. Short standalone posts start under{" "}
              <span className="text-foreground font-medium">Social → Experience desks</span>.
            </p>
            {feedLoading ? (
              <SkeletonList count={4} />
            ) : (
              <>
            {filteredThreads.map((t) => (
              <DiscussionThreadCard
                key={t.thread_id}
                thread={t}
                detailed
                onClick={() => navigate(`/community/${t.thread_id}`, { state: { discussionBack: "/home" } })}
              />
            ))}
            {filteredThreads.length === 0 && (
              <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
                No discussions to explore with the current filters. Try another category or check Social → Community for
                discussions you&apos;ve joined.
              </div>
            )}
              </>
            )}
          </>
        )}

        {section === "authors" && (
          <>
            {feedLoading ? (
              <SkeletonList count={4} />
            ) : (
              <>
            {filteredAuthors.map((a) => (
              <div
                key={a.author_id}
                className="w-full rounded-xl border bg-card p-4 sm:p-5 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4 items-start"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/public/authors/${a.author_id}`)}
                  className="flex min-w-0 flex-1 gap-4 items-start text-left"
                >
                  <div className="h-14 w-14 shrink-0 rounded-full border-2 border-border/70 bg-card ring-2 ring-background shadow-sm">
                    <AvatarOrInitial imageUrl={a.avatar_url} name={a.name || "Publisher"} className="h-14 w-14" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Publisher site</p>
                        <p className="font-medium text-foreground text-[15px]">{a.name}</p>
                      </div>
                      <TrustBadge tier={a.trust_tier} size="sm" className="shrink-0" />
                    </div>
                    <AuthorReputationSubline score={a.trust_score} />
                    {a.bio ? (
                      <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed border-l-2 border-primary/25 pl-2">
                        {a.bio}
                      </p>
                    ) : null}
                    {a.location ? (
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
                        <span className="line-clamp-1">{a.location}</span>
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {(a.desk_count ?? 0)} public {(a.desk_count ?? 0) === 1 ? "desk" : "desks"}
                      </span>
                      <span>
                        {a.doc_count ?? 0} docs indexed
                      </span>
                      <span>Primary focus · {a.domain || "General"}</span>
                      {a.last_active ? <span>Last desk activity {formatDate(a.last_active)}</span> : null}
                      {a.created_at ? <span>Member since {formatDate(a.created_at)}</span> : null}
                    </div>
                  </div>
                </button>
                <div className="shrink-0 self-center flex items-center gap-2 pt-1">
                  <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 border-blue-400/45 bg-blue-500/10 text-blue-700 hover:bg-blue-500/15 hover:text-blue-800 dark:border-emerald-400/45 dark:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-200"
                    onClick={openConsultPrompt}
                  >
                    <MessageCircleMore className="h-4 w-4" />
                    Consult
                  </Button>
                </div>
              </div>
            ))}
            {filteredAuthors.length === 0 && (
              <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No sites match your filters. Try a different category or search.
              </div>
            )}
              </>
            )}
          </>
        )}

        {/* Tenants tab intentionally removed for the new UX. */}
      </div>
    </div>
  );
}
