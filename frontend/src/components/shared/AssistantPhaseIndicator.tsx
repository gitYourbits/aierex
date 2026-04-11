import { cn } from "@/lib/utils";

type Props = {
  message: string | null;
  className?: string;
};

/**
 * Ephemeral status: plain phrase + animated ellipsis (no spinner, no panel chrome).
 * ``aria-live`` keeps screen readers in sync with streamed progress phases.
 */
export function AssistantPhaseIndicator({ message, className }: Props) {
  if (!message?.trim()) {
    return null;
  }
  const text = message.trim();
  return (
    <p
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn("text-sm leading-relaxed text-muted-foreground", className)}
    >
      {text}
      <span className="assistant-progress-ellipsis" aria-hidden>
        <span>.</span>
        <span>.</span>
        <span>.</span>
      </span>
    </p>
  );
}
