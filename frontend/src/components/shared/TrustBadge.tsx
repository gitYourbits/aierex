import { cn } from "@/lib/utils";
import type { TrustTier } from "@/types";
import { ShieldCheck, Shield, AlertTriangle, XCircle } from "lucide-react";

interface TrustBadgeProps {
  tier: TrustTier;
  score?: number;
  size?: "sm" | "md" | "lg";
  showScore?: boolean;
  className?: string;
}

const tierConfig: Record<TrustTier, { label: string; icon: React.ElementType; classes: string }> = {
  verified: { label: "Verified", icon: ShieldCheck, classes: "bg-confidence-high text-confidence-high border-confidence-high/30" },
  trusted: { label: "Trusted", icon: Shield, classes: "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800" },
  provisional: { label: "Provisional", icon: AlertTriangle, classes: "bg-confidence-med text-confidence-med border-confidence-med/30" },
  contested: { label: "Contested", icon: XCircle, classes: "bg-trust-contested text-trust-contested border-trust-contested/30" },
};

const sizeConfig = {
  sm: { badge: "px-1.5 py-0.5 text-xs gap-1", icon: "h-3 w-3" },
  md: { badge: "px-2 py-1 text-xs gap-1.5", icon: "h-3.5 w-3.5" },
  lg: { badge: "px-3 py-1.5 text-sm gap-2", icon: "h-4 w-4" },
};

export function TrustBadge({ tier, score, size = "md", showScore = false, className }: TrustBadgeProps) {
  const config = tierConfig[tier];
  const sizeClasses = sizeConfig[size];
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center font-medium rounded-full border",
        sizeClasses.badge,
        config.classes,
        className
      )}
    >
      <Icon className={cn(sizeClasses.icon, "shrink-0")} />
      {config.label}
      {showScore && score !== undefined && (
        <span className="opacity-70 ml-0.5">· {score}</span>
      )}
    </span>
  );
}
