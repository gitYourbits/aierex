import { useState } from "react";
import { authService } from "@/services/authService";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { User, Bell, Palette, Shield, Building } from "lucide-react";

function SettingRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 border-b border-border last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!value)} role="switch" aria-checked={value}
      className={cn("w-9 h-5 rounded-full relative transition-colors", value ? "bg-primary" : "bg-muted-foreground/30")}>
      <div className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform shadow-sm", value ? "translate-x-4" : "translate-x-0.5")} />
    </button>
  );
}

export default function SettingsPage() {
  const user = authService.getCurrentUser();
  const { toast } = useToast();
  const [notifs, setNotifs] = useState({ drift: true, threads: true, validations: false, digest: true });
  const [thresholds, setThresholds] = useState({ escalation: 0.4, drift: 0.2, min_validators: 3 });
  const [displayName, setDisplayName] = useState(user.name);

  const save = () => toast({ title: "Settings saved", description: "Your preferences have been updated." });

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your profile, notifications, and workspace preferences.</p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile"><User className="h-3.5 w-3.5 mr-1.5" />Profile</TabsTrigger>
          <TabsTrigger value="notifications"><Bell className="h-3.5 w-3.5 mr-1.5" />Notifications</TabsTrigger>
          <TabsTrigger value="tenant"><Building className="h-3.5 w-3.5 mr-1.5" />Tenant</TabsTrigger>
          <TabsTrigger value="safety"><Shield className="h-3.5 w-3.5 mr-1.5" />Safety</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4">
          <div className="rounded-xl border bg-card divide-y divide-border overflow-hidden">
            <div className="p-5 flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-gradient-primary flex items-center justify-center">
                <span className="text-2xl font-bold text-white">{user.name[0]}</span>
              </div>
              <div>
                <p className="font-semibold">{user.name}</p>
                <p className="text-sm text-muted-foreground">{user.email}</p>
                <div className="flex items-center gap-2 mt-1">
                  <TrustBadge tier={user.trust_tier} score={user.reputation_score} showScore size="sm" />
                  <span className="text-xs text-muted-foreground capitalize">({user.role})</span>
                </div>
              </div>
            </div>
            <div className="p-5 space-y-4">
              <SettingRow label="Display Name" description="How your name appears in threads and validations.">
                <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-48 h-8 text-sm" />
              </SettingRow>
              <SettingRow label="Email" description="Used for notifications.">
                <Input value={user.email} disabled className="w-48 h-8 text-sm opacity-60" />
              </SettingRow>
              <SettingRow label="Role" description="Your current access level.">
                <span className="text-sm font-medium capitalize px-3 py-1 bg-muted rounded-lg">{user.role}</span>
              </SettingRow>
            </div>
            <div className="p-5">
              <Button onClick={save}>Save Profile</Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="notifications" className="mt-4">
          <div className="rounded-xl border bg-card p-5">
            <div className="space-y-1">
              {([
                { key: "drift", label: "Drift Alerts", desc: "Notify when knowledge drift is detected in your KBs" },
                { key: "threads", label: "Thread Activity", desc: "Notify on new messages in threads you participate in" },
                { key: "validations", label: "Validation Requests", desc: "Notify when your claims need expert validation" },
                { key: "digest", label: "Daily Digest", desc: "Daily summary of activity across your workspace" },
              ] as const).map(({ key, label, desc }) => (
                <SettingRow key={key} label={label} description={desc}>
                  <Toggle value={notifs[key]} onChange={(v) => setNotifs((n) => ({ ...n, [key]: v }))} />
                </SettingRow>
              ))}
            </div>
            <div className="mt-4">
              <Button onClick={save}>Save Notifications</Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tenant" className="mt-4">
          <div className="rounded-xl border bg-card p-5 space-y-4">
            {authService.getTenants().map((t) => (
              <div key={t.tenant_id} className={cn("flex items-center gap-4 p-4 rounded-lg border transition-colors cursor-pointer",
                t.tenant_id === authService.getCurrentTenant().tenant_id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
              )} onClick={() => { authService.switchTenant(t.tenant_id); toast({ title: `Switched to ${t.name}` }); }}>
                <div className="w-10 h-10 rounded-lg bg-gradient-primary flex items-center justify-center">
                  <span className="text-sm font-bold text-white">{t.name[0]}</span>
                </div>
                <div className="flex-1">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.domain} · {t.plan}</p>
                </div>
                {t.tenant_id === authService.getCurrentTenant().tenant_id && (
                  <span className="text-xs font-medium text-primary">Active</span>
                )}
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="safety" className="mt-4">
          <div className="rounded-xl border bg-card p-5 space-y-5">
            <p className="text-sm text-muted-foreground">Configure automatic escalation and drift detection thresholds.</p>
            {[
              { key: "escalation", label: "Escalation Threshold", desc: "Answers below this confidence score are escalated for human review", min: 0.1, max: 0.9, step: 0.05 },
              { key: "drift", label: "Drift Sensitivity", desc: "Minimum confidence delta to trigger a drift alert", min: 0.05, max: 0.5, step: 0.05 },
            ].map(({ key, label, desc, min, max, step }) => (
              <div key={key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">{desc}</p>
                  </div>
                  <span className="text-sm font-bold text-primary">{(thresholds as any)[key]}</span>
                </div>
                <input type="range" min={min} max={max} step={step} value={(thresholds as any)[key]}
                  onChange={(e) => setThresholds((t) => ({ ...t, [key]: parseFloat(e.target.value) }))}
                  className="w-full accent-primary" />
              </div>
            ))}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Minimum Validators</p>
                  <p className="text-xs text-muted-foreground">Minimum expert validations before a claim is considered trusted</p>
                </div>
                <span className="text-sm font-bold text-primary">{thresholds.min_validators}</span>
              </div>
              <input type="range" min={1} max={10} step={1} value={thresholds.min_validators}
                onChange={(e) => setThresholds((t) => ({ ...t, min_validators: parseInt(e.target.value) }))}
                className="w-full accent-primary" />
            </div>
            <Button onClick={save}>Save Safety Settings</Button>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
