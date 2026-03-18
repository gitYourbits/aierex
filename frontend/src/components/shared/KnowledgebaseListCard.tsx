import type { Knowledgebase } from "@/types";
import { MessageSquare, Bookmark, Share2 } from "lucide-react";

function formatDate(s: string | undefined) {
  if (!s) return "";
  const d = new Date(s);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "-");
}

interface KnowledgebaseListCardProps {
  kb: Knowledgebase;
  onClick: () => void;
  leftIcon: React.ReactNode;
  rightSlot?: React.ReactNode;
  showMetaRow?: boolean;
}

/**
 * Shared card for listing a knowledge base in Likes, Saved, and feed-style views.
 * Theme-consistent with rounded-xl border bg-card and hover styles.
 */
export function KnowledgebaseListCard({
  kb,
  onClick,
  leftIcon,
  rightSlot,
  showMetaRow = true,
}: KnowledgebaseListCardProps) {
  const trustNorm = Math.min(1, Math.max(0, (kb.trust_score ?? 0) / 100));
  return (
    <div className="w-full rounded-xl border bg-card p-4 shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4 items-start">
      <button
        type="button"
        onClick={onClick}
        className="flex flex-1 min-w-0 gap-4 text-left items-start"
      >
        <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
          {leftIcon}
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
          {showMetaRow && (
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
          )}
        </div>
        {!rightSlot && (
          <span className="shrink-0 self-center text-xs text-muted-foreground">Trust: {(trustNorm * 100).toFixed(0)}</span>
        )}
      </button>
      {rightSlot && (
        <div className="shrink-0 flex items-center self-center" onClick={(e) => e.stopPropagation()}>
          {rightSlot}
        </div>
      )}
    </div>
  );
}
