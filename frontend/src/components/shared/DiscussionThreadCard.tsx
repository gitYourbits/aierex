import type { Thread } from "@/types";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, Library } from "lucide-react";
import { cn } from "@/lib/utils";

function formatDate(s: string | undefined) {
  if (!s) return "";
  const d = new Date(s);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "-");
}

export interface DiscussionThreadCardProps {
  thread: Thread;
  onClick: () => void;
  /** When set, show linked KB names for author / KB-scoped discussions. */
  kbNameMap?: Map<string, string>;
  /** Larger card with preview text (default true). */
  detailed?: boolean;
  className?: string;
}

/**
 * Shared discussion card: Home explore, Social participated, publisher workspace, and experience-desk posts list.
 * Theme-safe (card / border / muted) for light and dark.
 */
export function DiscussionThreadCard({
  thread,
  onClick,
  kbNameMap,
  detailed = true,
  className,
}: DiscussionThreadCardProps) {
  const src = String(thread.discussion_source ?? "community");
  const isIdea = src === "idea_post";
  const kbLabels =
    (thread.kb_ids ?? []).length > 0
      ? (thread.kb_ids ?? []).map((id) => kbNameMap?.get(id) ?? id).join(", ")
      : "";

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full rounded-xl border border-border bg-card p-4 text-left shadow-sm",
        "hover:border-primary/40 hover:bg-primary/5 transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        detailed ? "flex gap-4" : "flex gap-3",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-col items-center justify-center shrink-0 text-muted-foreground",
          detailed ? "w-12" : "w-10",
        )}
      >
        <MessageSquare className="h-4 w-4" />
        <span className={cn("font-medium text-foreground tabular-nums", detailed ? "text-lg" : "text-base")}>
          {thread.message_count ?? 0}
        </span>
        {detailed ? (
          <span className="text-[10px] text-muted-foreground mt-0.5">{thread.validation_count ?? 0} v</span>
        ) : null}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2 gap-y-1">
          <p className="text-xs text-muted-foreground">
            {formatDate(thread.updated_at)} · {thread.created_by_name || "Unknown"}
          </p>
          {isIdea ? (
            <Badge variant="secondary" className="text-[10px] h-5 px-1.5 font-medium">
              Experience desk post
            </Badge>
          ) : null}
          {(thread.kb_ids ?? []).length > 0 ? (
            <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-0.5 font-medium">
              <Library className="h-3 w-3" aria-hidden />
              KB-linked
            </Badge>
          ) : null}
        </div>
        <p className="font-medium text-foreground leading-snug">{thread.title}</p>
        {detailed && thread.body_preview ? (
          <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">{thread.body_preview}</p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {(thread.tags ?? []).slice(0, 6).map((tag) => (
            <span
              key={tag}
              className="text-xs rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
        {kbLabels ? (
          <p className="text-xs text-muted-foreground">
            <span className="text-foreground/80 font-medium">Linked KBs: </span>
            {kbLabels}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-0.5">
          <span>{thread.participant_count ?? 0} participants</span>
          <span aria-hidden>·</span>
          <span>{thread.validation_count ?? 0} validations</span>
        </div>
      </div>
      <div className="shrink-0 self-start pt-0.5">
        <ThreadStatusPill status={thread.status} />
      </div>
    </button>
  );
}
