import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  BarChart,
  Bar,
} from "recharts";
import { trustService } from "@/services/trustService";
import type { AuthorAnalytics } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, BookOpen, Info, Users } from "lucide-react";
import { useTheme } from "@/lib/theme";

const chartTooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "8px",
  color: "hsl(var(--foreground))",
};

function shortDate(d: string) {
  if (!d || d.length < 10) return d;
  return d.slice(5);
}

export default function AuthorStatsPage() {
  const { theme } = useTheme();
  const [data, setData] = useState<AuthorAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const gridColor = theme === "dark" ? "hsl(0 0% 22%)" : "hsl(0 0% 88%)";
  const axisColor = "hsl(var(--muted-foreground))";

  useEffect(() => {
    trustService
      .getAuthorAnalytics()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load analytics"))
      .finally(() => setLoading(false));
  }, []);

  const activityStacked = useMemo(() => {
    if (!data?.activity_total_by_day?.length) return [];
    return data.activity_total_by_day.map((row) => ({
      ...row,
      label: shortDate(row.date),
    }));
  }, [data]);

  if (loading) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <SkeletonList count={5} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-4">
        <p className="text-sm text-destructive">{error ?? "No data"}</p>
        <Button variant="outline" asChild>
          <Link to="/trust">Back to Trust</Link>
        </Button>
      </div>
    );
  }

  const { reputation, knowledgebases } = data;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <Link
            to="/trust"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-3"
          >
            <ArrowLeft className="h-4 w-4" />
            Trust overview
          </Link>
          <h1 className="text-2xl md:text-3xl font-medium text-foreground tracking-tight">Author analytics</h1>
          <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
            Trust is computed per knowledgebase from upvotes, downvotes, likes (excluding your own), and deduplicated
            reader views. Reputation is the mean of those KB trust values. Scores are on a 0–1 scale (shown as 0–100).
          </p>
        </div>
        <Card className="border-border bg-card/80 shrink-0 w-full sm:w-64">
          <CardHeader className="pb-2">
            <CardDescription>Your reputation</CardDescription>
            <CardTitle className="text-3xl font-medium tabular-nums">{reputation.score}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <TrustBadge tier={reputation.tier} score={reputation.score} showScore size="sm" />
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                <span className="font-medium tabular-nums text-foreground">{data.subscriber_count ?? 0}</span>{" "}
                subscriber{data.subscriber_count === 1 ? "" : "s"}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">v{data.algorithm_version} engine · daily snapshots</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border bg-muted/20">
        <CardHeader className="flex flex-row items-start gap-2 space-y-0">
          <Info className="h-4 w-4 mt-1 text-muted-foreground shrink-0" />
          <div>
            <CardTitle className="text-base">How trust is calculated</CardTitle>
            <CardDescription className="text-xs leading-relaxed mt-1">
              Engagement term:{" "}
              <code className="text-[11px] bg-muted px-1 rounded">
                0.5 + 0.5 × clamp((upvotes + likes − downvotes) / max(views,1), −1, 1)
              </code>
              . View term:{" "}
              <code className="text-[11px] bg-muted px-1 rounded">views_kb / max(views_all_your_kbs, 1)</code>. Trust ={" "}
              <span className="font-medium text-foreground">50% engagement + 50% view share</span>, clamped to [0, 1].
              Default <span className="font-medium">0.5</span> when there is no activity.
            </CardDescription>
          </div>
        </CardHeader>
      </Card>

      <Card className="border-border overflow-hidden">
        <CardHeader>
          <CardTitle className="text-lg">Reputation over time</CardTitle>
          <CardDescription>Mean KB trust across everything you own (0–1 scale on chart).</CardDescription>
        </CardHeader>
        <CardContent className="h-72 w-full pl-0">
          {reputation.history.length === 0 ? (
            <p className="text-sm text-muted-foreground px-6">No history yet — activity will build daily points.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={reputation.history} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fill: axisColor, fontSize: 11 }} width={36} />
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  labelFormatter={(l) => String(l)}
                  formatter={(v: number) => [v.toFixed(3), "Reputation"]}
                />
                <Line
                  type="monotone"
                  dataKey="reputation"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={false}
                  name="Reputation"
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card className="border-border overflow-hidden">
        <CardHeader>
          <CardTitle className="text-lg">Combined activity</CardTitle>
          <CardDescription>Aggregated views, likes, upvotes, and downvotes across your KBs by day.</CardDescription>
        </CardHeader>
        <CardContent className="h-80 w-full pl-0">
          {activityStacked.length === 0 ? (
            <p className="text-sm text-muted-foreground px-6">No activity buckets yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityStacked} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} width={40} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="views"
                  stackId="a"
                  stroke="hsl(var(--primary))"
                  fill="hsl(var(--primary))"
                  fillOpacity={0.25}
                  name="Views"
                />
                <Area
                  type="monotone"
                  dataKey="likes"
                  stackId="a"
                  stroke="hsl(280 70% 55%)"
                  fill="hsl(280 70% 55%)"
                  fillOpacity={0.2}
                  name="Likes"
                />
                <Area
                  type="monotone"
                  dataKey="upvotes"
                  stackId="a"
                  stroke="hsl(142 70% 40%)"
                  fill="hsl(142 70% 40%)"
                  fillOpacity={0.2}
                  name="Upvotes"
                />
                <Area
                  type="monotone"
                  dataKey="downvotes"
                  stackId="a"
                  stroke="hsl(0 70% 50%)"
                  fill="hsl(0 70% 50%)"
                  fillOpacity={0.15}
                  name="Downvotes"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div>
        <h2 className="text-lg font-medium text-foreground mb-4 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-primary" />
          Per knowledgebase
        </h2>
        {knowledgebases.length === 0 ? (
          <Card className="border-border border-dashed">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Create a knowledgebase to see trust and activity broken out by KB.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {knowledgebases.map((kb) => (
              <Card key={kb.kb_id} className="border-border overflow-hidden">
                <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{kb.name}</CardTitle>
                    <CardDescription>{kb.domain || "General"} · {kb.unique_views} unique views</CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm text-muted-foreground">
                      ↑ {kb.upvotes} · ↓ {kb.downvotes} · ♥ {kb.likes}
                    </span>
                    <TrustBadge tier={kb.trust_tier} score={kb.trust_score} showScore size="sm" />
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/knowledgebases/${kb.kb_id}/manage`}>Manage</Link>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="trust">
                    <TabsList className="bg-muted/50">
                      <TabsTrigger value="trust">Trust trend</TabsTrigger>
                      <TabsTrigger value="activity">Activity</TabsTrigger>
                      <TabsTrigger value="bars">Snapshot</TabsTrigger>
                    </TabsList>
                    <TabsContent value="trust" className="mt-4 h-56">
                      {kb.trust_history.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No trust history yet.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={kb.trust_history} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: axisColor, fontSize: 10 }} />
                            <YAxis domain={[0, 1]} tick={{ fill: axisColor, fontSize: 10 }} width={32} />
                            <Tooltip contentStyle={chartTooltipStyle} formatter={(v: number) => [v.toFixed(3), "Trust"]} />
                            <Line
                              type="monotone"
                              dataKey="trust"
                              stroke="hsl(var(--primary))"
                              strokeWidth={2}
                              dot={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      )}
                    </TabsContent>
                    <TabsContent value="activity" className="mt-4 h-56">
                      {kb.activity_by_day.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No per-KB activity yet.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={kb.activity_by_day.map((r) => ({ ...r, label: shortDate(r.date) }))}
                            margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                            <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 10 }} />
                            <YAxis tick={{ fill: axisColor, fontSize: 10 }} width={32} />
                            <Tooltip contentStyle={chartTooltipStyle} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            <Bar dataKey="views" fill="hsl(var(--primary))" name="Views" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="likes" fill="hsl(280 65% 50%)" name="Likes" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </TabsContent>
                    <TabsContent value="bars" className="mt-4 h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={[
                            { name: "Views", v: kb.unique_views },
                            { name: "Likes", v: kb.likes },
                            { name: "Upvotes", v: kb.upvotes },
                            { name: "Downvotes", v: kb.downvotes },
                            { name: "Docs", v: kb.doc_count },
                            { name: "Queries", v: kb.query_count },
                          ]}
                          layout="vertical"
                          margin={{ left: 16, right: 16 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                          <XAxis type="number" tick={{ fill: axisColor, fontSize: 10 }} />
                          <YAxis type="category" dataKey="name" width={72} tick={{ fill: axisColor, fontSize: 11 }} />
                          <Tooltip contentStyle={chartTooltipStyle} />
                          <Bar dataKey="v" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} name="Count" />
                        </BarChart>
                      </ResponsiveContainer>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
