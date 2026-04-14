import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonList } from "@/components/shared/StateComponents";
import { billingService } from "@/services/billingService";
import type { PublisherEarningsResponse } from "@/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ResponsiveContainer, Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";

function dayLabel(s: string) {
  if (!s) return "";
  return new Date(s).toLocaleDateString();
}

export default function PublisherEarningsPage() {
  const [data, setData] = useState<PublisherEarningsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const simulationMode = Boolean(data?.simulation_mode);

  useEffect(() => {
    billingService
      .getPublisherEarnings()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load earnings."))
      .finally(() => setLoading(false));
  }, []);

  const series = useMemo(() => {
    const byDay: Record<string, { date: string; payout: number; gross: number }> = {};
    for (const row of data?.rows ?? []) {
      const key = String(row.created_at || "").slice(0, 10);
      if (!byDay[key]) byDay[key] = { date: key, payout: 0, gross: 0 };
      byDay[key].payout += (row.payout_cents || 0) / 100;
      byDay[key].gross += (row.gross_cents || 0) / 100;
    }
    return Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  const totalUsd = Number(data?.summary.dummy_total_usd ?? 0);
  const grossUsd = Number(data?.summary.dummy_gross_usd ?? 0);

  if (loading) return <div className="p-6 max-w-6xl mx-auto"><SkeletonList count={4} /></div>;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight">Earnings</h1>
        <p className="text-sm text-muted-foreground mt-2">Publisher earnings and monitoring for knowledge-desk usage allocation.</p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {data?.beta_notice ? (
        <Alert>
          <AlertTitle>Beta earnings notice</AlertTitle>
          <AlertDescription>{data.beta_notice}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardDescription>{simulationMode ? "Dummy payout total" : "Payout total"}</CardDescription>
            <CardTitle className="text-3xl">${totalUsd.toFixed(2)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{simulationMode ? "Gross attributed amount (dummy)" : "Gross attributed amount"}</CardDescription>
            <CardTitle className="text-3xl">${grossUsd.toFixed(2)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader><CardDescription>Paying consumers</CardDescription><CardTitle className="text-3xl">{data?.summary.consumer_count ?? 0}</CardTitle></CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Earnings over time</CardTitle>
          <CardDescription>
            {simulationMode
              ? "Daily aggregated dummy payout and gross attributed amount."
              : "Daily aggregated payout and gross attributed amount."}
          </CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip labelFormatter={dayLabel} />
              <Area type="monotone" dataKey="payout" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.2} name="Payout USD" />
              <Area type="monotone" dataKey="gross" stroke="hsl(var(--info))" fill="hsl(var(--info))" fillOpacity={0.15} name="Gross USD" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent earnings rows</CardTitle>
          <CardDescription>High-level payout rows without exposing internal algorithm details.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.rows ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No earnings rows yet.</p>
          ) : (
            (data?.rows ?? []).slice(0, 25).map((row) => (
              <div key={row.earning_id} className="rounded-md border p-3 text-sm flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium">${(row.payout_cents / 100).toFixed(2)} payout</p>
                  <p className="text-xs text-muted-foreground">Consumer {row.consumer_user_id} · rate {row.payout_rate_pct}%</p>
                </div>
                <p className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
