import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { billingService } from "@/services/billingService";
import type { BillingPurchaseLot, BillingQuote, BillingWallet } from "@/types";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function BillingCreditsPage() {
  const { toast } = useToast();
  const [wallet, setWallet] = useState<BillingWallet | null>(null);
  const [lots, setLots] = useState<BillingPurchaseLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [creditsToBuy, setCreditsToBuy] = useState("100");
  const [regionCode, setRegionCode] = useState("IN");
  const [quote, setQuote] = useState<BillingQuote | null>(null);
  const [busyQuote, setBusyQuote] = useState(false);
  const [busyIntent, setBusyIntent] = useState(false);
  const [showInfinite, setShowInfinite] = useState(false);
  const [betaMessage, setBetaMessage] = useState<string>("");

  const load = () =>
    billingService
      .getCredits()
      .then((res) => {
        setWallet(res.wallet);
        setLots(res.purchase_lots || []);
        setShowInfinite(Boolean(res.display?.show_infinite_credits));
        setBetaMessage(String(res.display?.beta_message || ""));
      })
      .finally(() => setLoading(false));

  useEffect(() => {
    void load();
  }, []);

  const purchasedPct = useMemo(() => {
    if (!wallet || showInfinite) return 0;
    const denom = Math.max(1, wallet.purchased_total);
    return Math.min(100, Math.round((wallet.purchased_used / denom) * 100));
  }, [wallet, showInfinite]);

  const requestQuote = async () => {
    const n = Math.max(1, Number(creditsToBuy || 0));
    setBusyQuote(true);
    try {
      const q = await billingService.quoteCredits({ credits: n, region_code: regionCode.trim().toUpperCase() || "GLOBAL" });
      setQuote(q);
    } finally {
      setBusyQuote(false);
    }
  };

  const createIntent = async () => {
    const n = Math.max(1, Number(creditsToBuy || 0));
    setBusyIntent(true);
    try {
      const res = await billingService.createPurchaseIntent({ credits: n, region_code: regionCode.trim().toUpperCase() || "GLOBAL" });
      toast({ title: "Purchase intent created", description: res.message });
      await load();
    } catch (e) {
      toast({ title: "Could not create purchase intent", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setBusyIntent(false);
    }
  };

  if (loading) return <div className="p-6 max-w-6xl mx-auto"><SkeletonList count={4} /></div>;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight">Credits</h1>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          You use credits for paid knowledge-desk chats. Your balance, trial allowance, and purchases all live here so you can stay in control.
        </p>
      </div>
      {showInfinite ? (
        <Alert>
          <AlertTitle>Beta simulation mode</AlertTitle>
          <AlertDescription>{betaMessage || "Credits are displayed as unlimited during beta while spend and earnings analytics continue in simulation mode."}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="border-border/80 bg-card/60">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">How credits work for you</CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            Purchased credits pay for assistant turns on paid knowledge desks. Information desks give you a separate daily trial
            allowance first; when that is used up for the day, paid desks draw from what you bought. Trial allowances reset each
            calendar day (see the date on your card). Experience-desk chats do not use these credits in the current phase.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardDescription>Purchased credits available</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{showInfinite ? "∞" : (wallet?.purchased_available ?? 0)}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Progress value={purchasedPct} />
            <p className="text-xs text-muted-foreground">
              {showInfinite ? `${wallet?.purchased_used ?? 0} simulated spend · unlimited credits in beta` : `${wallet?.purchased_used ?? 0} used of ${wallet?.purchased_total ?? 0}`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Information desks (daily trial)</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{showInfinite ? "∞" : (wallet?.trial_available_today ?? 0)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {showInfinite
                ? "Unlimited in beta simulation mode."
                : `${wallet?.trial_used_today ?? 0} used of ${wallet?.trial_daily ?? 0}, resets on ${wallet?.trial_reset_date ?? "—"}.`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Buy more credits</CardTitle>
            <CardDescription>
              Get a quote, then continue to checkout when payments go live—you will always see tax and fees before you pay.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Input value={creditsToBuy} onChange={(e) => setCreditsToBuy(e.target.value)} placeholder="Credits" />
              <Input value={regionCode} onChange={(e) => setRegionCode(e.target.value)} placeholder="Region (IN)" />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={requestQuote} disabled={busyQuote}>{busyQuote ? "Quoting..." : "Get quote"}</Button>
              <Button onClick={createIntent} disabled={busyIntent}>{busyIntent ? "Creating..." : "Proceed to checkout"}</Button>
            </div>
            {quote ? (
              <div className="rounded-md border bg-muted/20 p-3 text-xs space-y-1">
                <p>Subtotal: ${quote.subtotal_usd}</p>
                <p>Tax ({quote.tax_rate_pct}%): ${quote.tax_usd}</p>
                <p>Gateway fee: ${quote.gateway_fee_usd}</p>
                <p className="font-medium text-foreground">Total payable: ${quote.total_usd}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Purchase history</CardTitle>
          <CardDescription>Recorded lots and checkout intent states.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {lots.length === 0 ? (
            <p className="text-sm text-muted-foreground">No credit purchases yet.</p>
          ) : (
            lots.map((lot) => (
              <div key={lot.lot_id} className="rounded-md border p-3 text-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{lot.credits_added} credits · ${ (lot.total_cents / 100).toFixed(2) }</p>
                  <p className="text-xs text-muted-foreground">{lot.region_code} · {lot.currency} · {new Date(lot.created_at).toLocaleString()}</p>
                </div>
                <p className="text-xs rounded-full border px-2 py-0.5 uppercase tracking-wide text-muted-foreground">{lot.status}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
