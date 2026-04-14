import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Badge } from "@/components/ui/badge";
import { billingService } from "@/services/billingService";
import type { BillingPlan } from "@/types";
import { Coins, CreditCard, Sparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function BillingPlansPage() {
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [rules, setRules] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [simulationMode, setSimulationMode] = useState(false);

  useEffect(() => {
    billingService
      .getPlans()
      .then((res) => {
        setPlans(res.plans || []);
        setRules(res.spend_rules_public || {});
        setSimulationMode(Boolean(res.billing_mode?.simulation_mode));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load billing plans."))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-6 max-w-6xl mx-auto"><SkeletonList count={4} /></div>;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight">Billing plans</h1>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          Reader billing is credit-based. Credits are consumed on desk-linked assistant chat requests in the current phase.
        </p>
      </div>
      {simulationMode ? (
        <Alert>
          <AlertTitle>Beta simulation mode</AlertTitle>
          <AlertDescription>Monetization logic is running in simulation while credits are shown as unlimited so all users can experience the full platform.</AlertDescription>
        </Alert>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {plans.map((plan) => (
          <Card key={plan.plan_id} className="border-border/80 bg-card/85 backdrop-blur-sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg">{plan.name}</CardTitle>
                <Badge variant="secondary" className="gap-1"><Coins className="h-3.5 w-3.5" /> Flex credits</Badge>
              </div>
              <CardDescription>{plan.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Base rate</p>
                <p className="text-xl font-semibold tabular-nums">{plan.credits_per_usd} credits / $1</p>
              </div>
              <div className="space-y-1">
                {plan.included_features.map((f) => (
                  <p key={f} className="text-sm text-muted-foreground flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" /> {f}
                  </p>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}

        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2"><CreditCard className="h-4 w-4" /> Checkout provider</CardTitle>
            <CardDescription>Payment gateway integration is coming soon.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <p>Tax and gateway fees are still shown in quote calculations so users can see final payable amounts.</p>
            <p>Spend logic is already production-safe and persisted, but payment execution will be enabled once provider setup is complete.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">How billing works</CardTitle>
          <CardDescription>Public-facing summary only; internal allocation logic is confidential.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="rounded-md border p-3">
            <p className="font-medium mb-1">Paid surface</p>
            <p className="text-muted-foreground">Knowledge desk chat requests.</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="font-medium mb-1">Experience desks</p>
            <p className="text-muted-foreground">Community-first and currently unpaid.</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="font-medium mb-1">Information desks trial</p>
            <p className="text-muted-foreground">
              Daily trial credits: {String(rules.trial_information_desks_daily_credits ?? "—")}.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
