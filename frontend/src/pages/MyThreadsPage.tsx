import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { threadService } from "@/services/threadService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { categoryService } from "@/services/categoryService";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import type { CategoryOption, Thread } from "@/types";
import { DiscussionThreadCard } from "@/components/shared/DiscussionThreadCard";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Lightbulb, MessageSquare, PenLine } from "lucide-react";

/**
 * Social → Threads: brief standalone posts (idea_post). Not tied to KBs; open as normal discussions.
 */
export default function MyThreadsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tagSlugs, setTagSlugs] = useState<string[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [creating, setCreating] = useState(false);
  const [showComposer, setShowComposer] = useState(true);

  const load = () => {
    setLoading(true);
    knowledgebaseService
      .feedThreads({ view: "my_ideas" })
      .then(setThreads)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load thread posts."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    categoryService
      .list()
      .then(setCategories)
      .catch(() => setCategories(BUILTIN_CATEGORY_FALLBACK));
  }, []);

  const catList = categories.length ? categories : BUILTIN_CATEGORY_FALLBACK;

  const toggleTag = (slug: string) => {
    setTagSlugs((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const handleCreate = async () => {
    const t = title.trim();
    const c = content.trim();
    if (!t || !c) {
      toast({ title: "Title and content required", variant: "destructive" });
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const thread = await threadService.createThread({
        title: t,
        content: c,
        discussion_source: "idea_post",
        kb_ids: [],
        atom_ids: [],
        tags: tagSlugs.length ? tagSlugs : ["general"],
      });
      toast({ title: "Posted", description: "Your thread is live — others can join the discussion." });
      setTitle("");
      setContent("");
      setTagSlugs([]);
      setThreads((prev) => [thread, ...prev.filter((x) => x.thread_id !== thread.thread_id)]);
      navigate(`/community/${thread.thread_id}`, { state: { discussionBack: "/threads" } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create thread.");
      toast({
        title: "Could not post",
        description: e instanceof Error ? e.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-medium text-foreground tracking-tight">Threads</h1>
        <p className="text-sm text-muted-foreground max-w-2xl leading-relaxed">
          Short, standalone posts — experience desks (threads): lighter than knowledge desks and without documents. Share
          an idea in plain text; the community discusses underneath. These become the same discussions you see elsewhere,
          but started here as <span className="text-foreground font-medium">thread posts</span>. There is no desk query
          against thread content (in-discussion assistant comes later).
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowComposer((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left border-b border-border bg-muted/30 hover:bg-muted/50 transition-colors"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
            <PenLine className="h-4 w-4 text-primary" />
            New thread post
          </span>
          <span className="text-xs text-muted-foreground">{showComposer ? "Hide" : "Show"}</span>
        </button>
        {showComposer ? (
          <div className="p-4 md:p-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="thread-title">Title</Label>
              <Input
                id="thread-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="A clear headline for your idea"
                className="max-w-xl"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="thread-body">Content</Label>
              <Textarea
                id="thread-body"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Your thinking, hypothesis, or note — this opens the discussion."
                rows={6}
                className="resize-y min-h-[140px] max-w-2xl"
              />
            </div>
            <div className="space-y-2">
              <Label>Category tags</Label>
              <p className="text-xs text-muted-foreground">Optional metadata on the card (not a strict channel).</p>
              <div className="flex flex-wrap gap-2">
                {catList.map((c) => {
                  const on = tagSlugs.includes(c.slug);
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => toggleTag(c.slug)}
                      className={cn(
                        "text-xs rounded-full border px-3 py-1.5 transition-colors",
                        on
                          ? "border-primary bg-primary/10 text-foreground font-medium"
                          : "border-border bg-background text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <Button type="button" onClick={handleCreate} disabled={creating} className="gap-2">
              <Lightbulb className="h-4 w-4" />
              {creating ? "Posting…" : "Post thread"}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium text-foreground">Your thread posts</h2>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {loading ? (
          <SkeletonList count={3} />
        ) : threads.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No thread posts yet"
            description="Create a short post above — it will appear here and in discussions you've started."
          />
        ) : (
          <div className="space-y-3">
            {threads.map((t) => (
              <DiscussionThreadCard
                key={t.thread_id}
                thread={t}
                detailed
                onClick={() => navigate(`/community/${t.thread_id}`, { state: { discussionBack: "/threads" } })}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
