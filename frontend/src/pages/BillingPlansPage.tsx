import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Badge } from "@/components/ui/badge";
import { billingService } from "@/services/billingService";
import type { BillingPlan } from "@/types";
import { Coins, CreditCard, Info, Sparkles } from "lucide-react";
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
          You buy credits in flexible bundles. They are used when you chat on paid knowledge desks; plans below show how many credits you get per dollar so you can compare before you purchase.
        </p>
      </div>
      <Alert className="border-border/80 bg-muted/25">
        <Info className="h-4 w-4" aria-hidden />
        <AlertTitle className="text-sm">Information desks &amp; daily trial</AlertTitle>
        <AlertDescription className="text-sm text-muted-foreground leading-relaxed">
          <strong className="text-foreground/90 font-medium">Information desks</strong> include a daily trial allowance before{" "}
          <strong className="text-foreground/90 font-medium">paid knowledge-desk</strong> chat uses credits you buy. Balances and reset timing are on{" "}
          <strong className="text-foreground/90 font-medium">Credits</strong>.{" "}
          <strong className="text-foreground/90 font-medium">Experience desks</strong> do not use purchased credits in the current phase.
        </AlertDescription>
      </Alert>
      {simulationMode ? (
        <Alert>
          <AlertTitle>Beta simulation mode</AlertTitle>
          <AlertDescription>
            During beta, limits are relaxed so you can explore everything; your usage still appears in analytics so you know what to expect later.
          </AlertDescription>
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
            <p>Quotes include tax and payment fees so you always see the full amount before you commit.</p>
            <p>When checkout connects, you will complete payment here the same way—no surprise steps.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">How billing works</CardTitle>
          <CardDescription>What you pay for today, in plain terms.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="rounded-md border p-3">
            <p className="font-medium mb-1">Paid knowledge desks</p>
            <p className="text-muted-foreground">Assistant chats on these desks draw from your purchased credits (after any daily trial you have on information desks).</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="font-medium mb-1">Experience desks</p>
            <p className="text-muted-foreground">You can use these without spending credits in the current phase.</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="font-medium mb-1">Information desk trial</p>
            <p className="text-muted-foreground">
              Each day you get up to {String(rules.trial_information_desks_daily_credits ?? "—")} trial credits for information desks before paid credits apply—check the Credits page for today&apos;s balance and reset time.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
