import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { trustService } from "@/services/trustService";
import { apiClient } from "@/services/apiClient";
import { likesService } from "@/services/likesService";
import { savedService } from "@/services/savedService";
import { useAuth } from "@/hooks/useAuth";
import type { ActivityItem, AuthorTrust, Knowledgebase, Thread } from "@/types";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { DiscussionThreadCard } from "@/components/shared/DiscussionThreadCard";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { ChevronUp, ChevronDown, ChevronRight, Search, MessageSquare, Bookmark, Share2, Users, Zap, CheckCircle, ShieldCheck, Upload, AlertTriangle, Sparkles, Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const CATEGORY_ALL = "All";
const DEFAULT_CATEGORIES = [
  CATEGORY_ALL,
  "Career",
  "Relationships",
  "Health",
  "Money",
  "Education",
  "Immigration",
  "Technology",
  "Business",
];

type HomeSection = "knowledgebases" | "discussions" | "authors";

function formatDate(s: string | undefined) {
  if (!s) return "";
  const d = new Date(s);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "-");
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
      return "Thread";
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
  const [searchParams] = useSearchParams();
  const historyMode = searchParams.get("sort") === "history";

  const navigate = useNavigate();
  const { tenant } = useAuth();

  const [items, setItems] = useState<Knowledgebase[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [authors, setAuthors] = useState<AuthorTrust[]>([]);

  const [historyItems, setHistoryItems] = useState<ActivityItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState(searchParams.get("category") ?? CATEGORY_ALL);

  const [section, setSection] = useState<HomeSection>("knowledgebases");
  const [likeBusyKbId, setLikeBusyKbId] = useState<string | null>(null);
  const [saveBusyKbId, setSaveBusyKbId] = useState<string | null>(null);

  useEffect(() => {
    setSearch(searchParams.get("q") ?? "");
    setCategory(searchParams.get("category") ?? CATEGORY_ALL);
  }, [searchParams]);

  useEffect(() => {
    if (historyMode) return;
    void Promise.all([
      knowledgebaseService.feed().catch(() => [] as Knowledgebase[]),
      apiClient.get<Thread[]>("/feed/threads").catch(() => [] as Thread[]),
      trustService.getAuthorTrust().catch(() => [] as AuthorTrust[]),
    ]).then(([kbs, th, auth]) => {
      setItems(kbs);
      setThreads(th);
      setAuthors(auth);
    });
  }, [historyMode, tenant?.tenant_id]);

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

  const categories = useMemo(() => {
    const fromData = new Set<string>();
    items.forEach((kb) => {
      if (kb.domain?.trim()) fromData.add(kb.domain.trim());
      (kb.tags ?? []).forEach((t) => t.trim() && fromData.add(t.trim()));
    });
    const combined = [CATEGORY_ALL, ...DEFAULT_CATEGORIES.filter((c) => c !== CATEGORY_ALL), ...Array.from(fromData)];
    return Array.from(new Set(combined));
  }, [items]);

  const filteredKnowledgebases = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = items.filter((kb) =>
      `${kb.name} ${kb.description ?? ""} ${kb.domain ?? ""} ${(kb.tags ?? []).join(" ")}`.toLowerCase().includes(q),
    );
    if (category !== CATEGORY_ALL) {
      list = list.filter(
        (kb) =>
          kb.domain?.toLowerCase() === category.toLowerCase() ||
          (kb.tags ?? []).some((t) => t.toLowerCase() === category.toLowerCase()),
      );
    }
    // Feed ordering placeholder: use personalization_score if present, otherwise fallback to query_count.
    list = [...list].sort(
      (a, b) =>
        (b.personalization_score ?? b.query_count ?? 0) - (a.personalization_score ?? a.query_count ?? 0),
    );
    return list;
  }, [items, search, category]);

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

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = threads.filter((t) => {
      const hay = `${t.title ?? ""} ${t.created_by_name ?? ""} ${(t.tags ?? []).join(" ")}`.toLowerCase();
      return q ? hay.includes(q) : true;
    });
    if (category !== CATEGORY_ALL) {
      const cat = category.toLowerCase();
      list = list.filter((t) => (t.tags ?? []).some((tag) => tag.toLowerCase() === cat));
    }
    // Threads ordering placeholder: discussion momentum.
    list = [...list].sort((a, b) => (b.message_count + b.validation_count) - (a.message_count + a.validation_count));
    return list;
  }, [threads, search, category]);

  const filteredAuthors = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = authors.filter((a) => {
      const hay = `${a.name ?? ""} ${a.domain ?? ""}`.toLowerCase();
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
            <h1 className="text-xl font-bold text-foreground">History</h1>
            <p className="text-sm text-muted-foreground mt-1">Unified recent events across KB activity and community threads.</p>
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

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-xl font-bold">Home Feed</h1>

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
        {categories.slice(0, 14).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs transition-colors ${
              category === cat
                ? "bg-background text-foreground border-foreground/30"
                : "bg-muted/50 text-muted-foreground border-transparent hover:bg-muted hover:text-foreground"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9 h-9"
          placeholder="Search experiences, communities, people..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="flex gap-6 border-b border-border pb-3">
        {([
          ["knowledgebases", "Knowledgebases"],
          ["discussions", "Discussions"],
          ["authors", "Authors"],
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

      <div className="space-y-3">
        {section === "knowledgebases" && (
          <>
            {filteredKnowledgebases.map((kb) => {
              const trustNorm = Math.min(1, Math.max(0, (kb.trust_score ?? 0) / 100));
              return (
                <div
                  key={kb.kb_id}
                  className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                    className="flex min-w-0 flex-1 gap-4 text-left"
                  >
                    <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
                      <ChevronUp className="h-4 w-4" />
                      <span className="text-lg font-semibold text-foreground">{kb.query_count ?? 0}</span>
                      <ChevronDown className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">
                        {kb.domain || "General"} · {kb.owner_name || "Author"} · {formatDate(kb.updated_at)}
                      </p>
                      <p className="font-medium text-foreground mt-0.5">{kb.name}</p>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(kb.tags ?? []).slice(0, 4).map((tag) => (
                          <span key={tag} className="text-xs rounded-full border bg-muted px-2.5 py-0.5 text-muted-foreground">
                            {tag}
                          </span>
                        ))}
                      </div>
                      {kb.description && <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{kb.description}</p>}
                      <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" /> Chat
                        </span>
                        <span className="flex items-center gap-1">
                          <Bookmark className="h-3 w-3" /> Save
                        </span>
                        <span className="flex items-center gap-1">
                          <Share2 className="h-3 w-3" /> Share
                        </span>
                      </div>
                    </div>
                    <span className="shrink-0 self-center text-xs text-muted-foreground">Trust: {(trustNorm * 100).toFixed(0)}</span>
                  </button>
                  <div className="shrink-0 flex items-center gap-1 self-center" onClick={(e) => e.stopPropagation()}>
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
                </div>
              );
            })}
            {filteredKnowledgebases.length === 0 && (
              <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No knowledge bases match your filters. Try a different category or search.
              </div>
            )}
          </>
        )}

        {section === "discussions" && (
          <>
            {filteredThreads.map((t) => (
              <DiscussionThreadCard
                key={t.thread_id}
                thread={t}
                onClick={() => navigate(`/community/${t.thread_id}`)}
              />
            ))}
            {filteredThreads.length === 0 && (
              <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No discussions match your filters. Try a different category or search.
              </div>
            )}
          </>
        )}

        {section === "authors" && (
          <>
            {filteredAuthors.map((a) => (
              <button
                key={a.author_id}
                type="button"
                onClick={() => navigate("/trust")}
                className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
              >
                <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
                  <div className="w-9 h-9 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                    <span className="text-xs font-bold text-white">{a.name?.[0] ?? "A"}</span>
                  </div>
                  <span className="text-lg font-semibold text-foreground mt-2">{a.doc_count ?? 0}</span>
                  <span className="text-xs text-muted-foreground mt-0.5">docs</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{a.domain || "General"}</p>
                  <p className="font-medium text-foreground mt-0.5">{a.name}</p>
                  <div className="mt-2">
                    <TrustBadge tier={a.trust_tier} score={a.trust_score} size="sm" showScore />
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">Active {formatDate(a.last_active)}</p>
                </div>
                <div className="shrink-0 self-end">
                  <Users className="h-4 w-4 text-muted-foreground" />
                </div>
              </button>
            ))}
            {filteredAuthors.length === 0 && (
              <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No authors match your filters. Try a different category or search.
              </div>
            )}
          </>
        )}

        {/* Tenants tab intentionally removed for the new UX. */}
      </div>
    </div>
  );
}
