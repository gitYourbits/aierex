import { useEffect, useState } from "react";
import { trustService } from "@/services/trustService";
import type { Dispute, DriftAlert, AuditLogEntry } from "@/types";
import { DriftAlertBanner } from "@/components/shared/DriftAlertBanner";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { useNavigate } from "react-router-dom";
import { Lock, AlertTriangle, Activity, CheckCircle, Clock } from "lucide-react";

const disputeStatusConfig = {
  open: "bg-confidence-low-bg text-confidence-low",
  under_review: "bg-confidence-med-bg text-confidence-med",
  resolved: "bg-confidence-high-bg text-confidence-high",
  dismissed: "bg-muted text-muted-foreground",
};
const severityConfig = {
  low: "border-l-muted-foreground",
  medium: "border-l-confidence-med",
  high: "border-l-drift-warning",
  critical: "border-l-confidence-low",
};

/** Disputes, drift, audit — embedded in the team dashboard. */
export function AdminOperationsPanel() {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [alerts, setAlerts] = useState<DriftAlert[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [auditUnavailable, setAuditUnavailable] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.allSettled([trustService.getDisputes(), trustService.getDriftAlerts(), trustService.getAuditLog()])
      .then(([d, a, l]) => {
        if (d.status === "fulfilled") setDisputes(d.value);
        if (a.status === "fulfilled") setAlerts(a.value);
        if (l.status === "fulfilled") {
          setAuditLog(l.value);
        } else {
          setAuditUnavailable(true);
        }
        if (d.status === "rejected" || a.status === "rejected") {
          const firstError = d.status === "rejected" ? d.reason : a.status === "rejected" ? a.reason : null;
          setError(firstError instanceof Error ? firstError.message : "Failed to load admin data.");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-confidence-low">{error}</p>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Open Disputes", value: disputes.filter((d) => d.status === "open").length, color: "text-confidence-low", icon: AlertTriangle },
          { label: "Active Drift Alerts", value: alerts.filter((a) => a.status === "active").length, color: "text-drift-warning", icon: Activity },
          { label: "Under Review", value: disputes.filter((d) => d.status === "under_review").length, color: "text-confidence-med", icon: Clock },
          { label: "Resolved (7d)", value: disputes.filter((d) => d.status === "resolved").length, color: "text-confidence-high", icon: CheckCircle },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-4 flex items-center gap-3">
            <s.icon className={cn("h-5 w-5", s.color)} />
            <div>
              <p className={cn("text-xl font-medium", s.color)}>{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {loading ? (
        <SkeletonList count={4} />
      ) : (
        <Tabs defaultValue="disputes">
          <TabsList>
            <TabsTrigger value="disputes">Dispute Queue ({disputes.filter((d) => d.status !== "resolved").length})</TabsTrigger>
            <TabsTrigger value="drift">Drift Alerts ({alerts.filter((a) => a.status === "active").length})</TabsTrigger>
            <TabsTrigger value="audit">Audit Log</TabsTrigger>
          </TabsList>

          <TabsContent value="disputes" className="mt-4 space-y-3">
            {disputes.map((d) => (
              <div key={d.dispute_id} className={cn("rounded-xl border bg-card p-5 border-l-4 space-y-3", severityConfig[d.severity])}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="font-medium">{d.title}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Raised by {d.raised_by_name} · {new Date(d.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", disputeStatusConfig[d.status])}>
                      {d.status.replace("_", " ")}
                    </span>
                    <span
                      className={cn(
                        "text-xs px-2 py-0.5 rounded-full font-medium capitalize border",
                        {
                          "bg-confidence-low-bg text-confidence-low border-confidence-low/30": d.severity === "critical" || d.severity === "high",
                          "bg-confidence-med-bg text-confidence-med border-confidence-med/30": d.severity === "medium",
                          "bg-muted text-muted-foreground border-border": d.severity === "low",
                        },
                      )}
                    >
                      {d.severity}
                    </span>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{d.description}</p>
                {d.resolution && <div className="bg-confidence-high-bg text-confidence-high p-2.5 rounded-lg text-sm">✓ {d.resolution}</div>}
                {d.status !== "resolved" && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => navigate(`/community/${d.thread_id}`)}>
                      View Thread
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </TabsContent>

          <TabsContent value="drift" className="mt-4">
            <DriftAlertBanner
              alerts={alerts}
              onAcknowledge={(id) => {
                trustService.acknowledgeAlert(id);
                setAlerts((prev) => prev.map((a) => (a.alert_id === id ? { ...a, status: "acknowledged" } : a)));
              }}
              onViewThread={(id) => navigate(`/community/${id}`)}
            />
            {alerts.filter((a) => a.status === "acknowledged").length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-medium text-muted-foreground mb-2">Acknowledged</p>
                {alerts
                  .filter((a) => a.status === "acknowledged")
                  .map((a) => (
                    <div key={a.alert_id} className="rounded-lg border bg-card p-4 flex items-center gap-3 mb-2 opacity-60">
                      <Activity className="h-4 w-4 text-muted-foreground" />
                      <div className="flex-1">
                        <p className="text-sm">{a.claim_summary}</p>
                        <p className="text-xs text-muted-foreground">{a.kb_name}</p>
                      </div>
                      <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">Acknowledged</span>
                    </div>
                  ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="audit" className="mt-4">
            {auditUnavailable ? (
              <p className="text-sm text-muted-foreground">Audit log endpoint is not enabled in this backend build yet.</p>
            ) : (
              <div className="rounded-xl border bg-card divide-y divide-border overflow-hidden">
                <div className="grid grid-cols-12 gap-2 px-4 py-3 text-xs font-medium text-muted-foreground bg-muted/50">
                  <span className="col-span-2">Time</span>
                  <span className="col-span-2">Actor</span>
                  <span className="col-span-3">Action</span>
                  <span className="col-span-3">Target</span>
                  <span className="col-span-2">Details</span>
                </div>
                {auditLog.map((log) => (
                  <div key={log.log_id} className="grid grid-cols-12 gap-2 px-4 py-3 text-xs items-start hover:bg-muted/20">
                    <span className="col-span-2 text-muted-foreground">
                      {new Date(log.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span className="col-span-2 font-medium truncate">{log.actor_name}</span>
                    <code className="col-span-3 text-primary font-mono truncate">{log.action}</code>
                    <span className="col-span-3 text-muted-foreground truncate">
                      {log.target_type}/{log.target_id}
                    </span>
                    <span className="col-span-2 text-muted-foreground truncate">{log.details}</span>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

/** @deprecated Prefer `/admin` team dashboard; kept for direct deep-links. */
export default function AdminPage() {
  const navigate = useNavigate();
  const isAdmin = authService.hasRole("admin");

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8">
        <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4">
          <Lock className="h-8 w-8 text-muted-foreground" />
        </div>
        <h2 className="text-xl font-medium mb-2">Admin Access Required</h2>
        <p className="text-sm text-muted-foreground max-w-sm mb-6">You need administrator or moderator role to access the Admin Console.</p>
        <Button variant="outline" onClick={() => navigate("/")}>
          Return to Dashboard
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-medium text-foreground">Admin Console</h1>
        <p className="text-sm text-muted-foreground mt-1">Disputes, drift alerts, moderation queue, and audit log.</p>
      </div>
      <AdminOperationsPanel />
    </div>
  );
}
