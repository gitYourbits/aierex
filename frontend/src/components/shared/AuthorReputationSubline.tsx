import { cn } from "@/lib/utils";
import { ShieldCheck } from "lucide-react";

/** Internal consistency threshold for “Trusted” badge (not shown as a number to users). */
export const AUTHOR_TRUSTED_REPUTATION_MIN = 70;

export function isAuthorTrustedByScore(score0to100: number): boolean {
  const s = Number.isFinite(score0to100) ? score0to100 : 0;
  return s >= AUTHOR_TRUSTED_REPUTATION_MIN;
}

/** Compact “Trusted” badge with shield icon (reputation ≥ 70). */
export function AuthorTrustedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-confidence-high/30 bg-confidence-high-bg px-2 py-0.5 text-xs font-medium text-confidence-high",
        className,
      )}
      title="Meets the platform bar for a trusted author"
    >
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
      Trusted
    </span>
  );
}

/**
 * Author/channel cards: reputation score under the name; provisional tier badge is not shown here.
 * When score ≥ 70, shows the Trusted badge with shield icon.
 */
export function AuthorReputationSubline({
  score,
  className,
}: {
  /** 0–100 */
  score: number;
  className?: string;
}) {
  const s = Number.isFinite(score) ? score : 0;
  const trusted = isAuthorTrustedByScore(s);
  return (
    <div className={cn("space-y-1", className)}>
      <p className="text-xs text-muted-foreground">
        Reputation{" "}
        <span className="font-medium tabular-nums text-foreground">{Math.round(s)}</span>
      </p>
      {trusted ? <AuthorTrustedBadge /> : null}
    </div>
  );
}
