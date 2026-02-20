import { cn } from "@/lib/utils";
import type { DriftAlert } from "@/types";
import { Activity, X, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DriftAlertBannerProps {
  alerts: DriftAlert[];
  onAcknowledge?: (alert_id: string) => void;
  onViewThread?: (thread_id: string) => void;
  compact?: boolean;
  className?: string;
}

const driftTypeLabels = {
  contradiction: "Contradiction Detected",
  staleness: "Data Staleness",
  source_conflict: "Source Conflict",
  confidence_drop: "Confidence Drop",
};

const severityConfig = {
  low: "border-confidence-med/40 bg-confidence-med/5 text-confidence-med",
  medium: "border-drift-warning/40 bg-drift-warning/5 text-drift-warning",
  high: "border-confidence-low/40 bg-confidence-low/5 text-confidence-low",
};

export function DriftAlertBanner({ alerts, onAcknowledge, onViewThread, compact = false, className }: DriftAlertBannerProps) {
  const active = alerts.filter((a) => a.status === "active");
  if (active.length === 0) return null;

  if (compact) {
    return (
      <div className={cn("flex items-center gap-3 px-4 py-2.5 rounded-lg border border-drift-warning/40 bg-drift-warning/5", className)}>
        <Activity className="h-4 w-4 text-drift-warning shrink-0 animate-pulse-trust" />
        <span className="text-sm font-medium text-drift-warning">
          {active.length} drift alert{active.length > 1 ? "s" : ""} require attention
        </span>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      {active.map((alert) => (
        <div
          key={alert.alert_id}
          className={cn("rounded-lg border px-4 py-3 flex items-start gap-3", severityConfig[alert.severity])}
        >
          <Activity className="h-4 w-4 shrink-0 mt-0.5 animate-pulse-trust" />
          <div className="flex-1 min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wide">
                {driftTypeLabels[alert.drift_type]}
              </span>
              <span className="text-xs opacity-70">{alert.kb_name}</span>
            </div>
            <p className="text-sm font-medium">{alert.claim_summary}</p>
            {alert.confidence_delta && (
              <p className="text-xs opacity-70">Confidence Δ: {Math.round(alert.confidence_delta * 100)}%</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onViewThread && alert.related_thread_ids[0] && (
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => onViewThread(alert.related_thread_ids[0])}>
                View <ArrowRight className="h-3 w-3 ml-1" />
              </Button>
            )}
            {onAcknowledge && (
              <button
                onClick={() => onAcknowledge(alert.alert_id)}
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                aria-label="Acknowledge alert"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
