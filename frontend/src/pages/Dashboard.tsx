import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { trustService } from "@/services/trustService";
import { threadService } from "@/services/threadService";
import type { DashboardKPI, ActivityItem, DriftAlert, ReputationSummary, Dispute, Thread } from "@/types";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { DriftAlertBanner } from "@/components/shared/DriftAlertBanner";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/authService";
import {
  Database, Zap, AlertTriangle, Activity, ShieldCheck, CheckCircle,
  Upload, MessageSquare, TrendingUp, TrendingDown, Minus,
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
        <p className="text-3xl font-medium tracking-tight text-foreground">{kpi.value}</p>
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

function ActivityFeed({ items, onNavigate }: { items: ActivityItem[]; onNavigate: (path?: string) => void }) {
  return (
    <div className="space-y-1">
      {items.map((item) => {
        const Icon = ACTIVITY_ICONS[item.type] ?? Activity;
        const timeAgo = new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const path = typeof item.metadata?.path === "string" ? item.metadata.path : undefined;
        return (
          <button
            key={item.activity_id}
            type="button"
            onClick={() => onNavigate(path)}
            className={cn(
              "w-full flex items-start gap-3 py-2.5 border-b border-border/50 last:border-0 text-left rounded-lg",
              path ? "hover:bg-muted/40 transition-colors" : "cursor-default",
            )}
          >
            <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
              <Icon className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground leading-snug">{item.description}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {item.actor_name} · {timeAgo}
                {path ? ` · ${item.metadata?.label ?? "Open"}` : ""}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const [kpis, setKpis] = useState<DashboardKPI[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [alerts, setAlerts] = useState<DriftAlert[]>([]);
  const [reputation, setReputation] = useState<ReputationSummary[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const user = authService.getCurrentUser();
  const normalizedRole = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;

  useEffect(() => {
    Promise.all([
      trustService.getDashboardKPIs(),
      trustService.getActivity(),
      trustService.getDriftAlerts(),
      trustService.getReputation({ discovery: true }),
      trustService.getDisputes(),
      threadService.list(),
    ])
      .then(([kpis, activity, alerts, reputation, disputes, threads]) => {
        setKpis(kpis);
        setActivity(activity);
        setAlerts(alerts);
        setReputation(reputation);
        setDisputes(disputes);
        setThreads(threads);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dashboard data."))
      .finally(() => setLoading(false));
  }, []);

  const handleAcknowledgeAlert = async (alert_id: string) => {
    try {
      await trustService.acknowledgeAlert(alert_id);
      setAlerts((prev) => prev.map((a) => a.alert_id === alert_id ? { ...a, status: "acknowledged" } : a));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to acknowledge alert.");
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-medium text-foreground">Good morning, {user.name.split(" ")[0]} 👋</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {normalizedRole === "author" || normalizedRole === "admin"
              ? "Here is the current state of your published desks, discussions, and trust queue."
              : "Here's what's happening in your workspace today."}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => navigate("/knowledgebases")} className="gap-2">
            <Upload className="h-4 w-4" />
            {normalizedRole === "author" || normalizedRole === "admin" ? "Open desks" : "Upload docs"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/community")} className="gap-2">
            <MessageSquare className="h-4 w-4" />
            {normalizedRole === "author" || normalizedRole === "admin" ? "Review Discussions" : "Open Thread"}
          </Button>
          {normalizedRole === "reader" && (
            <Button size="sm" onClick={() => navigate("/chats")} className="gap-2">
              <Zap className="h-4 w-4" />
              Ask Question
            </Button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-confidence-low">{error}</p>}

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
            <h2 className="font-medium text-foreground">Recent Activity</h2>
          </div>
          <div className="p-5">
            {loading ? <SkeletonList count={4} /> : activity.length === 0 ? (
              <EmptyState icon={Activity} title="No activity yet" description="As users ingest, query, and validate, activity will show up here." />
            ) : (
              <ActivityFeed items={activity} onNavigate={(path) => path && navigate(path)} />
            )}
          </div>
        </div>

        {/* Side widgets */}
        <div className="space-y-6">
          {/* Top trusted publishers */}
          <div className="rounded-xl border bg-card">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="font-medium text-foreground text-sm">Top trusted publishers</h2>
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => navigate("/trust")}>
                View all
              </Button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-muted-foreground">
                Benchmark of the strongest publisher trust records in this workspace so you can compare where your published
                work stands today.
              </p>
              {reputation.filter((r) => r.role === "author" || r.role === "admin").slice(0, 3).map((r) => (
                <div key={r.user_id} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                    <span className="text-xs font-medium text-white">{r.name[0]}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{r.name}</p>
                    <TrustBadge tier={r.trust_tier} size="sm" />
                  </div>
                  <span className="text-sm font-medium text-foreground">{r.score}</span>
                </div>
              ))}
              {reputation.length === 0 && (
                <p className="text-xs text-muted-foreground">No reputation records available yet.</p>
              )}
            </div>
          </div>

          {/* Needs review */}
          <div className="rounded-xl border bg-card">
            <div className="p-4 border-b border-border">
              <h2 className="font-medium text-foreground text-sm">Needs Review</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Your action queue across disputes, drift alerts, and contested discussions tied to your published work.
              </p>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Open disputes</span>
                <span className="text-sm font-medium text-confidence-low">
                  {disputes.filter((d) => d.status === "open" || d.status === "under_review").length}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Active drift alerts</span>
                <span className="text-sm font-medium text-drift-warning">{alerts.filter((a) => a.status === "active").length}</span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Contested threads</span>
                <span className="text-sm font-medium text-trust-contested">{threads.filter((t) => t.status === "contested").length}</span>
              </div>
              <Button className="w-full mt-1" size="sm" variant="ghost" onClick={() => navigate("/community")}>
                Open review queue
              </Button>
            </div>
          </div>

          {/* Recently Resolved */}
          <div className="rounded-xl border bg-card">
            <div className="p-4 border-b border-border">
              <h2 className="font-medium text-foreground text-sm">Recently Resolved</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Recent closures on discussions around your workspace, useful as a short memory of what was settled and by whom.
              </p>
            </div>
            <div className="p-4 space-y-3">
              {threads
                .filter((t) => t.status === "resolved")
                .slice(0, 3)
                .map((t) => (
                <div key={t.thread_id} className="space-y-0.5 cursor-pointer hover:opacity-80 transition-opacity" onClick={() => navigate(`/community/${t.thread_id}`)}>
                  <p className="text-xs font-medium text-foreground line-clamp-1">{t.title}</p>
                  <p className="text-xs text-muted-foreground">{t.created_by_name} · {new Date(t.updated_at).toLocaleDateString()}</p>
                  <div className="flex items-center gap-1 text-confidence-high text-xs font-medium">
                    <CheckCircle className="h-3 w-3" />
                    Resolved
                  </div>
                </div>
              ))}
              {threads.filter((t) => t.status === "resolved").length === 0 && (
                <p className="text-xs text-muted-foreground">No resolved threads yet.</p>
              )}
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
