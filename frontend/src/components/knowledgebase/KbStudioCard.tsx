import type { ReactNode } from "react";
import type { Knowledgebase } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { FileText, Zap, Clock, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveMediaUrl } from "@/utils/mediaUrl";

const STATUS_COLORS: Record<string, string> = {
  active: "bg-confidence-high-bg text-confidence-high",
  indexing: "bg-confidence-med-bg text-confidence-med",
  draft: "bg-muted text-muted-foreground",
  error: "bg-confidence-low-bg text-confidence-low",
};

export type KbStudioCardProps = {
  kb: Knowledgebase;
  onClick: () => void;
  className?: string;
  /** Extra row(s) below stats (e.g. Home feed votes / like / save). */
  footerSlot?: ReactNode;
  /** Small chips under the title (e.g. Trending / For you). */
  badges?: ReactNode;
};

/**
 * Author-studio style KB card with optional cover thumbnail — shared by /knowledgebases and Home feed grid.
 */
export function KbStudioCard({ kb, onClick, className, footerSlot, badges }: KbStudioCardProps) {
  const thumb = resolveMediaUrl(kb.thumbnail_url);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "rounded-xl border bg-card overflow-hidden cursor-pointer card-hover flex flex-col h-full text-left shadow-sm",
        className,
      )}
    >
      <div className="relative aspect-[16/9] w-full bg-muted/40 border-b border-border/60 shrink-0">
        {thumb ? (
          <img src={thumb} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/40">
            <FileText className="h-10 w-10" aria-hidden />
          </div>
        )}
      </div>
      <div className="p-4 sm:p-5 space-y-3 flex flex-col flex-1 min-h-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h3 className="font-medium text-foreground truncate">{kb.name}</h3>
              <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", STATUS_COLORS[kb.status])}>
                {kb.status}
              </span>
            </div>
            {badges ? <div className="flex flex-wrap items-center gap-1.5 mt-1">{badges}</div> : null}
            <p className="text-sm text-muted-foreground line-clamp-2">{kb.description}</p>
          </div>
          <TrustBadge tier={kb.trust_tier} score={kb.trust_score} showScore size="sm" />
        </div>

        <ConfidenceMeter confidence={Math.min(1, Math.max(0, (kb.trust_score ?? 0) / 100))} showValue={false} size="sm" />

        <div className="flex items-center gap-3 sm:gap-4 flex-wrap text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            {kb.doc_count} docs
          </span>
          <span className="flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 shrink-0" />
            {kb.query_count.toLocaleString()} queries
          </span>
          <span className="flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 shrink-0" />
            {(kb.unique_view_count ?? 0).toLocaleString()} views
          </span>
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {new Date(kb.last_activity).toLocaleDateString()}
          </span>
          {kb.domain ? <span className="ml-auto truncate max-w-[8rem]">{kb.domain}</span> : null}
        </div>

        <div className="flex flex-wrap gap-1">
          {kb.is_subscribed && (
            <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">subscribed</span>
          )}
          {(kb.tags ?? []).includes("seeded") && (
            <span className="text-xs bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full dark:bg-amber-950/20 dark:text-amber-200">
              demo
            </span>
          )}
          {(kb.tags ?? []).slice(0, 4).map((tag) => (
            <span key={tag} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
              {tag}
            </span>
          ))}
          {(kb.tags ?? []).length > 4 && (
            <span className="text-xs text-muted-foreground">+{(kb.tags ?? []).length - 4}</span>
          )}
        </div>

        {footerSlot ? (
          <div className="pt-1 border-t border-border/60 mt-auto" onClick={(e) => e.stopPropagation()}>
            {footerSlot}
          </div>
        ) : null}
      </div>
    </div>
  );
}
