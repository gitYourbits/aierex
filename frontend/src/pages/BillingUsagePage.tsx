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

  if (loading) return <div className="p-6 max-w-6xl mx-auto"><SkeletonList count={4} /></div>;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight">Usage & monitoring</h1>
        <p className="text-sm text-muted-foreground mt-2">
          Usage progress is shown as percentage to make credit tracking easier.
        </p>
      </div>
      {data?.progress.simulation_mode ? (
        <Alert>
          <AlertTitle>Beta simulation mode</AlertTitle>
          <AlertDescription>Credit limits are unlimited during beta, and this page continues to track simulated spend and allocation behavior.</AlertDescription>
        </Alert>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Card>
        <CardHeader>
          <CardDescription>Purchased credit usage</CardDescription>
          <CardTitle className="text-3xl tabular-nums">{data?.progress.usage_percent ?? 0}%</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Progress value={data?.progress.usage_percent ?? 0} />
          <p className="text-xs text-muted-foreground">
            {data?.progress.spent_credits ?? 0} credits spent of {data?.progress.display_total ?? (data?.progress.total_purchased_credits ?? 0)} purchased.
          </p>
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
          <CardDescription>Latest charged chat requests.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.recent_debits ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No debits yet.</p>
          ) : (
            data!.recent_debits.slice(0, 20).map((d) => (
              <div key={d.debit_id} className="rounded-md border p-3 text-sm flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{d.debit_credits} credits · {d.debit_source}</p>
                  <p className="text-xs text-muted-foreground">{d.kb_id || "desk"} · {new Date(d.created_at).toLocaleString()}</p>
                </div>
                <p className="text-xs text-muted-foreground">{d.total_tokens} tokens</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
