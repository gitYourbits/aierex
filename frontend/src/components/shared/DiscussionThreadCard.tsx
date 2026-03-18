import type { Thread } from "@/types";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { MessageSquare } from "lucide-react";

function formatDate(s: string | undefined) {
  if (!s) return "";
  const d = new Date(s);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "-");
}

interface DiscussionThreadCardProps {
  thread: Thread;
  onClick: () => void;
}

/**
 * Shared card for a discussion/thread used in Home feed Discussions section and
 * the combined public Discussions page (Social → Discussions). Keeps layout and
 * theme consistent across both views.
 */
export function DiscussionThreadCard({ thread, onClick }: DiscussionThreadCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
    >
      <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
        <MessageSquare className="h-4 w-4" />
        <span className="text-lg font-semibold text-foreground">{thread.message_count ?? 0}</span>
        <span className="text-xs text-muted-foreground mt-0.5">{thread.validation_count ?? 0} v</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">
          {formatDate(thread.updated_at)} · {thread.created_by_name || "Unknown"}
        </p>
        <p className="font-medium text-foreground mt-0.5">{thread.title}</p>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {(thread.tags ?? []).slice(0, 4).map((tag) => (
            <span key={tag} className="text-xs rounded-full border bg-muted px-2.5 py-0.5 text-muted-foreground">
              {tag}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-muted-foreground">
          <span>{thread.participant_count ?? 0} participants</span>
          <span>·</span>
          <span>{thread.validation_count ?? 0} validations</span>
        </div>
      </div>
      <div className="shrink-0 self-end">
        <ThreadStatusPill status={thread.status} />
      </div>
    </button>
  );
}
