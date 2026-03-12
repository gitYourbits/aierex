import { useEffect, useState } from "react";
import { trustService } from "@/services/trustService";
import type { AuthorTrust, KBTrust, ReputationSummary } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus, CheckCircle, XCircle } from "lucide-react";

function TrendBadge({ trend }: { trend: number }) {
  const Icon = trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus;
  const color = trend > 0 ? "text-confidence-high" : trend < 0 ? "text-confidence-low" : "text-muted-foreground";
  return (
    <span className={cn("flex items-center gap-1 text-xs font-medium", color)}>
      <Icon className="h-3 w-3" />{trend > 0 ? "+" : ""}{trend}
    </span>
  );
}

function MiniSparkline({ history }: { history: { date: string; score: number }[] }) {
  const max = Math.max(...history.map((h) => h.score));
  const min = Math.min(...history.map((h) => h.score));
  const range = max - min || 1;
  const W = 80, H = 28;
  const pts = history.map((h, i) => {
    const x = (i / (history.length - 1)) * W;
    const y = H - ((h.score - min) / range) * H;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg width={W} height={H} className="overflow-visible">
      <polyline fill="none" stroke="hsl(var(--primary))" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
}

export default function TrustPage({ mode = "author" }: { mode?: "author" | "reader" }) {
  const [authors, setAuthors] = useState<AuthorTrust[]>([]);
  const [kbs, setKbs] = useState<KBTrust[]>([]);
  const [users, setUsers] = useState<ReputationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([trustService.getAuthorTrust(), trustService.getKBTrust(), trustService.getReputation()])
      .then(([a, k, u]) => {
        setAuthors(a);
        setKbs(k);
        setUsers(u);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load trust data."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Trust & Reputation</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {mode === "author"
            ? "Dynamic trust state for your authored KBs, your standing relative to other authors, and the reputation signals driving those scores."
            : "Trust scores, trends, and reputation signals across authors, KBs, and users."}
        </p>
      </div>

      {loading ? <SkeletonList count={4} /> : error ? (
        <p className="text-sm text-confidence-low">{error}</p>
      ) : (
        <Tabs defaultValue={mode === "author" ? "authors" : "kbs"}>
          <TabsList>
            <TabsTrigger value="authors">Author Trust</TabsTrigger>
            <TabsTrigger value="kbs">KB Trust</TabsTrigger>
            {mode === "author" && <TabsTrigger value="users">User Reputation</TabsTrigger>}
          </TabsList>

          <TabsContent value="authors" className="mt-4">
            <div className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground mb-4">
              Author trust blends accepted vs rejected validations, authored KB footprint, and discussion pressure into a persisted score with trend history.
            </div>
            <div className="rounded-xl border bg-card divide-y divide-border overflow-hidden">
              <div className="grid grid-cols-12 gap-4 px-5 py-3 text-xs font-medium text-muted-foreground bg-muted/50">
                <span className="col-span-3">Author</span>
                <span className="col-span-2">Domain</span>
                <span className="col-span-2">Trust</span>
                <span className="col-span-2">Score</span>
                <span className="col-span-2">Trend</span>
                <span className="col-span-1">Docs</span>
              </div>
              {authors.map((a) => (
                <div key={a.author_id} className="grid grid-cols-12 gap-4 px-5 py-4 items-center hover:bg-muted/30 transition-colors">
                  <div className="col-span-3 flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                      <span className="text-xs font-bold text-white">{a.name[0]}</span>
                    </div>
                    <span className="text-sm font-medium truncate">{a.name}</span>
                  </div>
                  <span className="col-span-2 text-xs text-muted-foreground truncate">{a.domain}</span>
                  <div className="col-span-2"><TrustBadge tier={a.trust_tier} size="sm" /></div>
                  <div className="col-span-2">
                    <ConfidenceMeter confidence={a.trust_score / 100} showValue={false} size="sm" />
                    <span className="text-xs font-semibold">{a.trust_score}</span>
                  </div>
                  <div className="col-span-2 flex items-center gap-2">
                    <MiniSparkline history={a.score_history} />
                    <TrendBadge trend={a.trend} />
                  </div>
                  <span className="col-span-1 text-sm text-muted-foreground">{a.doc_count}</span>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="kbs" className="mt-4">
            <div className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground mb-4">
              KB trust reacts to validation outcomes, disputes, drift alerts, and document coverage so the score reflects current operational quality rather than static seed values.
            </div>
            <div className="space-y-3">
              {kbs.map((kb) => (
                <div key={kb.kb_id} className="rounded-xl border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <p className="font-semibold">{kb.kb_name}</p>
                      <div className="flex items-center gap-3 mt-1">
                        <TrustBadge tier={kb.trust_tier} size="sm" />
                        {kb.drift_alerts > 0 && (
                          <span className="text-xs bg-drift-warning-bg text-drift-warning px-2 py-0.5 rounded-full font-medium">
                            {kb.drift_alerts} drift alerts
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <MiniSparkline history={kb.score_history} />
                      <TrendBadge trend={kb.trend} />
                      <span className="text-2xl font-bold">{kb.trust_score}</span>
                    </div>
                  </div>
                  <ConfidenceMeter confidence={kb.trust_score / 100} showValue={false} />
                  <div className="flex gap-4 text-xs text-muted-foreground">
                    <span>{kb.doc_count} docs</span>
                    <span className="text-trust-contested">{kb.contested_count} contested</span>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="users" className="mt-4">
            <div className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground mb-4">
              User reputation summarizes participation quality, validation record, and activity footprint across the workspace.
            </div>
            <div className="space-y-3">
              {users.map((u) => (
                <div key={u.user_id} className="rounded-xl border bg-card p-5 flex items-center gap-5 flex-wrap">
                  <div className="w-10 h-10 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                    <span className="text-sm font-bold text-white">{u.name[0]}</span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold">{u.name}</p>
                      <TrustBadge tier={u.trust_tier} size="sm" />
                      <span className="text-xs text-muted-foreground capitalize">({u.role})</span>
                    </div>
                    <div className="flex gap-4 text-xs">
                      <span className="flex items-center gap-1 text-confidence-high"><CheckCircle className="h-3 w-3" />{u.accepted} accepted</span>
                      <span className="flex items-center gap-1 text-confidence-low"><XCircle className="h-3 w-3" />{u.rejected} rejected</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {u.expertise_domains.map((d) => <span key={d} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{d}</span>)}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="text-3xl font-bold">{u.score}</p>
                    <TrendBadge trend={u.trend} />
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
