import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { billingService } from "@/services/billingService";
import type { PayoutProfile, PublisherWithdrawalRow } from "@/types";
import { useToast } from "@/hooks/use-toast";

export default function PublisherBankAccountPage() {
  const { toast } = useToast();
  const [profile, setProfile] = useState<PayoutProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [withdrawals, setWithdrawals] = useState<PublisherWithdrawalRow[]>([]);
  const [withdrawalsMessage, setWithdrawalsMessage] = useState("Loading withdrawal history...");

  useEffect(() => {
    billingService
      .getPayoutProfile()
      .then(setProfile)
      .finally(() => setLoading(false));
    billingService
      .getPublisherWithdrawals()
      .then((res) => {
        setWithdrawals(res.rows || []);
        setWithdrawalsMessage(res.message || "Withdrawals history integration is in progress.");
      })
      .catch(() => setWithdrawalsMessage("Withdrawals history will appear here once payout rails are connected."));
  }, []);

  const onSave = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const res = await billingService.updatePayoutProfile({
        account_holder_name: profile.account_holder_name,
        bank_name: profile.bank_name,
        account_last4: profile.account_last4,
        ifsc_or_routing_hint: profile.ifsc_or_routing_hint,
        country_code: profile.country_code,
        notes: profile.notes,
      });
      setProfile(res);
      toast({ title: "Bank profile saved", description: "Verification remains pending until payment rails go live." });
    } catch (e) {
      toast({ title: "Could not save bank profile", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !profile) return <div className="p-6 max-w-4xl mx-auto text-sm text-muted-foreground">Loading bank profile...</div>;

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight">Bank account</h1>
        <p className="text-sm text-muted-foreground mt-2">
          Link withdrawal details for future payouts. Transfer execution is coming soon.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payout profile</CardTitle>
          <CardDescription>
            Store basic settlement details now. Payout verification state: <span className="font-medium">{profile.verification_status}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Account holder name</Label>
              <Input value={profile.account_holder_name} onChange={(e) => setProfile({ ...profile, account_holder_name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Bank name</Label>
              <Input value={profile.bank_name} onChange={(e) => setProfile({ ...profile, bank_name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Account last 4</Label>
              <Input value={profile.account_last4} maxLength={4} onChange={(e) => setProfile({ ...profile, account_last4: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
            </div>
            <div className="space-y-2">
              <Label>IFSC / Routing hint</Label>
              <Input value={profile.ifsc_or_routing_hint} onChange={(e) => setProfile({ ...profile, ifsc_or_routing_hint: e.target.value })} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label>Country code</Label>
              <Input value={profile.country_code} onChange={(e) => setProfile({ ...profile, country_code: e.target.value.toUpperCase() })} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea rows={4} value={profile.notes} onChange={(e) => setProfile({ ...profile, notes: e.target.value })} />
          </div>
          <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save bank details"}</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Withdrawal history</CardTitle>
          <CardDescription>
            Integrable placeholder for payout rails and transfer events. This section is production-ready for live data binding later.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {withdrawals.length === 0 ? (
            <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              {withdrawalsMessage}
            </div>
          ) : (
            withdrawals.map((row) => (
              <div key={row.withdrawal_id} className="rounded-md border p-3 text-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">${(row.amount_cents / 100).toFixed(2)} · {row.currency}</p>
                  <p className="text-xs text-muted-foreground">
                    Requested {new Date(row.requested_at).toLocaleString()} {row.reference ? `· Ref ${row.reference}` : ""}
                  </p>
                </div>
                <p className="text-xs rounded-full border px-2 py-0.5 uppercase tracking-wide text-muted-foreground">{row.status}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
