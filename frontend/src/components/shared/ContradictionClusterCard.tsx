import { cn } from "@/lib/utils";
import type { ContradictionCluster } from "@/types";
import { AlertTriangle, GitMerge, ExternalLink } from "lucide-react";

interface ContradictionClusterCardProps {
  cluster: ContradictionCluster;
  onViewThread?: (thread_id: string) => void;
  className?: string;
}

const severityConfig = {
  low: { color: "border-confidence-med/40 bg-confidence-med/5", icon: "text-confidence-med", badge: "bg-confidence-med/10 text-confidence-med", label: "Low Conflict" },
  medium: { color: "border-drift-warning/40 bg-drift-warning/5", icon: "text-drift-warning", badge: "bg-drift-warning/10 text-drift-warning", label: "Medium Conflict" },
  high: { color: "border-confidence-low/40 bg-confidence-low/5", icon: "text-confidence-low", badge: "bg-confidence-low/10 text-confidence-low", label: "High Conflict" },
};

const resolutionConfig = {
  unresolved: { label: "Unresolved", classes: "bg-confidence-low/10 text-confidence-low" },
  partially_resolved: { label: "Partially Resolved", classes: "bg-confidence-med/10 text-confidence-med" },
  resolved: { label: "Resolved", classes: "bg-confidence-high/10 text-confidence-high" },
};

export function ContradictionClusterCard({ cluster, onViewThread, className }: ContradictionClusterCardProps) {
  const sev = severityConfig[cluster.severity];
  const res = resolutionConfig[cluster.resolution_status];

  return (
    <div className={cn("rounded-lg border p-4 space-y-3", sev.color, className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className={cn("h-4 w-4 shrink-0", sev.icon)} />
          <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full", sev.badge)}>
            {sev.label}
          </span>
        </div>
        <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", res.classes)}>
          {res.label}
        </span>
      </div>

      <p className="text-sm font-medium text-foreground">{cluster.summary}</p>

      <div className="space-y-1.5">
        {cluster.conflicting_claims.map((claim, i) => (
          <div key={i} className="flex items-start gap-2">
            <div className={cn("mt-1.5 h-1.5 w-1.5 rounded-full shrink-0", sev.icon.replace("text-", "bg-"))} />
            <p className="text-xs text-muted-foreground">{claim}</p>
          </div>
        ))}
      </div>

      {cluster.related_thread_ids.length > 0 && onViewThread && (
        <div className="flex flex-wrap gap-2 pt-1">
          {cluster.related_thread_ids.map((id) => (
            <button
              key={id}
              onClick={() => onViewThread(id)}
              className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
            >
              <GitMerge className="h-3 w-3" />
              View Thread
              <ExternalLink className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
