import { cn } from "@/lib/utils";
import type { ConfidenceLevel } from "@/types";

interface ConfidenceMeterProps {
  confidence: number; // 0–1
  level?: ConfidenceLevel;
  showValue?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

function getLevel(confidence: number): ConfidenceLevel {
  if (confidence >= 0.75) return "high";
  if (confidence >= 0.45) return "medium";
  return "low";
}

const levelConfig: Record<ConfidenceLevel, { bar: string; text: string; label: string }> = {
  high: { bar: "bg-confidence-high", text: "confidence-high", label: "High Confidence" },
  medium: { bar: "bg-confidence-med", text: "confidence-med", label: "Medium Confidence" },
  low: { bar: "bg-confidence-low", text: "confidence-low", label: "Low Confidence" },
};

const sizeConfig = {
  sm: { bar: "h-1", text: "text-xs" },
  md: { bar: "h-1.5", text: "text-xs" },
  lg: { bar: "h-2", text: "text-sm" },
};

export function ConfidenceMeter({ confidence, level, showValue = true, size = "md", className }: ConfidenceMeterProps) {
  const resolvedLevel = level ?? getLevel(confidence);
  const config = levelConfig[resolvedLevel];
  const sizeClasses = sizeConfig[size];
  const pct = Math.round(confidence * 100);

  return (
    <div className={cn("space-y-1", className)}>
      {showValue && (
        <div className="flex items-center justify-between">
          <span className={cn(sizeClasses.text, "text-muted-foreground")}>{config.label}</span>
          <span className={cn(sizeClasses.text, "font-semibold", config.text)}>{pct}%</span>
        </div>
      )}
      <div className={cn("w-full rounded-full bg-muted overflow-hidden", sizeClasses.bar)}>
        <div
          className={cn("h-full rounded-full transition-all duration-500", config.bar)}
          style={{ width: `${pct}%` }}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${config.label}: ${pct}%`}
        />
      </div>
    </div>
  );
}
