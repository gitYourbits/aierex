import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase } from "@/types";
import { Input } from "@/components/ui/input";
import { Search, ChevronUp, ChevronDown, MessageSquare, Bookmark, Share2 } from "lucide-react";

type SortTab = "top" | "recent" | "helpful" | "trending";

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

export default function HomeFeedPage() {
  const [items, setItems] = useState<Knowledgebase[]>([]);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [sort, setSort] = useState<SortTab>("top");
  const [category, setCategory] = useState(searchParams.get("category") ?? CATEGORY_ALL);
  const navigate = useNavigate();

  useEffect(() => {
    knowledgebaseService.feed().then(setItems).catch(() => setItems([]));
  }, []);

  useEffect(() => {
    setSearch(searchParams.get("q") ?? "");
    setCategory(searchParams.get("category") ?? CATEGORY_ALL);
  }, [searchParams]);

  const filtered = useMemo(() => {
    let list = items.filter((kb) =>
      `${kb.name} ${kb.description} ${kb.domain} ${(kb.tags ?? []).join(" ")}`.toLowerCase().includes(search.toLowerCase()),
    );
    if (category !== CATEGORY_ALL) {
      list = list.filter(
        (kb) =>
          kb.domain?.toLowerCase() === category.toLowerCase() ||
          (kb.tags ?? []).some((t) => t.toLowerCase() === category.toLowerCase()),
      );
    }
    switch (sort) {
      case "top":
        list = [...list].sort((a, b) => (b.query_count ?? 0) - (a.query_count ?? 0));
        break;
      case "recent":
        list = [...list].sort((a, b) => new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime());
        break;
      case "helpful":
        list = [...list].sort((a, b) => (b.doc_count ?? 0) - (a.doc_count ?? 0));
        break;
      case "trending":
        list = [...list].sort((a, b) => (b.personalization_score ?? b.query_count ?? 0) - (a.personalization_score ?? a.query_count ?? 0));
        break;
    }
    return list;
  }, [items, search, category, sort]);

  const categories = useMemo(() => {
    const fromData = new Set<string>();
    items.forEach((kb) => {
      if (kb.domain?.trim()) fromData.add(kb.domain.trim());
      (kb.tags ?? []).forEach((t) => t.trim() && fromData.add(t.trim()));
    });
    const combined = [CATEGORY_ALL, ...DEFAULT_CATEGORIES.filter((c) => c !== CATEGORY_ALL), ...Array.from(fromData)];
    return Array.from(new Set(combined));
  }, [items]);

  const formatDate = (s: string | undefined) => {
    if (!s) return "";
    const d = new Date(s);
    return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "-");
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-xl font-bold">Home Feed</h1>

      <div className="flex gap-6 border-b border-border pb-3">
        {(["top", "recent", "helpful", "trending"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setSort(tab)}
            className={`relative pb-2 text-sm font-medium transition-colors ${
              sort === tab
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab === "top" ? "Top" : tab === "recent" ? "Recent" : tab === "helpful" ? "Most Helpful" : "Trending"}
            {sort === tab && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-foreground" aria-hidden />
            )}
          </button>
        ))}
      </div>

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

      <div className="space-y-3">
        {filtered.map((kb) => {
          const trustNorm = Math.min(1, Math.max(0, (kb.trust_score ?? 0) / 100));
          return (
            <button
              key={kb.kb_id}
              type="button"
              onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
              className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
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
                {kb.description && (
                  <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{kb.description}</p>
                )}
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
              <div className="shrink-0 self-end text-xs text-muted-foreground">
                Trust: {(trustNorm * 100).toFixed(0)}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            No knowledge bases match your filters. Try a different category or search.
          </div>
        )}
      </div>
    </div>
  );
}
