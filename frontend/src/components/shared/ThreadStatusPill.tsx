import { cn } from "@/lib/utils";
import type { ThreadStatus } from "@/types";

interface ThreadStatusPillProps {
  status: ThreadStatus;
  className?: string;
}

const statusConfig: Record<ThreadStatus, { label: string; classes: string }> = {
  open: { label: "Open", classes: "bg-blue-50 text-status-open border-blue-200 dark:bg-blue-950/50 dark:border-blue-800" },
  contested: { label: "Contested", classes: "bg-trust-contested-bg text-trust-contested border-trust-contested/30" },
  closed: { label: "Closed", classes: "bg-muted text-muted-foreground border-border" },
  resolved: { label: "Resolved", classes: "bg-confidence-high-bg text-confidence-high border-confidence-high/30" },
};

export function ThreadStatusPill({ status, className }: ThreadStatusPillProps) {
  const config = statusConfig[status];
  return (
    <span className={cn("inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border", config.classes, className)}>
      <span className={cn("mr-1.5 h-1.5 w-1.5 rounded-full", {
        "bg-status-open animate-pulse": status === "open",
        "bg-trust-contested animate-pulse": status === "contested",
        "bg-muted-foreground": status === "closed",
        "bg-confidence-high": status === "resolved",
      })} />
      {config.label}
    </span>
  );
}
