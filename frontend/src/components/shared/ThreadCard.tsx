import type { Thread } from "@/types";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { cn } from "@/lib/utils";
import { MessageSquare, CheckCircle, XCircle, Clock, Tag } from "lucide-react";

export function ThreadCard({
  thread,
  onClick,
  kbNameMap,
}: {
  thread: Thread;
  onClick: () => void;
  kbNameMap: Map<string, string>;
}) {
  const priorityColor: Record<string, string> = {
    low: "bg-muted text-muted-foreground",
    medium: "bg-confidence-med-bg text-confidence-med",
    high: "bg-drift-warning-bg text-drift-warning",
    critical: "bg-confidence-low-bg text-confidence-low",
  };
  const priority = thread.metadata?.priority ?? "medium";
  const priorityClass = priorityColor[priority] ?? priorityColor.medium;

  return (
    <div
      onClick={onClick}
      className="rounded-xl border bg-card p-5 cursor-pointer card-hover space-y-3"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h3 className="font-semibold text-foreground leading-snug flex-1">
          {thread.title}
        </h3>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={cn(
              "text-xs px-2 py-0.5 rounded-full font-medium capitalize",
              priorityClass
            )}
          >
            {priority}
          </span>
          <ThreadStatusPill status={thread.status} />
        </div>
      </div>
      {thread.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {thread.tags.slice(0, 5).map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-1 text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full"
            >
              <Tag className="h-2.5 w-2.5" />
              {tag}
            </span>
          ))}
        </div>
      )}
      {(thread.kb_ids.length > 0 || thread.metadata?.references?.chat_id) && (
        <p className="text-xs text-muted-foreground">
          Linked:{" "}
          {thread.kb_ids.length > 0
            ? `KBs (${thread.kb_ids.map((kbId) => kbNameMap.get(kbId) ?? kbId).join(", ")})`
            : "No KB"}
          {thread.metadata?.references?.chat_id
            ? ` · Chat ${thread.metadata.references.chat_id}`
            : ""}
          {(thread.metadata?.references?.referenced_doc_ids ?? []).length > 0
            ? ` · ${thread.metadata.references?.referenced_doc_ids?.length} linked document(s)`
            : ""}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
        <span className="flex items-center gap-1">
          <MessageSquare className="h-3.5 w-3.5" />
          {thread.message_count} messages
        </span>
        <span className="flex items-center gap-1 text-confidence-high">
          <CheckCircle className="h-3.5 w-3.5" />
          {thread.validation_count} validated
        </span>
        <span className="flex items-center gap-1 text-confidence-low">
          <XCircle className="h-3.5 w-3.5" />
          {thread.rejection_count} rejected
        </span>
        <span className="flex items-center gap-1 ml-auto">
          <Clock className="h-3.5 w-3.5" />
          {new Date(thread.updated_at).toLocaleDateString()}
        </span>
        <span>by {thread.created_by_name}</span>
      </div>
      {thread.resolution_note && (
        <div className="bg-confidence-high-bg text-confidence-high text-xs p-2.5 rounded-lg">
          ✓ {thread.resolution_note}
        </div>
      )}
    </div>
  );
}
