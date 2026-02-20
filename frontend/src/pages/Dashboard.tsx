import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { trustService } from "@/services/trustService";
import type { DashboardKPI, ActivityItem, DriftAlert } from "@/types";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { DriftAlertBanner } from "@/components/shared/DriftAlertBanner";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/authService";
import { MOCK_REPUTATION, MOCK_DRIFT_ALERTS } from "@/services/trustService";
import {
  Database, Zap, AlertTriangle, Activity, ShieldCheck, CheckCircle,
  Upload, MessageSquare, ArrowRight, TrendingUp, TrendingDown, Minus,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, React.ElementType> = {
  database: Database,
  zap: Zap,
  "alert-triangle": AlertTriangle,
  activity: Activity,
  shield: ShieldCheck,
  "check-circle": CheckCircle,
};

const ACTIVITY_ICONS: Record<string, React.ElementType> = {
  query: Zap,
  thread: MessageSquare,
  validation: CheckCircle,
  upload: Upload,
  dispute: AlertTriangle,
  resolution: ShieldCheck,
};

function KPICard({ kpi }: { kpi: DashboardKPI }) {
  const Icon = ICON_MAP[kpi.icon] ?? Activity;
  const TrendIcon = kpi.trend === "up" ? TrendingUp : kpi.trend === "down" ? TrendingDown : Minus;
  const trendColor = kpi.trend === "up" ? "text-confidence-high" : kpi.trend === "down" ? "text-confidence-low" : "text-muted-foreground";

  return (
    <div className="rounded-xl border bg-card p-5 space-y-4 card-hover">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">{kpi.label}</p>
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
          <Icon className="h-4.5 w-4.5 text-primary" style={{ height: "1.125rem", width: "1.125rem" }} />
        </div>
      </div>
      <div>
        <p className="text-3xl font-bold tracking-tight text-foreground">{kpi.value}</p>
        {kpi.delta !== undefined && (
          <p className={cn("flex items-center gap-1 text-xs mt-1 font-medium", trendColor)}>
            <TrendIcon className="h-3 w-3" />
            {kpi.trend !== "down" ? "+" : ""}{kpi.delta} {kpi.delta_label}
          </p>
        )}
      </div>
    </div>
  );
}

function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <div className="space-y-1">
      {items.map((item) => {
        const Icon = ACTIVITY_ICONS[item.type] ?? Activity;
        const timeAgo = new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return (
          <div key={item.activity_id} className="flex items-start gap-3 py-2.5 border-b border-border/50 last:border-0">
            <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
              <Icon className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground leading-snug">{item.description}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{item.actor_name} · {timeAgo}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const [kpis, setKpis] = useState<DashboardKPI[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [alerts, setAlerts] = useState<DriftAlert[]>(MOCK_DRIFT_ALERTS);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const user = authService.getCurrentUser();

  useEffect(() => {
    Promise.all([trustService.getDashboardKPIs(), trustService.getActivity()]).then(([kpis, activity]) => {
      setKpis(kpis);
      setActivity(activity);
      setLoading(false);
    });
  }, []);

  const handleAcknowledgeAlert = (alert_id: string) => {
    trustService.acknowledgeAlert(alert_id);
    setAlerts((prev) => prev.map((a) => a.alert_id === alert_id ? { ...a, status: "acknowledged" } : a));
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Good morning, {user.name.split(" ")[0]} 👋</h1>
          <p className="text-sm text-muted-foreground mt-1">Here's what's happening in your knowledge workspace today.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => navigate("/knowledgebases")} className="gap-2">
            <Upload className="h-4 w-4" />
            Upload Docs
          </Button>
          <Button size="sm" onClick={() => navigate("/query")} className="gap-2">
            <Zap className="h-4 w-4" />
            Ask Question
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/community")} className="gap-2">
            <MessageSquare className="h-4 w-4" />
            Open Thread
          </Button>
        </div>
      </div>

      {/* Drift Alerts */}
      <DriftAlertBanner
        alerts={alerts}
        onAcknowledge={handleAcknowledgeAlert}
        onViewThread={(id) => navigate(`/community/${id}`)}
      />

      {/* KPI Grid */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-28 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {kpis.map((kpi, i) => <KPICard key={i} kpi={kpi} />)}
        </div>
      )}

      {/* Three columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Activity feed */}
        <div className="lg:col-span-2 rounded-xl border bg-card">
          <div className="flex items-center justify-between p-5 border-b border-border">
            <h2 className="font-semibold text-foreground">Recent Activity</h2>
            <Button variant="ghost" size="sm" className="text-xs gap-1">
              View all <ArrowRight className="h-3 w-3" />
            </Button>
          </div>
          <div className="p-5">
            {loading ? <SkeletonList count={4} /> : <ActivityFeed items={activity} />}
          </div>
        </div>

        {/* Side widgets */}
        <div className="space-y-6">
          {/* Top trusted authors */}
          <div className="rounded-xl border bg-card">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="font-semibold text-foreground text-sm">Top Trusted Authors</h2>
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => navigate("/trust")}>
                View all
              </Button>
            </div>
            <div className="p-4 space-y-3">
              {MOCK_REPUTATION.slice(0, 3).map((r) => (
                <div key={r.user_id} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                    <span className="text-xs font-bold text-white">{r.name[0]}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{r.name}</p>
                    <TrustBadge tier={r.trust_tier} size="sm" />
                  </div>
                  <span className="text-sm font-bold text-foreground">{r.score}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Needs review */}
          <div className="rounded-xl border bg-card">
            <div className="p-4 border-b border-border">
              <h2 className="font-semibold text-foreground text-sm">Needs Review</h2>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Open disputes</span>
                <span className="text-sm font-semibold text-confidence-low">2</span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Active drift alerts</span>
                <span className="text-sm font-semibold text-drift-warning">3</span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Pending validations</span>
                <span className="text-sm font-semibold text-trust-contested">12</span>
              </div>
              <Button
                className="w-full mt-2"
                size="sm"
                variant="outline"
                onClick={() => navigate("/admin")}
              >
                Open Admin Console
              </Button>
            </div>
          </div>

          {/* Recently Resolved */}
          <div className="rounded-xl border bg-card">
            <div className="p-4 border-b border-border">
              <h2 className="font-semibold text-foreground text-sm">Recently Resolved</h2>
            </div>
            <div className="p-4 space-y-3">
              {[
                { title: "Metformin CKD dosing", resolvedBy: "Dr. Aisha Kowalski", ago: "18 days ago" },
                { title: "RLHF reward hacking scope", resolvedBy: "Marcus Chen", ago: "3 days ago" },
              ].map((r) => (
                <div key={r.title} className="space-y-0.5 cursor-pointer hover:opacity-80 transition-opacity" onClick={() => navigate("/community")}>
                  <p className="text-xs font-medium text-foreground line-clamp-1">{r.title}</p>
                  <p className="text-xs text-muted-foreground">{r.resolvedBy} · {r.ago}</p>
                  <div className="flex items-center gap-1 text-confidence-high text-xs font-medium">
                    <CheckCircle className="h-3 w-3" />
                    Resolved
                  </div>
                </div>
              ))}
              <Button className="w-full mt-1" size="sm" variant="ghost" onClick={() => navigate("/community")}>
                View all threads
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
