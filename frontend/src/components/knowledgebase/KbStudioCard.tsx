import type { ReactNode } from "react";
import type { Knowledgebase } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { FileText, Clock, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveMediaUrl } from "@/utils/mediaUrl";
import { AvatarOrInitial } from "@/components/shared/AvatarOrInitial";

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
  /**
   * `default`: stacked cover + body (e.g. /knowledgebases).
   * `horizontal`: single-row feed — fixed thumbnail column + compact body (Home shell only).
   */
  layout?: "default" | "horizontal";
  /**
   * When false, hides the circular publisher avatar (e.g. author viewing their own desks in Publisher workspace).
   * Home feed and public discovery keep this true.
   */
  showPublisherAvatar?: boolean;
};

/**
 * Author-studio style KB card with optional cover thumbnail — shared by /knowledgebases and Home feed.
 */
export function KbStudioCard({
  kb,
  onClick,
  className,
  footerSlot,
  badges,
  layout = "default",
  showPublisherAvatar = true,
}: KbStudioCardProps) {
  const thumb = resolveMediaUrl(kb.thumbnail_url);
  const isHorizontal = layout === "horizontal";

  const tags = kb.tags ?? [];
  const tagSlice = isHorizontal ? 3 : 4;
  const showPublisher = Boolean(kb.owner_id || kb.owner_name);

  const bodyBlock = (
    <>
      <div className={cn("flex items-start gap-3", isHorizontal && "gap-2.5")}>
        {showPublisher && showPublisherAvatar ? (
          <div
            className={cn(
              "shrink-0 rounded-full border border-border/60 bg-muted/40 ring-2 ring-background",
              isHorizontal ? "h-9 w-9" : "h-11 w-11",
            )}
          >
            <AvatarOrInitial
              imageUrl={kb.owner_avatar_url}
              name={kb.owner_name || "Publisher"}
              className={cn(isHorizontal ? "h-9 w-9" : "h-11 w-11")}
            />
          </div>
        ) : null}
        <div className={cn("min-w-0 flex-1", !showPublisher && "pl-0")}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className={cn("flex items-center gap-2 mb-1 flex-wrap", isHorizontal && "mb-0.5")}>
                <h3 className={cn("font-medium text-foreground truncate", isHorizontal && "text-[15px]")}>{kb.name}</h3>
                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", STATUS_COLORS[kb.status])}>
                  {kb.status}
                </span>
                {kb.platform_unlisted ? (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium border border-border bg-muted/80 text-muted-foreground">
                    Unlisted
                  </span>
                ) : null}
              </div>
              {kb.owner_name ? (
                <p className={cn("text-xs text-muted-foreground mb-1", isHorizontal && "text-[11px]")}>
                  <span className="text-foreground/80 font-medium">Publisher</span>
                  {" · "}
                  {kb.owner_name}
                </p>
              ) : null}
              {badges ? <div className="flex flex-wrap items-center gap-1.5 mt-1">{badges}</div> : null}
              <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{kb.description}</p>
              {kb.owner_bio ? (
                <p
                  className={cn(
                    "mt-1.5 text-xs leading-snug text-muted-foreground line-clamp-2 border-l-2 border-primary/25 pl-2",
                    isHorizontal && "line-clamp-2",
                  )}
                >
                  {kb.owner_bio}
                </p>
              ) : null}
            </div>
            <TrustBadge tier={kb.trust_tier} score={kb.trust_score} showScore size="sm" />
          </div>
        </div>
      </div>

      <ConfidenceMeter confidence={Math.min(1, Math.max(0, (kb.trust_score ?? 0) / 100))} showValue={false} size="sm" />

      <div
        className={cn(
          "flex items-center gap-3 sm:gap-4 flex-wrap text-xs text-muted-foreground",
          isHorizontal && "gap-x-3 gap-y-1 text-[11px]",
        )}
      >
        <span className="flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 shrink-0" />
          {kb.doc_count} docs
        </span>
        <span className="flex items-center gap-1.5">
          <Eye className="h-3.5 w-3.5 shrink-0" />
          {(kb.unique_view_count ?? 0).toLocaleString()} views
        </span>
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          {new Date(kb.last_activity).toLocaleDateString()}
        </span>
        {kb.domain ? (
          <span className={cn("ml-auto truncate max-w-[8rem]", isHorizontal && "max-w-[6rem] sm:max-w-[10rem]")}>
            {kb.domain}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1">
        {kb.is_subscribed && (
          <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">subscribed</span>
        )}
        {tags.includes("seeded") && (
          <span className="text-xs bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full dark:bg-amber-950/20 dark:text-amber-200">
            demo
          </span>
        )}
        {tags.slice(0, tagSlice).map((tag) => (
          <span key={tag} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
            {tag}
          </span>
        ))}
        {tags.length > tagSlice && (
          <span className="text-xs text-muted-foreground">+{tags.length - tagSlice}</span>
        )}
      </div>
    </>
  );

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
        "rounded-xl cursor-pointer text-left",
        isHorizontal
          ? "group flex flex-col overflow-visible rounded-xl border-0 bg-transparent p-2.5 shadow-none outline-none ring-0 transition-[background-color] duration-200 ease-out hover:bg-[hsl(220_52%_94.8%)] dark:hover:bg-[hsl(158_11%_13%)] focus-visible:bg-[hsl(220_52%_94.8%)] dark:focus-visible:bg-[hsl(158_11%_13%)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:p-3"
          : "card-hover flex h-full flex-col overflow-hidden rounded-xl border bg-card text-left shadow-sm",
        className,
      )}
    >
      {isHorizontal ? (
        <div className="flex min-h-0 min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
          <div className="relative order-first aspect-[16/9] w-full shrink-0 overflow-hidden rounded-xl bg-muted/35 sm:order-last sm:w-[11.5rem] sm:aspect-[4/3] md:w-[13rem] lg:w-[14rem]">
            {thumb ? (
              <img src={thumb} alt="" className="h-full w-full object-cover object-center" loading="lazy" />
            ) : (
              <div className="flex h-full min-h-[6.25rem] w-full items-center justify-center text-muted-foreground/35 sm:min-h-[7rem]">
                <FileText className="h-8 w-8 sm:h-9 sm:w-9" aria-hidden />
              </div>
            )}
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 sm:gap-2.5">{bodyBlock}</div>
        </div>
      ) : (
        <>
          <div className="relative aspect-[16/9] w-full shrink-0 border-b border-border/60 bg-muted/40">
            {thumb ? (
              <img src={thumb} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/40">
                <FileText className="h-10 w-10" aria-hidden />
              </div>
            )}
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col space-y-3 p-4 sm:p-5">{bodyBlock}</div>
        </>
      )}

      {footerSlot ? (
        <div
          className={cn(
            isHorizontal
              ? "mt-3 pt-1 sm:mt-4"
              : "mt-auto border-t border-border/60 px-4 pb-4 pt-2 sm:px-5 sm:pb-5",
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {footerSlot}
        </div>
      ) : null}
    </div>
  );
}
