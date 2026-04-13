import { useEffect, useState } from "react";
import { trustService } from "@/services/trustService";
import type { AuthorAnalytics, KBTrust } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { AuthorTrustedBadge, isAuthorTrustedByScore } from "@/components/shared/AuthorReputationSubline";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { TrendingUp, TrendingDown, Minus, BarChart3, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

function TrendBadge({ trend }: { trend: number }) {
  const Icon = trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus;
  const color = trend > 0 ? "text-confidence-high" : trend < 0 ? "text-confidence-low" : "text-muted-foreground";
  return (
    <span className={cn("flex items-center gap-1 text-xs font-medium", color)}>
      <Icon className="h-3 w-3" />
      {trend > 0 ? "+" : ""}
      {trend}
    </span>
  );
}

function MiniSparkline({ history }: { history: { date: string; score: number }[] }) {
  if (!history.length) return null;
  const max = Math.max(...history.map((h) => h.score), 1);
  const min = Math.min(...history.map((h) => h.score));
  const range = max - min || 1;
  const W = 80,
    H = 28;
  const pts = history.map((h, i) => {
    const x = (i / Math.max(history.length - 1, 1)) * W;
    const y = H - ((h.score - min) / range) * H;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg width={W} height={H} className="overflow-visible">
      <polyline
        fill="none"
        stroke="hsl(var(--primary))"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

function parseKbHistory(raw: KBTrust["score_history"]): { date: string; score: number }[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw) as { date: string; score: number }[];
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Trust page normalizes API `score_history` (string or array) to an array for charts. */
type KBTrustUiRow = Omit<KBTrust, "score_history"> & {
  score_history: { date: string; score: number }[];
};

export default function TrustPage({ mode = "author" }: { mode?: "author" | "reader" }) {
  const [kbs, setKbs] = useState<KBTrustUiRow[]>([]);
  const [analytics, setAnalytics] = useState<AuthorAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "author") {
      setLoading(false);
      return;
    }
    Promise.all([trustService.getKBTrust(), trustService.getAuthorAnalytics()])
      .then(([kbRows, a]) => {
        setKbs(kbRows.map((k) => ({ ...k, score_history: parseKbHistory(k.score_history) })));
        setAnalytics(a);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load trust data."))
      .finally(() => setLoading(false));
  }, [mode]);

  if (mode !== "author") {
    return (
      <div className="p-6 max-w-5xl mx-auto">
        <p className="text-sm text-muted-foreground">Trust overview for readers is not available on this route.</p>
      </div>
    );
  }

  const rep = analytics?.reputation;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-foreground">Trust &amp; reputation</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Per–knowledgebase trust (votes, likes, deduplicated views) and your overall author reputation (mean trust
            across KBs you own). Operational drift/dispute counts on KB cards are diagnostics only.
          </p>
        </div>
        <Button variant="outline" className="gap-2 shrink-0" asChild>
          <Link to="/author/stats">
            <BarChart3 className="h-4 w-4" />
            Author analytics
          </Link>
        </Button>
      </div>

      {loading ? (
        <SkeletonList count={4} />
      ) : error ? (
        <p className="text-sm text-confidence-low">{error}</p>
      ) : (
        <Tabs defaultValue="trusts">
          <TabsList>
            <TabsTrigger value="trusts">Trust</TabsTrigger>
            <TabsTrigger value="reputation">Reputation</TabsTrigger>
          </TabsList>

          <TabsContent value="trusts" className="mt-4">
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground mb-4">
              Trust scores (0–100) for each of your knowledgebases. Only KBs you manage appear here.
            </div>
            <div className="space-y-3">
              {kbs.length === 0 ? (
                <p className="text-sm text-muted-foreground rounded-xl border border-border bg-card p-6">
                  No knowledgebases yet. Create one from publisher workspace to see trust here.
                </p>
              ) : null}
              {kbs.map((kb) => (
                <div key={kb.kb_id} className="rounded-xl border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <p className="font-medium">{kb.kb_name}</p>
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
                      <span className="text-2xl font-medium">{kb.trust_score}</span>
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

          <TabsContent value="reputation" className="mt-4">
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground mb-4">
              Your author reputation is the mean of per-KB trust across everything you publish. Shown as a 0–100 score
              with recent daily samples.
            </div>
            {!rep ? (
              <p className="text-sm text-muted-foreground">Could not load reputation.</p>
            ) : (
              <div className="rounded-xl border bg-card p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Current reputation</p>
                    <div className="flex flex-wrap items-center gap-3 mt-2">
                      <span className="text-4xl font-medium tabular-nums">{rep.score}</span>
                      {isAuthorTrustedByScore(rep.score) ? (
                        <AuthorTrustedBadge className="text-sm px-2.5 py-1 [&_svg]:h-4 [&_svg]:w-4" />
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">
                      Normalized index: {(rep.value * 100).toFixed(1)} / 100. Trusted authors are at 70+ on the 0–100 scale.
                    </p>
                    {analytics != null ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground mt-3">
                        <Users className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span>
                          <span className="font-medium tabular-nums text-foreground">
                            {analytics.subscriber_count ?? 0}
                          </span>{" "}
                          subscriber{(analytics.subscriber_count ?? 0) === 1 ? "" : "s"}
                        </span>
                      </p>
                    ) : null}
                  </div>
                </div>
                {rep.history.length > 0 ? (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={rep.history} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} width={32} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="score" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Not enough history to chart yet.</p>
                )}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
