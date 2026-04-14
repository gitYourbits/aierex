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

/** Daily row from API, or legacy per-usage row shape (defensive for hot reload / cached responses). */
function rowCalendarDay(row: Record<string, unknown>): string {
  const d = row.date;
  if (typeof d === "string" && d.length >= 10) return d.slice(0, 10);
  const c = row.created_at;
  if (typeof c === "string" && c.length >= 10) return c.slice(0, 10);
  return "";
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
    const rows = data?.rows ?? [];
    return rows
      .map((row) => {
        const r = row as Record<string, unknown>;
        const date = rowCalendarDay(r);
        return {
          date,
          payout: (Number(r.payout_cents) || 0) / 100,
          gross: (Number(r.gross_cents) || 0) / 100,
        };
      })
      .filter((pt) => pt.date.length >= 10)
      .sort((a, b) => a.date.localeCompare(b.date));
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
          <CardTitle className="text-base">Daily breakdown</CardTitle>
          <CardDescription>
            Totals per calendar day (UTC), aggregated from desk usage allocations. Newest days first.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.rows ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No earnings activity yet.</p>
          ) : (
            (data?.rows ?? [])
              .map((row) => {
                const r = row as unknown as Record<string, unknown>;
                const day = rowCalendarDay(r);
                const payoutCents = Number(r.payout_cents) || 0;
                const grossCents = Number(r.gross_cents) || 0;
                const usageEvents = Number(r.usage_events) || 0;
                const distinctConsumers = Number(r.distinct_consumers) || 0;
                const effRate = Number(r.effective_payout_rate_pct);
                return { day, payoutCents, grossCents, usageEvents, distinctConsumers, effRate };
              })
              .filter((x) => x.day.length >= 10)
              .map((x) => (
                <div
                  key={x.day}
                  className="rounded-md border p-3 text-sm flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2"
                >
                  <div>
                    <p className="font-medium">
                      {dayLabel(x.day)} · ${(x.payoutCents / 100).toFixed(2)} payout · ${(x.grossCents / 100).toFixed(2)} gross
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {x.usageEvents} allocation{x.usageEvents === 1 ? "" : "s"}
                      {x.distinctConsumers > 0
                        ? ` · ${x.distinctConsumers} paying consumer${x.distinctConsumers === 1 ? "" : "s"}`
                        : ""}{" "}
                      · effective rate {Number.isFinite(x.effRate) ? x.effRate : 0}%
                    </p>
                  </div>
                </div>
              ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
