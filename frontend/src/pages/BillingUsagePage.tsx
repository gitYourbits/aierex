import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { SkeletonList } from "@/components/shared/StateComponents";
import { billingService } from "@/services/billingService";
import type { BillingUsageSummary } from "@/types";
import { ResponsiveContainer, Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function BillingUsagePage() {
  const [data, setData] = useState<BillingUsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    billingService
      .getUsage()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load usage."))
      .finally(() => setLoading(false));
  }, []);

  const publisherBars = useMemo(
    () => (data?.by_publisher ?? []).slice(0, 8).map((r) => ({ name: r.publisher_name, credits: r.credits })),
    [data],
  );
  const contentBars = useMemo(
    () => (data?.by_content ?? []).slice(0, 8).map((r) => ({ name: r.kb_name, credits: r.credits })),
    [data],
  );

  const kbNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const row of data?.by_content ?? []) {
      if (row.kb_id) m.set(row.kb_id, row.kb_name || "Desk");
    }
    return m;
  }, [data?.by_content]);

  const recentDebitsTotal = useMemo(
    () => (data?.recent_debits ?? []).reduce((sum, d) => sum + (d.debit_credits || 0), 0),
    [data?.recent_debits],
  );

  const progress = data?.progress;
  const usagePctBar = Math.min(100, Math.max(0, Number(progress?.usage_percent ?? 0)));
  const purchasedTotal = progress?.total_purchased_credits ?? 0;
  const purchasedUsed =
    progress?.purchased_credits_used ??
    (purchasedTotal > 0 ? Math.round((usagePctBar / 100) * purchasedTotal) : 0);
  const displayTotalLabel =
    progress?.simulation_mode && progress?.display_total === "∞"
      ? "∞"
      : String(purchasedTotal);

  if (loading) return <div className="p-6 max-w-6xl mx-auto"><SkeletonList count={4} /></div>;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight">Usage & monitoring</h1>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          You see how much of your purchased credits you have used, and where chats drew from—so you can plan top-ups without guessing.
        </p>
      </div>
      {data?.progress?.simulation_mode ? (
        <Alert>
          <AlertTitle>Beta simulation mode</AlertTitle>
          <AlertDescription>
            During beta you are not blocked by limits; this page still shows how credits would move so you can learn the product with real-feel numbers.
          </AlertDescription>
        </Alert>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Card>
        <CardHeader>
          <CardDescription>Purchased credit usage</CardDescription>
          <CardTitle className="text-3xl tabular-nums">{usagePctBar}%</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Progress value={usagePctBar} />
          <p className="text-xs text-muted-foreground leading-relaxed">
            <span className="text-foreground font-medium tabular-nums">{purchasedUsed}</span> of{" "}
            <span className="tabular-nums">{displayTotalLabel}</span> purchased credits used
            {progress?.simulation_mode ? " (beta simulation)." : "."} This percentage reflects only your purchased balance—daily trial credits are tracked separately.
          </p>
          {(progress?.spent_credits ?? 0) !== purchasedUsed ? (
            <p className="text-[11px] text-muted-foreground/90">
              All debits in the ledger sum to{" "}
              <span className="tabular-nums font-medium text-foreground">{progress?.spent_credits ?? 0}</span> credits
              (includes trial-tagged chats when applicable).
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Spend by publisher</CardTitle>
            <CardDescription>Credits spent across publisher knowledge desks.</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={publisherBars} margin={{ top: 8, right: 8, left: -12, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" angle={-20} textAnchor="end" height={56} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="credits" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Spend by desk content</CardTitle>
            <CardDescription>Top desks where credits were consumed.</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={contentBars} margin={{ top: 8, right: 8, left: -12, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" angle={-20} textAnchor="end" height={56} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="credits" fill="hsl(var(--info))" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent debits</CardTitle>
          <CardDescription>
            Latest charged chat requests. The percent is each row&apos;s share of the credits in this list (same order as the API batch).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.recent_debits ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No debits yet.</p>
          ) : (
            data!.recent_debits.slice(0, 20).map((d) => {
              const deskLabel = d.kb_id ? kbNameById.get(d.kb_id) || "Your desk" : "Desk chat";
              const sharePct =
                recentDebitsTotal > 0
                  ? Math.round((d.debit_credits / recentDebitsTotal) * 1000) / 10
                  : 0;
              return (
                <div key={d.debit_id} className="rounded-md border p-3 text-sm flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{d.debit_credits} credits · {d.debit_source}</p>
                    <p className="text-xs text-muted-foreground">
                      {deskLabel} · {new Date(d.created_at).toLocaleString()}
                    </p>
                  </div>
                  <p className="text-xs tabular-nums text-muted-foreground shrink-0" title="Share of credits in this recent-debits list">
                    {sharePct}%
                  </p>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
